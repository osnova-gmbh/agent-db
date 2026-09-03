import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  COMPONENT_KEYS,
  MIGRATION_EXIT,
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  discoverCoreMigrations,
  evaluateComponentCompatibility,
  normalizeSecuritySnapshot,
  runCoreMigrations,
} from '../packages/db-core/dist/index.js';
import { RELEASE_MANIFEST, createRuntimePools } from '../packages/platform-runtime/dist/index.js';
import {
  PG_BOSS_PACKAGE_VERSION,
  PG_BOSS_SCHEMA_VERSION,
} from '../packages/queue-boundary/dist/index.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
export const GATES = [
  'fresh-compose-migrate',
  'migrate-twice',
  'checksum-tamper',
  'role-grant-snapshot',
  'separate-core-queue-creds',
  'cross-schema-denial',
  'public-not-writable',
  'release-manifest',
];
const SERVICE_ROLES = {
  api: ['agentdb_api', 'agentdb_queue_api'],
  coordinator: ['agentdb_coordinator', 'agentdb_queue_coordinator'],
};

function port() {
  const value = process.env.POSTGRES_HOST_PORT ?? '55432';
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new Error('POSTGRES_HOST_PORT is invalid');
  }
  return Number(value);
}

function config(role) {
  const key = `AGENTDB_PASSWORD_${role}`;
  if (!process.env[key]) throw new Error(`missing required credential: ${key}`);
  return {
    host: process.env.AGENTDB_PG_HOST ?? '127.0.0.1',
    port: port(),
    database: process.env.POSTGRES_DB ?? 'agentdb',
    user: role,
    password: process.env[key],
    connectionTimeoutMillis: 5_000,
  };
}

async function withClient(role, fn) {
  const client = new pg.Client(config(role));
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function snapshot() {
  return withClient('agentdb_health', async (client) => {
    const entries = await Promise.all(
      Object.entries(SECURITY_SNAPSHOT_QUERIES).map(async ([name, sql]) => [
        name,
        (await client.query(sql)).rows,
      ]),
    );
    return normalizeSecuritySnapshot(Object.fromEntries(entries));
  });
}

export function safeDiagnostic(error, env = process.env) {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/postgres:\/\/[^\s]+/gi, 'postgres://REDACTED')
    .replace(/(password|secret)=?\s*[^\s]+/gi, '$1=REDACTED')
    .replaceAll(...secretReplacement(env));
}

function secretReplacement(env) {
  const secrets = Object.entries(env)
    .filter(
      ([key, value]) =>
        (key.startsWith('AGENTDB_PASSWORD_') || key === 'AGENTDB_ROLE_CANARY') && value,
    )
    .map(([, value]) => value)
    .sort((a, b) => b.length - a.length);
  if (secrets.length === 0) return ['', ''];
  return [new RegExp(secrets.map(escapeRegExp).join('|'), 'g'), 'REDACTED'];
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serviceEnvironment(name) {
  const [coreRole, queueRole] = SERVICE_ROLES[name];
  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith('AGENTDB_PASSWORD_') && key !== 'AGENTDB_ROLE_CANARY',
    ),
  );
  for (const role of [coreRole, queueRole]) {
    const key = `AGENTDB_PASSWORD_${role}`;
    if (!process.env[key]) throw new Error(`missing required credential: ${key}`);
    env[key] = process.env[key];
  }
  return env;
}

async function withTimeout(promise, label, timeoutMs = 15_000) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function serviceLifecycle(name) {
  const entry = join(repoRoot, 'services', name, 'dist', 'bin.js');
  const child = spawn(process.execPath, [entry], {
    cwd: repoRoot,
    env: serviceEnvironment(name),
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const closed = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('close', resolve);
  });
  const waitFor = async (event) => {
    const deadline = Date.now() + 15_000;
    while (Date.now() < deadline) {
      if (output.split(/\r?\n/).some((line) => line.includes(`"event":"${event}"`))) return;
      const outcome = await Promise.race([
        closed.then((code) => ({ code })),
        sleep(25).then(() => undefined),
      ]);
      if (outcome) throw new Error(`${name} exited ${outcome.code} before ${event}`);
    }
    throw new Error(`${name} ${event} timed out`);
  };
  try {
    await waitFor('startup');
    child.send('shutdown');
    const code = await withTimeout(closed, `${name} shutdown`);
    if (code !== 0) throw new Error(`${name} shutdown exited ${code}`);
    if (!output.split(/\r?\n/).some((line) => line.includes('"event":"shutdown"'))) {
      throw new Error(`${name} exited without a shutdown lifecycle event`);
    }
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGKILL');
      await withTimeout(closed, `${name} forced shutdown`, 5_000);
    }
  }
}

async function expectDenied(client, sql) {
  try {
    await client.query(sql);
  } catch (error) {
    if (error?.code === '42501') return;
    throw error;
  }
  throw new Error('opposite-schema access unexpectedly succeeded');
}

const checks = {
  async 'fresh-compose-migrate'() {
    await withClient('agentdb_health', (client) => client.query('SELECT 1'));
    const expected = discoverCoreMigrations(repoRoot);
    const state = await runCoreMigrations(repoRoot, config('agentdb_migrator'), { mode: 'status' });
    if (state.pending.length || state.verified.length !== expected.length) {
      throw new Error('live core migration ledger does not match repository corpus');
    }
  },
  async 'migrate-twice'() {
    const result = await runCoreMigrations(repoRoot, config('agentdb_migrator'));
    if (result.applied.length || result.pending.length)
      throw new Error('migration rerun was not a no-op');
  },
  async 'checksum-tamper'() {
    const temp = await mkdtemp(join(tmpdir(), 'agentdb-gate-tamper-'));
    try {
      const before = await runCoreMigrations(repoRoot, config('agentdb_migrator'), {
        mode: 'status',
      });
      await cp(join(repoRoot, 'migrations'), join(temp, 'migrations'), { recursive: true });
      const first = discoverCoreMigrations(temp)[0];
      await writeFile(first.path, `${await readFile(first.path, 'utf8')}\n-- gate tamper\n`);
      let rejected = false;
      try {
        await runCoreMigrations(temp, config('agentdb_migrator'));
      } catch (error) {
        if (error?.exitCode === MIGRATION_EXIT.CHECKSUM) rejected = true;
        else throw error;
      }
      if (!rejected) throw new Error('tampered migration was accepted');
      const after = await runCoreMigrations(repoRoot, config('agentdb_migrator'), {
        mode: 'status',
      });
      if (JSON.stringify(after.verified) !== JSON.stringify(before.verified)) {
        throw new Error('checksum check modified the live migration ledger');
      }
    } finally {
      await rm(temp, { recursive: true, force: true });
    }
  },
  async 'role-grant-snapshot'() {
    const live = await snapshot();
    assertSecurityInvariants(live);
    if (live.memberships.some((row) => row.member === 'agentdb_health')) {
      throw new Error('agentdb_health has a role membership');
    }
  },
  async 'separate-core-queue-creds'() {
    for (const service of ['api', 'coordinator']) {
      const env = serviceEnvironment(service);
      const [coreRole, queueRole] = SERVICE_ROLES[service];
      const pools = createRuntimePools({ service, env });
      let core;
      let queue;
      try {
        core = await pools.core.connect();
        queue = await pools.queue.connect();
        const coreIdentity = await core.query(
          "SELECT current_user AS role, current_setting('search_path') AS search_path",
        );
        const queueIdentity = await queue.query(
          "SELECT current_user AS role, current_setting('search_path') AS search_path",
        );
        if (
          coreIdentity.rows[0].role !== coreRole ||
          !coreIdentity.rows[0].search_path.startsWith('core,') ||
          queueIdentity.rows[0].role !== queueRole ||
          !queueIdentity.rows[0].search_path.startsWith('pgboss,')
        ) {
          throw new Error(`${service} did not use its distinct core and queue credentials`);
        }
      } finally {
        queue?.release();
        core?.release();
        await withTimeout(pools.close(), `${service} identity pool shutdown`, 5_000);
      }
      await serviceLifecycle(service);
    }
  },
  async 'cross-schema-denial'() {
    for (const service of ['api', 'coordinator']) {
      const pools = createRuntimePools({ service, env: serviceEnvironment(service) });
      let core;
      let queue;
      try {
        core = await pools.core.connect();
        queue = await pools.queue.connect();
        await core.query('SELECT 1 FROM core.component_versions');
        await queue.query('SELECT 1 FROM pgboss.job');
        await expectDenied(core, 'SELECT 1 FROM pgboss.job');
        await expectDenied(queue, 'SELECT 1 FROM core.component_versions');
      } finally {
        queue?.release();
        core?.release();
        await withTimeout(pools.close(), `${service} isolation pool shutdown`, 5_000);
      }
    }
  },
  async 'public-not-writable'() {
    assertSecurityInvariants(await snapshot());
  },
  async 'release-manifest'() {
    const manifest = JSON.parse(
      await readFile(join(repoRoot, 'docs/release-manifest.json'), 'utf8'),
    );
    const api = JSON.parse(await readFile(join(repoRoot, 'services/api/package.json'), 'utf8'));
    const queueBoundary = JSON.parse(
      await readFile(join(repoRoot, 'packages/queue-boundary/package.json'), 'utf8'),
    );
    const migrations = discoverCoreMigrations(repoRoot).map((row) => row.identity);
    const server = await withClient('agentdb_health', async (client) =>
      Number(
        (await client.query("SELECT current_setting('server_version_num') AS version")).rows[0]
          .version,
      ),
    );
    const queueVersion = await withClient('agentdb_queue_api', async (client) =>
      Number((await client.query('SELECT version FROM pgboss.version')).rows[0].version),
    );
    const componentRows = await withClient(
      'agentdb_api',
      async (client) =>
        (
          await client.query(
            'SELECT component, version, metadata FROM core.component_versions ORDER BY component',
          )
        ).rows,
    );
    const compatibility = evaluateComponentCompatibility(manifest.components, componentRows);
    if (
      manifest.core.schema !== 'core' ||
      JSON.stringify(manifest.core.migrations) !== JSON.stringify(migrations)
    )
      throw new Error('core manifest mismatch');
    if (manifest.api.package !== api.name || manifest.api.version !== api.version)
      throw new Error('API manifest mismatch');
    if (manifest.postgres.major !== Math.floor(server / 10_000))
      throw new Error('PostgreSQL manifest mismatch');
    if (
      manifest.pgboss.package !== queueBoundary.dependencies['pg-boss'] ||
      manifest.pgboss.package !== PG_BOSS_PACKAGE_VERSION ||
      manifest.pgboss.schema !== PG_BOSS_SCHEMA_VERSION ||
      queueVersion !== PG_BOSS_SCHEMA_VERSION
    )
      throw new Error('pg-boss manifest mismatch');
    if (
      JSON.stringify(Object.keys(manifest.components)) !== JSON.stringify(COMPONENT_KEYS) ||
      JSON.stringify(manifest.components) !== JSON.stringify(RELEASE_MANIFEST.components) ||
      !compatibility.compatible
    )
      throw new Error('release component manifest mismatch');
  },
};

export async function main() {
  const results = [];
  for (const id of GATES) {
    try {
      await checks[id]();
      results.push({ gate: id, status: 'PASS' });
    } catch (error) {
      results.push({ gate: id, status: 'FAIL', diagnostic: safeDiagnostic(error) });
    }
    process.stdout.write(`${JSON.stringify(results.at(-1))}\n`);
  }
  const passed = results.filter((row) => row.status === 'PASS').length;
  process.stdout.write(
    `${JSON.stringify({ type: 'summary', passed, total: GATES.length, summary: `${passed}/${GATES.length} passed` })}\n`,
  );
  if (passed !== GATES.length) process.exitCode = 1;
  return results;
}

const isMain =
  Boolean(process.argv[1]) &&
  fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();
if (isMain) await main();
