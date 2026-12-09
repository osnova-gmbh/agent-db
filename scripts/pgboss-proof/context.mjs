import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFile, unlink } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import pg from 'pg';
import { composeConfig, composeReset, composeUp, readComposeEnv } from '../compose.mjs';
import {
  databaseHardenStatements,
  provisionRoleStatements,
} from '../../packages/db-core/dist/index.js';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/dist/install.js';
export { createProofContext } from './fixture.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const packageRoot = join(root, 'packages', 'queue-boundary', 'node_modules', 'pg-boss');
const { PgBoss } = await import(pathToFileURL(join(packageRoot, 'dist', 'index.js')).href);
export const queueName = 'agentdb.p0.proof';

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
  const rendered = await composeConfig({ paths, env });
  if (!/host_ip:\s*127\.0\.0\.1/.test(rendered.stdout)) {
    throw new Error('proof Compose port must bind to 127.0.0.1');
  }
  await composeUp({ paths, env });
  const values = readComposeEnv(paths);
  assert.equal(values.POSTGRES_DB, 'agentdb');
  const admin = values.POSTGRES_USER || 'agentdb_local';
  ctx.adminClient = new pg.Client({ ...ctx.connection(admin), password: env.POSTGRES_PASSWORD });
  await ctx.adminClient.connect();
  for (const [index, sql] of provisionRoleStatements(env).entries()) {
    try {
      await ctx.adminClient.query(sql);
    } catch (error) {
      throw new Error(`fixture role statement ${index} failed (${error.code ?? 'unknown'})`);
    }
  }
  for (const sql of databaseHardenStatements()) await ctx.adminClient.query(sql);
  for (const sql of queueInstallPreludeStatements()) await ctx.adminClient.query(sql);
  const { schemaVersion } = await installQueueSchema(ctx.connection('agentdb_queue_migrator'));
  assert.equal(schemaVersion, 37);
  for (const sql of queueOwnershipAndGrantStatements()) await ctx.adminClient.query(sql);
  return { schemaVersion };
}

async function installCoreFixture(ctx) {
  // Queue role can execute one protected command but has no direct core DML.
  await ctx.adminClient.query(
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

async function openRuntime(ctx) {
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
}

export async function prepareProofContext(ctx) {
  const { schemaVersion } = await installSchemas(ctx);
  const topology = await installCoreFixture(ctx);
  await openRuntime(ctx);
  const metadata = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8'));
  assert.equal(metadata.version, '12.27.0');
  const { rows } = await ctx.adminClient.query('SHOW server_version_num');
  const serverVersionNum = Number(rows[0].server_version_num);
  assert.equal(Math.floor(serverVersionNum / 10000), 17);
  assert.equal(Number(process.versions.node.split('.')[0]), 24);
  return {
    packageVersion: metadata.version,
    schemaVersion,
    postgresVersion: 17,
    nodeVersion: process.versions.node,
    sameDatabase: topology.database,
  };
}

export async function closeProofContext(ctx) {
  const failures = [];
  try {
    await ctx.adminClient?.end();
  } catch (error) {
    failures.push(error);
  }
  try {
    await ctx.boss?.stop({ graceful: false, timeout: 1000 });
  } catch (error) {
    failures.push(error);
  }
  try {
    await composeReset({ paths: ctx.paths, env: ctx.env });
  } catch (error) {
    failures.push(error);
  }
  try {
    await unlink(ctx.paths.envFile);
  } catch (error) {
    failures.push(error);
  }
  try {
    await unlink(ctx.paths.composeFile);
  } catch (error) {
    failures.push(error);
  }
  if (failures.length) throw new AggregateError(failures, 'proof cleanup failed');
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
