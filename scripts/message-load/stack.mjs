// Disposable PostgreSQL 17 stack for the messaging load harness.
//
// Starts agentdb-postgres:17 in Docker with pg_stat_statements and auto_explain loaded,
// provisions the AgentDB roles, runs the core migrations and the pg-boss install, and
// seeds one tenant with N caller principals, each granted messages.send and
// messages.read on the fixture recipient. Nothing here touches a live deployment: the
// container, volume and port belong to this harness only.
//
//   node scripts/message-load/stack.mjs up      [--callers 4] [--port 55590] [--name agentdb-load]
//                                                [--through 270] [--docker-arg=--cpus=1 ...]
//   node scripts/message-load/stack.mjs migrate [--name agentdb-load]
//   node scripts/message-load/stack.mjs down    [--name agentdb-load]
//
// --docker-arg passes one extra argument to `docker run` (repeatable), for example a CPU or
// memory limit or a label.
//
// --through N applies core migrations up to slot N only, so the same checkout can measure
// the schema before a migration; `migrate` then applies the remaining ones.
//
// `up` writes <state-dir>/stack.json (connection, identities, tokens). Test-identity
// tokens are random per stack and only valid against this disposable database.
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import pg from 'pg';

const run = promisify(execFile);
export const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const dist = (path) => pathToFileURL(join(repoRoot, path)).href;

export const RECIPIENT = 'load-echo';
export const DESTINATION = 'b'.repeat(64);
export const GATEWAY_RECIPIENT = 'echo';
export const ISSUER = 'https://load.agentdb.invalid';

export function stateDir(name) {
  return join(repoRoot, '.message-load', name);
}

async function docker(...args) {
  return run('docker', args, { maxBuffer: 16 * 1024 * 1024 });
}

async function waitFor(connect, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    try {
      const client = new pg.Client(connect);
      await client.connect();
      await client.query('SELECT 1');
      await client.end();
      return;
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

/** PostgreSQL settings: the image defaults plus the statistics the harness reads. */
const SERVER_SETTINGS = [
  'shared_preload_libraries=pg_stat_statements,auto_explain',
  'pg_stat_statements.track=all',
  'pg_stat_statements.max=10000',
  'track_io_timing=on',
  'max_connections=200',
  'shared_buffers=512MB',
  // auto_explain is loaded but off (its default). Turn it on with ALTER SYSTEM and
  // pg_reload_conf(); a setting given here on the command line could not be changed so.
  'log_lock_waits=on',
  'deadlock_timeout=200ms',
];

async function migrateCore(connection, through) {
  const dbCore = await import(dist('packages/db-core/dist/index.js'));
  if (through === undefined) return dbCore.runCoreMigrations(repoRoot, connection, { mode: 'up' });
  const runner = await import(dist('packages/db-core/dist/migration/runner.js'));
  const lock = await dbCore.acquireCoreMigrationLock(connection);
  try {
    await lock.client.query('SET ROLE agentdb_owner');
    await runner.ensureLedger(lock.client);
    await runner.applyPending(
      lock.client,
      dbCore.discoverCoreMigrations(repoRoot).filter((m) => m.version <= String(through)),
    );
  } finally {
    await lock.release();
  }
}

export async function migrate({ name }) {
  const state = JSON.parse(await readFile(join(stateDir(name), 'stack.json'), 'utf8'));
  await migrateCore({ ...state.admin, user: 'agentdb_migrator', password: state.canary });
}

export async function up({ name, port, callers, through, dockerArgs = [] }) {
  const dir = stateDir(name);
  await mkdir(dir, { recursive: true });
  const superPassword = randomBytes(18).toString('hex');
  const canary = randomBytes(18).toString('hex');
  await docker('rm', '-f', name).catch(() => undefined);
  await docker(
    'run',
    '-d',
    '--name',
    name,
    '--label',
    'agentdb.message-load=1',
    '-e',
    'POSTGRES_USER=agentdb_local',
    '-e',
    `POSTGRES_PASSWORD=${superPassword}`,
    '-e',
    'POSTGRES_DB=agentdb',
    '-e',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    '-p',
    `127.0.0.1:${port}:5432`,
    '--shm-size=1g',
    ...dockerArgs,
    'agentdb-postgres:17',
    'postgres',
    ...SERVER_SETTINGS.flatMap((s) => ['-c', s]),
  );
  const admin = {
    host: '127.0.0.1',
    port,
    user: 'agentdb_local',
    password: superPassword,
    database: 'agentdb',
  };
  // The image's init server restarts once; wait for the final one.
  await new Promise((r) => setTimeout(r, 3000));
  await waitFor(admin);
  await waitFor(admin);

  const env = { ...process.env, AGENTDB_ROLE_CANARY: canary };
  const dbCore = await import(dist('packages/db-core/dist/index.js'));
  const queueInstall = await import(dist('packages/queue-boundary/dist/install.js'));
  const exec = async (sql) => {
    const client = new pg.Client(admin);
    await client.connect();
    try {
      return await client.query(sql);
    } finally {
      await client.end();
    }
  };
  // Statistics views live in their own schema, created before the hardening runs.
  await exec('CREATE SCHEMA IF NOT EXISTS load_stats');
  await exec('CREATE EXTENSION IF NOT EXISTS pg_stat_statements SCHEMA load_stats');
  for (const sql of dbCore.provisionRoleStatements(env)) await exec(sql);
  for (const sql of dbCore.databaseHardenStatements()) await exec(sql);
  await exec('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
  const migrator = { ...admin, user: 'agentdb_migrator', password: canary };
  await migrateCore(migrator, through);
  for (const sql of queueInstall.queueInstallPreludeStatements()) await exec(sql);
  await queueInstall.installQueueSchema({
    ...admin,
    user: 'agentdb_queue_migrator',
    password: canary,
  });
  for (const sql of queueInstall.queueOwnershipAndGrantStatements()) await exec(sql);

  const tenantId = randomUUID();
  const workspaceId = randomUUID();
  const identities = [];
  const client = new pg.Client(admin);
  await client.connect();
  try {
    await client.query('SET ROLE agentdb_owner');
    await client.query('BEGIN');
    // agentdb_owner does not bypass row-level security; the seed writes as platform scope.
    await client.query("SELECT set_config('agentdb.scope', 'platform', true)");
    await client.query(
      "INSERT INTO core.tenants(tenant_id,slug,display_name,lifecycle,version) VALUES($1,'load','Load harness','active',1)",
      [tenantId],
    );
    await client.query(
      "INSERT INTO core.workspaces(tenant_id,workspace_id,slug,display_name,is_default,lifecycle) VALUES($1,$2,'default','Default',true,'active')",
      [tenantId, workspaceId],
    );
    // core.cmd_create_tenant opens the tenant's audit stream; audited commands such as
    // module installation and application binding fail closed without it.
    await client.query(
      "INSERT INTO core.event_streams(tenant_id,stream_id,stream_key,current_position,current_hash) VALUES($1,gen_random_uuid(),'tenant-audit',0,decode(repeat('00',32),'hex'))",
      [tenantId],
    );
    for (let i = 0; i < callers; i++) {
      const principalId = randomUUID();
      const subject = `load-caller-${i + 1}`;
      await client.query(
        "INSERT INTO core.principals(principal_id,kind,display_name,status) VALUES($1,'service',$2,'active')",
        [principalId, subject],
      );
      await client.query(
        'INSERT INTO core.principal_identities(identity_id,principal_id,issuer,subject) VALUES(gen_random_uuid(),$1,$2,$3)',
        [principalId, ISSUER, subject],
      );
      await client.query(
        "INSERT INTO core.memberships(tenant_id,membership_id,principal_id,workspace_id,role_name,valid_from) VALUES($1,gen_random_uuid(),$2,$3,'member',clock_timestamp())",
        [tenantId, principalId, workspaceId],
      );
      // The fixture recipient and the cogit-core gateway's echo recipient.
      for (const recipient of [RECIPIENT, GATEWAY_RECIPIENT])
        for (const capability of ['messages.send', 'messages.read'])
          await client.query(
            "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,$3,jsonb_build_object('recipientId',$4::text))",
            [tenantId, principalId, capability, recipient],
          );
      identities.push({ tenantId, principalId, subject, token: randomBytes(24).toString('hex') });
    }
    await client.query('COMMIT');
  } finally {
    await client.end();
  }
  const state = {
    name,
    container: name,
    admin,
    canary,
    connection: { host: '127.0.0.1', port, database: 'agentdb' },
    tenantId,
    identities,
  };
  await writeFile(join(dir, 'stack.json'), JSON.stringify(state, null, 2), { mode: 0o600 });
  return state;
}

export async function down({ name }) {
  await docker('rm', '-f', '-v', name).catch(() => undefined);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      name: { type: 'string', default: 'agentdb-load' },
      port: { type: 'string', default: '55590' },
      callers: { type: 'string', default: '4' },
      through: { type: 'string' },
      'docker-arg': { type: 'string', multiple: true, default: [] },
    },
  });
  const options = {
    name: values.name,
    port: Number(values.port),
    callers: Number(values.callers),
    through: values.through === undefined ? undefined : Number(values.through),
    dockerArgs: values['docker-arg'],
  };
  if (positionals[0] === 'up') {
    const state = await up(options);
    process.stdout.write(`stack ${state.name} ready on 127.0.0.1:${options.port}\n`);
  } else if (positionals[0] === 'migrate') await migrate(options);
  else if (positionals[0] === 'down') await down(options);
  else throw new Error('usage: stack.mjs up|migrate|down');
}
