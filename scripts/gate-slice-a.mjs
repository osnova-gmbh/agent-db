import { spawn } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  MIGRATION_EXIT,
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  discoverCoreMigrations,
  normalizeSecuritySnapshot,
  runCoreMigrations,
} from '../packages/db-core/dist/index.js';
import { createRuntimePools } from '../packages/platform-runtime/dist/index.js';
import {
  PG_BOSS_PACKAGE_VERSION,
  PG_BOSS_SCHEMA_VERSION,
} from '../packages/queue-boundary/dist/index.js';

const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const GATES = [
  'fresh-compose-migrate',
  'migrate-twice',
  'checksum-tamper',
  'role-grant-snapshot',
  'separate-core-queue-creds',
  'cross-schema-denial',
  'public-not-writable',
  'release-manifest',
];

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

function safeDiagnostic(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/postgres:\/\/[^\s]+/gi, 'postgres://REDACTED')
    .replace(/(password|secret)=?\s*[^\s]+/gi, '$1=REDACTED')
    .replaceAll(...secretReplacement());
}

function secretReplacement() {
  const secrets = Object.entries(process.env)
    .filter(([key, value]) => key.startsWith('AGENTDB_PASSWORD_') && value)
    .map(([, value]) => value)
    .sort((a, b) => b.length - a.length);
  if (secrets.length === 0) return ['', ''];
  return [new RegExp(secrets.map(escapeRegExp).join('|'), 'g'), 'REDACTED'];
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function serviceLifecycle(name) {
  const entry = join(repoRoot, 'services', name, 'dist', 'main.js');
  const child = spawn(process.execPath, [entry], {
    cwd: repoRoot,
    env: process.env,
    shell: false,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  let output = '';
  child.stdout.on('data', (chunk) => (output += chunk));
  child.stderr.on('data', (chunk) => (output += chunk));
  const waitFor = (event) =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`${name} ${event} timed out`)), 15_000);
      const inspect = () => {
        if (output.split(/\r?\n/).some((line) => line.includes(`"event":"${event}"`))) {
          clearTimeout(timer);
          resolve();
        }
      };
      child.stdout.on('data', inspect);
      child.once('exit', (code) => {
        clearTimeout(timer);
        reject(new Error(`${name} exited ${code} before ${event}`));
      });
      inspect();
    });
  try {
    await waitFor('startup');
    const stopped = waitFor('shutdown');
    const closed = new Promise((resolve) => child.once('close', resolve));
    child.send('shutdown');
    await stopped;
    const code = await closed;
    if (code !== 0) throw new Error(`${name} shutdown exited ${code}`);
  } finally {
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}

async function expectDenied(client, sql) {
  try {
    await client.query(sql);
  } catch (error) {
    if (['42501', '42P01', '3F000'].includes(error?.code)) return;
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
    for (const service of ['api', 'coordinator']) await serviceLifecycle(service);
  },
  async 'cross-schema-denial'() {
    for (const service of ['api', 'coordinator']) {
      const pools = createRuntimePools({ service, env: process.env });
      try {
        await pools.connect();
        const core = await pools.core.connect();
        const queue = await pools.queue.connect();
        try {
          await core.query('SELECT 1 FROM core.component_versions');
          await expectDenied(core, 'SELECT 1 FROM pgboss.job');
          await queue.query('SELECT 1 FROM pgboss.job');
          await expectDenied(queue, 'SELECT 1 FROM core.component_versions');
        } finally {
          core.release();
          queue.release();
        }
      } finally {
        await pools.close();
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
    if (JSON.stringify(manifest.core.migrations) !== JSON.stringify(migrations))
      throw new Error('core manifest mismatch');
    if (manifest.api.package !== api.name || manifest.api.version !== api.version)
      throw new Error('API manifest mismatch');
    if (manifest.postgres.major !== Math.floor(server / 10_000))
      throw new Error('PostgreSQL manifest mismatch');
    if (
      manifest.pgboss.package !== PG_BOSS_PACKAGE_VERSION ||
      manifest.pgboss.schema !== PG_BOSS_SCHEMA_VERSION ||
      queueVersion !== PG_BOSS_SCHEMA_VERSION
    )
      throw new Error('pg-boss manifest mismatch');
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
