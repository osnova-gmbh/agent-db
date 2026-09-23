import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import pg from 'pg';
import {
  composePaths,
  composeQuery,
  composeReset,
  composeUp,
  readComposeEnv,
} from '../compose.mjs';
import {
  databaseHardenStatements,
  provisionRoleStatements,
} from '../../packages/db-core/dist/index.js';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/dist/install.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const packageRoot = join(root, 'packages', 'queue-boundary', 'node_modules', 'pg-boss');
const { PgBoss } = await import(pathToFileURL(join(packageRoot, 'dist', 'index.js')).href);
export const queueName = 'agentdb.p0.proof';

async function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => resolve(address.port));
    });
  });
}

export async function createProofContext() {
  const port = await freePort();
  const id = randomBytes(5).toString('hex');
  const password = randomBytes(16).toString('hex');
  return {
    paths: composePaths(root),
    env: {
      ...process.env,
      AGENTDB_ROLE_CANARY: password,
      AGENTDB_COMPOSE_PROJECT: `agentdb-p0-${id}`,
      POSTGRES_HOST_PORT: String(port),
      AGENTDB_PG_VOLUME: `agentdb_p0_${id}_pg`,
      AGENTDB_PG_NETWORK: `agentdb_p0_${id}_net`,
    },
    connection: (user) => ({ host: '127.0.0.1', port, database: 'agentdb', user, password }),
    boss: undefined,
    adminClient: undefined,
  };
}

export async function withClient(ctx, user, work) {
  const client = new pg.Client(ctx.connection(user));
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}

export async function transaction(ctx, user, work, commit = true) {
  return withClient(ctx, user, async (client) => {
    await client.query('BEGIN');
    try {
      const db = { executeSql: (sql, values) => client.query(sql, values) };
      const result = await work(client, db);
      await client.query(commit ? 'COMMIT' : 'ROLLBACK');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
  });
}

async function installSchemas(ctx) {
  const { paths, env } = ctx;
  await composeUp({ paths, env });
  const values = readComposeEnv(paths);
  assert.equal(values.POSTGRES_DB, 'agentdb');
  for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
  for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
  for (const sql of queueInstallPreludeStatements()) await composeQuery(sql, { paths, env });
  const { schemaVersion } = await installQueueSchema(ctx.connection('agentdb_queue_migrator'));
  assert.equal(schemaVersion, 37);
  for (const sql of queueOwnershipAndGrantStatements()) await composeQuery(sql, { paths, env });
  return { values, schemaVersion };
}

async function installCoreFixture(ctx) {
  // Queue role can execute one protected command but has no direct core DML.
  await composeQuery(
    `CREATE SCHEMA core AUTHORIZATION agentdb_owner;
     CREATE TABLE core.p0_receipts (id uuid PRIMARY KEY, outcome text NOT NULL);
     ALTER TABLE core.p0_receipts OWNER TO agentdb_owner;
     CREATE FUNCTION core.p0_record(p_id uuid, p_outcome text) RETURNS void
     LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog AS $$
       INSERT INTO core.p0_receipts(id, outcome) VALUES (p_id, p_outcome)
       ON CONFLICT (id) DO UPDATE SET outcome = EXCLUDED.outcome;
     $$;
     ALTER FUNCTION core.p0_record(uuid, text) OWNER TO agentdb_owner;
     REVOKE ALL ON FUNCTION core.p0_record(uuid, text) FROM PUBLIC;
     GRANT USAGE ON SCHEMA core TO agentdb_queue_api;
     GRANT EXECUTE ON FUNCTION core.p0_record(uuid, text) TO agentdb_queue_api;`,
    { paths: ctx.paths, env: ctx.env },
  );
  const topology = await withClient(ctx, 'agentdb_queue_api', async (client) => {
    const { rows } = await client.query(
      'SELECT current_database() AS database, current_user AS role',
    );
    await assert.rejects(client.query('SELECT * FROM core.p0_receipts'), /permission denied/);
    await assert.rejects(
      client.query('INSERT INTO core.p0_receipts VALUES ($1, $2)', [
        randomBytes(16).toString('hex'),
        'denied',
      ]),
      /permission denied/,
    );
    return rows[0];
  });
  assert.deepEqual(topology, { database: 'agentdb', role: 'agentdb_queue_api' });
  return topology;
}

async function openRuntime(ctx, values) {
  ctx.boss = new PgBoss({
    ...ctx.connection('agentdb_queue_api'),
    schema: 'pgboss',
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
    monitorIntervalSeconds: 1,
  });
  ctx.boss.on('error', () => undefined);
  await ctx.boss.start();
  await ctx.boss.createQueue(queueName, { retryLimit: 1, retryDelay: 0, expireInSeconds: 1 });
  const admin = values.POSTGRES_USER || 'agentdb_local';
  ctx.adminClient = new pg.Client({ ...ctx.connection(admin), password: values.POSTGRES_PASSWORD });
  await ctx.adminClient.connect();
}

export async function prepareProofContext(ctx) {
  const { values, schemaVersion } = await installSchemas(ctx);
  const topology = await installCoreFixture(ctx);
  await openRuntime(ctx, values);
  const metadata = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  assert.equal(metadata.version, '12.27.0');
  const { rows } = await ctx.adminClient.query('SHOW server_version_num');
  const serverVersionNum = Number(rows[0].server_version_num);
  assert.equal(Math.floor(serverVersionNum / 10000), 17);
  assert.equal(Number(process.versions.node.split('.')[0]), 22);
  return {
    packageVersion: metadata.version,
    schemaVersion,
    postgresVersion: 17,
    nodeVersion: process.versions.node,
    sameDatabase: topology.database,
  };
}

export async function closeProofContext(ctx) {
  await ctx.adminClient?.end().catch(() => undefined);
  await ctx.boss?.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);
  await composeReset({ paths: ctx.paths, env: ctx.env }).catch(() => undefined);
}

class StaleDelivery extends Error {}

async function lockedDelivery(client, delivery) {
  const { rows } = await client.query(
    `SELECT retry_count, state,
            started_on + expire_seconds * interval '1 second' AS expiration_deadline,
            CASE WHEN heartbeat_seconds IS NULL THEN NULL
                 ELSE heartbeat_on + heartbeat_seconds * interval '1 second' END AS heartbeat_deadline,
            clock_timestamp() < started_on + expire_seconds * interval '1 second' AS within_expiration,
            (heartbeat_seconds IS NULL OR clock_timestamp() < heartbeat_on + heartbeat_seconds * interval '1 second') AS within_heartbeat
       FROM pgboss.job WHERE name = $1 AND id = $2::uuid FOR UPDATE`,
    [queueName, delivery.id],
  );
  const row = rows[0];
  if (
    !row ||
    row.state !== 'active' ||
    row.retry_count !== delivery.retryCount ||
    !row.within_expiration ||
    !row.within_heartbeat
  )
    return null;
  return row;
}

async function requireLiveDeadline(client, row) {
  const result = await client.query(
    `SELECT clock_timestamp() < $1::timestamptz
            AND ($2::timestamptz IS NULL OR clock_timestamp() < $2::timestamptz) AS live`,
    [row.expiration_deadline, row.heartbeat_deadline],
  );
  if (!result.rows[0].live) throw new StaleDelivery('delivery expired during transaction');
}

export async function fencedDelivery(ctx, delivery, command, extra = async () => {}) {
  try {
    return await transaction(ctx, 'agentdb_queue_api', async (client, db) => {
      const row = await lockedDelivery(client, delivery);
      if (!row) return { accepted: false, affected: 0 };
      await extra(client);
      await requireLiveDeadline(client, row);
      const args = command === 'touch' ? [{ db }] : [{ proof: command }, { db }];
      const response = await ctx.boss[command](queueName, delivery.id, ...args);
      assert.equal(response.affected, 1);
      await requireLiveDeadline(client, row);
      return { accepted: true, affected: response.affected };
    });
  } catch (error) {
    if (error instanceof StaleDelivery) return { accepted: false, affected: 0 };
    throw error;
  }
}
