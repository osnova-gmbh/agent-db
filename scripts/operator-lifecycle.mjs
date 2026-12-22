// Operator lifecycle driver for the clean-VM install/upgrade/restart/backup/restore proof.
//
// It drives only operator-facing surfaces: the standalone compose stack (via scripts/hndb.mjs),
// the admin and tenant HTTP API, the documented backup/restore tooling (scripts/backup-restore.mjs)
// and psql inside the stack's own PostgreSQL container. Run it from a checkout that has been built
// (`pnpm build`); `--stack` names the checkout whose infra/compose holds the stack environment file.
//
// usage: node scripts/operator-lifecycle.mjs <command> [--stack DIR] [--state DIR] [options]
import { createHash, randomUUID } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2);
const command = argv[0];

function option(name, fallback) {
  const at = argv.indexOf(`--${name}`);
  return at === -1 ? fallback : argv[at + 1];
}
const flag = (name) => argv.includes(`--${name}`);

const stackRepo = resolve(option('stack', here));
const stateDir = resolve(option('state', join(here, '.lifecycle-state')));
const envFile = join(stackRepo, 'infra', 'compose', '.env.standalone');
const API = process.env.AGENTDB_LIFECYCLE_API || 'http://127.0.0.1:18080';
const POSTGRES_CONTAINER = 'hndb-container';

function readEnv() {
  const values = {};
  for (const line of readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq > 0) values[t.slice(0, eq)] = t.slice(eq + 1);
  }
  return values;
}

function log(message) {
  process.stdout.write(`${message}\n`);
}

function fail(message) {
  process.stderr.write(`FAIL: ${message}\n`);
  process.exit(1);
}

function run(bin, args, options = {}) {
  const result = spawnSync(bin, args, {
    encoding: 'utf8',
    maxBuffer: 512 * 1024 * 1024,
    ...options,
  });
  if (result.status !== 0 && !options.allowFailure) {
    throw new Error(
      `${bin} ${args.slice(0, 4).join(' ')} failed (${result.status}): ${result.stderr || result.stdout}`,
    );
  }
  return result;
}

function psql(sql, { database } = {}) {
  const env = readEnv();
  const result = run('docker', [
    'exec',
    '-i',
    POSTGRES_CONTAINER,
    'psql',
    '-U',
    env.POSTGRES_USER || 'postgres',
    '-d',
    database ?? env.POSTGRES_DB ?? 'agentdb',
    '-v',
    'ON_ERROR_STOP=1',
    '-At',
    '-F',
    '|',
    '-c',
    sql,
  ]);
  return result.stdout.trim();
}

async function http(method, path, { token, body, key, raw, base = API, contentType } = {}) {
  const headers = { 'x-agentdb-correlation-id': randomUUID() };
  if (token) headers.authorization = `Bearer ${token}`;
  if (key) headers['idempotency-key'] = key;
  let payload;
  if (body !== undefined) {
    if (raw) {
      payload = body;
      headers['content-type'] = contentType ?? 'application/octet-stream';
    } else {
      payload = JSON.stringify(body);
      headers['content-type'] = 'application/json';
    }
  }
  const response = await fetch(`${base}${path}`, { method, headers, body: payload });
  const buffer = Buffer.from(await response.arrayBuffer());
  let json;
  try {
    json = JSON.parse(buffer.toString('utf8'));
  } catch {
    json = undefined;
  }
  return { status: response.status, json, buffer };
}

function loadState() {
  const path = join(stateDir, 'state.json');
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}
function saveState(state) {
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, 'state.json'), JSON.stringify(state, null, 2));
}

// The probe servers listen on the container loopback (the compose healthchecks run inside the
// container), so readiness is read the same way: by executing a request inside the service.
function probeInside(purpose, port) {
  const id = run('docker', [
    'ps',
    '-q',
    '--filter',
    `label=agentdb.purpose=${purpose}`,
  ]).stdout.trim();
  if (!id) return { status: 0, text: `no running container for ${purpose}` };
  const script = `fetch('http://127.0.0.1:${port}/ready').then(async r=>{console.log(r.status+' '+await r.text())}).catch(e=>{console.log('0 '+e.message)})`;
  const out = run('docker', ['exec', id, 'node', '-e', script], { allowFailure: true });
  const text = (out.stdout || out.stderr || '').trim();
  const status = Number(text.split(' ')[0]) || 0;
  return { status, text, json: safeJson(text.slice(text.indexOf(' ') + 1)) };
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function waitReady(label, purpose, port, { frozen } = {}) {
  let last = 'no response';
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const res = probeInside(purpose, port);
    last = res.text;
    if (res.status === 200 && (frozen === undefined || res.json?.dispatchFrozen === frozen)) {
      log(`ready ${label}: ${last}`);
      return res.json;
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  fail(
    `${label} /ready did not become ready${frozen === undefined ? '' : ` frozen=${frozen}`}: ${last}`,
  );
}

// Tables whose rows are compared by count and by content checksum across every step.
const TABLES = [
  'tenants',
  'principals',
  'principal_identities',
  'memberships',
  'cases',
  'tasks',
  'artifacts',
  'capability_grants',
  'events',
];

function snapshotTables() {
  const out = {};
  for (const table of TABLES) {
    const exists = psql(`SELECT to_regclass('core.${table}') IS NOT NULL`);
    if (exists !== 't') {
      out[table] = { present: false };
      continue;
    }
    // Rows are rendered by the table's own row type, so the checksum covers every column.
    const row = psql(
      `SELECT count(*) || '|' || coalesce(md5(string_agg(t::text, E'\\n' ORDER BY t::text)), 'empty') FROM core.${table} t`,
    );
    const [count, checksum] = row.split('|');
    out[table] = { present: true, count: Number(count), checksum };
  }
  return out;
}

async function snapshot(label) {
  const state = loadState();
  const snap = {
    label,
    tables: snapshotTables(),
    ledger: psql(
      `SELECT coalesce(string_agg(version::text || ':' || sha256, ',' ORDER BY version), '') FROM core.schema_migrations`,
    )
      .split(',')
      .filter(Boolean),
    recoveryMode: psql(`SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'`),
    artifactBytes: null,
    capabilityGrantsViaApi: null,
  };
  if (state.artifact) {
    const res = await http('GET', `/v1/artifacts/${state.artifact.artifactId}/content`, {
      token: 'ada',
    });
    snap.artifactBytes = {
      status: res.status,
      sha256: createHash('sha256').update(res.buffer).digest('hex'),
      byteLength: res.buffer.length,
      expectedSha256: state.artifact.sha256,
    };
  }
  if (state.tenantId && state.capabilityGrant) {
    const res = await http(
      'GET',
      `/v1/admin/tenants/${state.tenantId}/capability-grants?limit=100`,
      {
        token: 'platform-admin',
      },
    );
    const items = res.json?.items ?? [];
    snap.capabilityGrantsViaApi = {
      status: res.status,
      found: items.some((g) => g.grantId === state.capabilityGrant.grantId),
    };
  }
  mkdirSync(stateDir, { recursive: true });
  writeFileSync(join(stateDir, `snapshot-${label}.json`), JSON.stringify(snap, null, 2));
  log(`snapshot ${label}:`);
  for (const [table, v] of Object.entries(snap.tables)) {
    log(`  core.${table}: ${v.present ? `${v.count} rows md5=${v.checksum}` : 'table absent'}`);
  }
  log(`  migrations in ledger: ${snap.ledger.length}; recovery mode: ${snap.recoveryMode}`);
  if (snap.artifactBytes) {
    log(
      `  artifact bytes via API: status ${snap.artifactBytes.status} sha256=${snap.artifactBytes.sha256}`,
    );
  }
  if (snap.capabilityGrantsViaApi) {
    log(
      `  capability grant via list route: status ${snap.capabilityGrantsViaApi.status} found=${snap.capabilityGrantsViaApi.found}`,
    );
  }
  return snap;
}

function readSnapshot(label) {
  return JSON.parse(readFileSync(join(stateDir, `snapshot-${label}.json`), 'utf8'));
}

// kind: 'same' — data identical; 'superset' — ledger may only grow (upgrade).
function compareSnapshots(a, b, { ledger }) {
  const problems = [];
  for (const table of TABLES) {
    const x = a.tables[table];
    const y = b.tables[table];
    if (!x.present && !y.present) continue;
    if (!x.present && y.present) {
      // A table first created by the upgrade must be empty.
      if (y.count !== 0) problems.push(`core.${table} appeared with ${y.count} rows`);
      continue;
    }
    if (x.count !== y.count || x.checksum !== y.checksum) {
      // Events and grants may legitimately gain rows only through explicit steps; flag everything.
      problems.push(
        `core.${table}: ${x.count} rows md5=${x.checksum} -> ${y.count} rows md5=${y.checksum}`,
      );
    }
  }
  if (ledger === 'same') {
    if (JSON.stringify(a.ledger) !== JSON.stringify(b.ledger))
      problems.push('migration ledger differs');
  } else {
    // Ledger entries are version:sha256 in version order. Parallel branches may add
    // migrations with earlier timestamps (scripts/check-migration-history.mjs), so an
    // upgrade keeps every applied entry unchanged rather than keeping the order as a prefix.
    const upgraded = new Set(b.ledger);
    if (!a.ledger.every((entry) => upgraded.has(entry))) {
      problems.push('migration ledger lost or changed an applied migration');
    }
  }
  if (a.artifactBytes && JSON.stringify(a.artifactBytes) !== JSON.stringify(b.artifactBytes)) {
    problems.push(
      `artifact bytes differ: ${JSON.stringify(a.artifactBytes)} vs ${JSON.stringify(b.artifactBytes)}`,
    );
  }
  return problems;
}

// ---- commands ----------------------------------------------------------------------------------

async function seed() {
  const suffix = randomUUID().slice(0, 8);
  const platform = (key) => ({ token: 'platform-admin', key });
  const state = {};
  const tenant = await http('POST', '/v1/admin/tenants', {
    ...platform(`tenant-${suffix}`),
    body: { slug: `lifecycle-${suffix}`, displayName: 'Operator lifecycle tenant' },
  });
  if (tenant.status !== 201) fail(`create tenant: ${tenant.status} ${tenant.buffer}`);
  state.tenantId = tenant.json.tenantId;
  const activated = await http('POST', `/v1/admin/tenants/${state.tenantId}/activate`, {
    ...platform(`activate-${suffix}`),
    body: { expectedVersion: tenant.json.version },
  });
  if (activated.status !== 200) fail(`activate tenant: ${activated.status} ${activated.buffer}`);
  const principal = await http('POST', '/v1/admin/principals/resolve', {
    ...platform(`principal-${suffix}`),
    body: {
      issuer: 'https://idp.example',
      subject: 'ada',
      kind: 'user',
      displayName: 'Lifecycle operator user',
    },
  });
  if (principal.status !== 200) fail(`resolve principal: ${principal.status} ${principal.buffer}`);
  state.principalId = principal.json.principalId;
  const membership = await http('POST', '/v1/admin/memberships', {
    ...platform(`membership-${suffix}`),
    body: { tenantId: state.tenantId, principalId: state.principalId, role: 'member' },
  });
  if (membership.status !== 201) fail(`membership: ${membership.status} ${membership.buffer}`);
  const ada = (key) => ({ token: 'ada', key: `${key}-${suffix}` });
  const body = Buffer.from(`operator lifecycle artifact ${suffix}\n`, 'utf8');
  const sha256 = createHash('sha256').update(body).digest('hex');
  const alloc = await http('POST', '/v1/artifact-uploads', {
    ...ada('alloc'),
    body: {
      mediaType: 'text/plain',
      classification: 'internal',
      sha256,
      byteLength: body.length,
    },
  });
  if (alloc.status !== 201) fail(`allocate artifact: ${alloc.status} ${alloc.buffer}`);
  const uploadId = alloc.json.uploadId;
  const put = await http('PUT', `/v1/artifact-uploads/${uploadId}/content`, {
    ...ada('put'),
    body,
    raw: true,
  });
  if (put.status !== 200) fail(`upload artifact bytes: ${put.status} ${put.buffer}`);
  const fin = await http('POST', `/v1/artifact-uploads/${uploadId}/finalize`, {
    ...ada('finalize'),
    body: { sha256, byteLength: body.length },
  });
  if (fin.status !== 200) fail(`finalize artifact: ${fin.status} ${fin.buffer}`);
  state.artifact = { artifactId: fin.json.artifactId, sha256, byteLength: body.length };
  saveState(state);
  log(`seeded: ${JSON.stringify(state)}`);
}

// Case and task need the case commands, which are installed by migrations newer than the previous
// release; they are therefore created on the candidate, after the upgrade.
async function seedWork() {
  const state = loadState();
  const suffix = randomUUID().slice(0, 8);
  const ada = (key) => ({ token: 'ada', key: `${key}-${suffix}` });
  const opened = await http('POST', '/v1/cases', {
    ...ada('case'),
    body: { title: 'Lifecycle case' },
  });
  if (opened.status !== 201) fail(`open case: ${opened.status} ${opened.buffer}`);
  state.caseId = opened.json.caseId;
  const task = await http('POST', `/v1/cases/${state.caseId}/tasks`, {
    ...ada('task'),
    body: { title: 'Lifecycle task' },
  });
  if (task.status !== 201) fail(`create task: ${task.status} ${task.buffer}`);
  state.taskId = task.json.taskId;

  saveState(state);
  log(`seeded work: case ${state.caseId} task ${state.taskId}`);
}

// Creates the messages.read grant through the admin route when the candidate has the function.
// Missing capability functions are reported loudly; --require turns that into a failure.
async function grant() {
  const state = loadState();
  if (state.capabilityGrant) {
    log(`capability grant already present: ${state.capabilityGrant.grantId}`);
    return;
  }
  const present = psql(
    `SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'core' AND p.proname = 'cmd_grant_capability'`,
  );
  if (present === '0') {
    const message =
      'core.cmd_grant_capability is NOT installed in this database: the messages.read grant cannot be created or verified';
    process.stdout.write(`::warning title=capability grant not exercised::${message}\n`);
    state.capabilityGrantStatus = 'missing-function';
    saveState(state);
    if (flag('require')) fail(message);
    return;
  }
  const created = await http('POST', `/v1/admin/tenants/${state.tenantId}/capability-grants`, {
    token: 'platform-admin',
    key: `grant-${randomUUID()}`,
    body: {
      principalId: state.principalId,
      capability: 'messages.read',
      scope: { recipientId: 'lifecycle-recipient' },
    },
  });
  if (created.status !== 201) fail(`grant messages.read: ${created.status} ${created.buffer}`);
  state.capabilityGrant = { grantId: created.json.grantId };
  state.capabilityGrantStatus = 'created';
  saveState(state);
  const listed = await http(
    'GET',
    `/v1/admin/tenants/${state.tenantId}/capability-grants?limit=100`,
    { token: 'platform-admin' },
  );
  if (
    listed.status !== 200 ||
    !listed.json.items.some((g) => g.grantId === state.capabilityGrant.grantId)
  ) {
    fail(`grant ${state.capabilityGrant.grantId} missing from list route: ${listed.status}`);
  }
  log(`messages.read grant ${state.capabilityGrant.grantId} created and listed`);
}

// Reports whether a core function that the service code calls is installed. A missing function is
// a visible warning, and a failure when --require is given.
function probeFunction() {
  const name = option('name');
  const [schema, proc] = name.split('.');
  const present = psql(
    `SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '${schema}' AND p.proname = '${proc}'`,
  );
  if (present !== '0') {
    log(`function ${name}: installed`);
    return;
  }
  const message = `function ${name} is NOT installed in the migrated database, but service code calls it`;
  process.stdout.write(`::warning title=missing database function::${message}\n`);
  log(`MISSING ${message}`);
  if (flag('require')) fail(message);
}

function freeze() {
  psql(
    `UPDATE core.recovery_state SET mode = 'freeze', reason = 'operator lifecycle backup', updated_at = clock_timestamp() WHERE state_key = 'singleton'`,
  );
  log(
    `recovery mode: ${psql(`SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'`)}`,
  );
}

function backupPaths() {
  const composeDir = join(stackRepo, 'infra', 'compose');
  return {
    repoRoot: stackRepo,
    composeDir,
    composeFile: join(composeDir, 'standalone.yaml'),
    envExample: join(composeDir, '.env.standalone.example'),
    envFile,
  };
}

function serviceImage() {
  return process.env.AGENTDB_SERVICE_IMAGE || 'agentdb-service:local';
}

// Copies a named volume to/from a host directory through the service image, as root, then hands the
// files to the right owner. Keeps the artifact volume operable without sudo on the host.
function volumeCopy({ volume, host, direction }) {
  const mount = direction === 'out' ? `${volume}:/vol:ro` : `${volume}:/vol`;
  const script =
    direction === 'out'
      ? `cp -a /vol/. /host/ && chown -R ${process.getuid()}:${process.getgid()} /host`
      : 'cp -a /host/. /vol/ && chown -R agentdb:node /vol && chmod 0700 /vol';
  run('docker', [
    'run',
    '--rm',
    '--user',
    '0',
    '--entrypoint',
    'sh',
    '-v',
    mount,
    '-v',
    `${host}:/host`,
    serviceImage(),
    '-c',
    script,
  ]);
}

async function backup() {
  const env = readEnv();
  const backupDir = resolve(option('dir'));
  mkdirSync(backupDir, { recursive: true });
  const m = await import(join(here, 'scripts', 'backup-restore.mjs'));
  const paths = backupPaths();
  const sql = await m.backupPostgres({ paths, repoRoot: stackRepo, env: process.env });
  writeFileSync(join(backupDir, 'backup.sql'), sql);
  const dumpSha = createHash('sha256').update(sql).digest('hex');
  const staging = join(backupDir, 'artifact-root');
  mkdirSync(staging, { recursive: true });
  volumeCopy({
    volume: env.AGENTDB_ARTIFACT_VOLUME || 'hndb_artifact_data',
    host: staging,
    direction: 'out',
  });
  const manifest = await m.backupArtifactDirectory({
    root: staging,
    backupDir: join(backupDir, 'artifacts'),
  });
  writeFileSync(
    join(backupDir, 'RELEASE.txt'),
    `service image: ${serviceImage()}\ndump sha256: ${dumpSha}\n`,
  );
  log(`postgres dump: ${sql.length} bytes sha256=${dumpSha}`);
  log(`artifact backup objects: ${JSON.stringify(manifest.objects)}`);
  if (!Array.isArray(manifest.objects) || manifest.objects.length < 1)
    fail('artifact backup is empty');
}

async function restorePrepare() {
  // Stack is already reset and postgres-only is up on an empty volume (see workflow).
  const env = readEnv();
  const db = env.POSTGRES_DB || 'agentdb';
  const roles = await import(join(here, 'packages', 'db-core', 'dist', 'index.js'));
  const marker = 'AgentDB standalone installer v1';
  psql(`CREATE DATABASE "${db}"`, { database: 'postgres' });
  psql(`COMMENT ON DATABASE "${db}" IS '${marker}'`, { database: 'postgres' });
  const provisionEnv = { ...process.env, ...env };
  for (const sql of roles.provisionRoleStatements(provisionEnv))
    psql(sql, { database: 'postgres' });
  for (const sql of roles.databaseHardenStatements()) psql(sql);
  psql(`GRANT CREATE ON DATABASE "${db}" TO agentdb_owner;`, { database: 'postgres' });
  log('empty database created, roles provisioned and hardened');
}

async function restore() {
  const env = readEnv();
  const backupDir = resolve(option('dir'));
  const m = await import(join(here, 'scripts', 'backup-restore.mjs'));
  const paths = backupPaths();
  await m.restoreDump({
    paths,
    repoRoot: stackRepo,
    env: process.env,
    dumpPath: join(backupDir, 'backup.sql'),
  });
  await m.reapplySecurityCatalog({ paths, repoRoot: stackRepo, env: process.env });
  const target = join(backupDir, 'restored-artifact-root');
  mkdirSync(target, { recursive: true });
  const restored = await m.restoreArtifactDirectory({
    backupDir: join(backupDir, 'artifacts'),
    targetRoot: target,
  });
  log(`artifact restore: ${JSON.stringify(restored)}`);
  volumeCopy({
    volume: env.AGENTDB_ARTIFACT_VOLUME || 'hndb_artifact_data',
    host: target,
    direction: 'in',
  });
  log(
    'postgres dump replayed, security catalog reapplied, artifact bytes restored into the new volume',
  );
}

function functionInstalled(name) {
  const [schema, proc] = name.split('.');
  return (
    psql(
      `SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '${schema}' AND p.proname = '${proc}'`,
    ) !== '0'
  );
}

// The documented unfreeze is POST /v1/admin/recovery/unfreeze (core.cmd_recovery_unfreeze). When the
// database lacks that function the operator-level fallback used by the repository's own restore
// test is applied and reported; --require turns the missing function into a failure.
async function unfreeze() {
  if (!functionInstalled('core.cmd_recovery_unfreeze')) {
    const message =
      'core.cmd_recovery_unfreeze is NOT installed: the documented unfreeze route cannot work; applying the SQL fallback from the restore test';
    process.stdout.write(`::warning title=recovery unfreeze function missing::${message}\n`);
    log(`MISSING ${message}`);
    if (flag('require')) fail(message);
    psql(
      `UPDATE core.recovery_state SET mode = 'active', reason = 'operator lifecycle restore verified', updated_at = clock_timestamp() WHERE state_key = 'singleton'`,
    );
    log(
      `recovery mode: ${psql(`SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'`)}`,
    );
    return;
  }
  const res = await http('POST', '/v1/admin/recovery/unfreeze', {
    token: 'platform-admin',
    key: `unfreeze-${randomUUID()}`,
    body: {},
  });
  log(`unfreeze: ${res.status} ${res.buffer.toString('utf8')}`);
  if (res.status !== 200) fail('recovery unfreeze was refused');
}

async function main() {
  switch (command) {
    case 'seed':
      return seed();
    case 'seed-work':
      return seedWork();
    case 'grant':
      return grant();
    case 'probe-function':
      return probeFunction();
    case 'freeze':
      return freeze();
    case 'ready':
      await waitReady(
        'api',
        'standalone-api',
        8081,
        flag('frozen') ? { frozen: true } : flag('active') ? { frozen: false } : {},
      );
      await waitReady('coordinator', 'standalone-coordinator', 8083);
      {
        // The product port also serves /ready and is reachable from the host.
        const res = await http('GET', '/ready');
        log(`ready api product port (host ${API}): ${res.status} ${res.buffer.toString('utf8')}`);
        if (res.status !== 200) fail('api product-port /ready is not 200');
      }
      return undefined;
    case 'snapshot':
      return snapshot(option('label'));
    case 'compare': {
      const a = readSnapshot(option('a'));
      const b = readSnapshot(option('b'));
      const problems = compareSnapshots(a, b, {
        ledger: flag('same-ledger') ? 'same' : 'superset',
      });
      if (problems.length > 0)
        fail(`snapshots ${a.label} -> ${b.label} differ:\n  ${problems.join('\n  ')}`);
      log(
        `snapshots ${a.label} -> ${b.label}: all compared tables, ledger and artifact bytes match`,
      );
      return undefined;
    }
    case 'backup':
      return backup();
    case 'restore-prepare':
      return restorePrepare();
    case 'restore':
      return restore();
    case 'unfreeze':
      return unfreeze();
    case 'copy-env': {
      cpSync(envFile, resolve(option('to')));
      return undefined;
    }
    default:
      throw new Error(
        'usage: node scripts/operator-lifecycle.mjs <seed|grant|freeze|ready|snapshot|compare|backup|restore-prepare|restore|unfreeze> [--stack DIR] [--state DIR]',
      );
  }
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.stack : err}\n`);
  process.exit(1);
});
