import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { databaseHardenStatements } from '../../packages/db-core/src/index.ts';

export interface PostgresBaseline {
  project: string;
  port: number;
  adminPassword: string;
  rolePassword: string;
  runId: string;
}

export interface PilotDatabase {
  database: string;
  port: number;
  rolePassword: string;
  close: () => Promise<void>;
}

export function validateBaseline(baseline: PostgresBaseline): void {
  if (
    !/^[a-f0-9]{12}$/.test(baseline.runId) ||
    baseline.project !== `agentdb-fixture-pilot-${baseline.runId}` ||
    !Number.isInteger(baseline.port) ||
    baseline.port < 1024 ||
    baseline.port > 65535 ||
    !/^[a-f0-9]{32}$/.test(baseline.adminPassword) ||
    !/^[a-f0-9]{32}$/.test(baseline.rolePassword)
  )
    throw new Error('Invalid owned PostgreSQL pilot fixture');
}

export async function fixturePhase<T>(phase: string, operation: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await operation();
  } finally {
    console.info(
      JSON.stringify({ fixturePhase: phase, milliseconds: Math.round(performance.now() - start) }),
    );
  }
}

export async function withPilotAdmin<T>(
  baseline: PostgresBaseline,
  database: string,
  operation: (client: pg.Client) => Promise<T>,
): Promise<T> {
  validateBaseline(baseline);
  if (
    database !== 'agentdb' &&
    database !== 'postgres' &&
    !new RegExp(`^agentdb_pilot_${baseline.runId}_[a-f0-9]{12}$`).test(database)
  )
    throw new Error('Administrator connection is outside the owned pilot databases');
  const client = new pg.Client({
    host: '127.0.0.1',
    port: baseline.port,
    database,
    user: 'agentdb_fixture',
    password: baseline.adminPassword,
    connectionTimeoutMillis: 10_000,
    query_timeout: 30_000,
  });
  try {
    await client.connect();
    return await operation(client);
  } finally {
    await client.end();
  }
}

export function databaseBootstrapStatements(database: string): string[] {
  if (!/^agentdb_pilot_[a-f0-9]{12}_[a-f0-9]{12}$/.test(database)) {
    throw new Error('Invalid owned pilot database name');
  }
  return databaseHardenStatements()
    .map((sql) => sql.replaceAll('DATABASE agentdb', `DATABASE "${database}"`))
    .concat([`GRANT CREATE ON DATABASE "${database}" TO agentdb_queue_owner;`]);
}

export async function createPilotDatabase(baseline: PostgresBaseline): Promise<PilotDatabase> {
  validateBaseline(baseline);
  const database = `agentdb_pilot_${baseline.runId}_${randomUUID().replaceAll('-', '').slice(0, 12)}`;
  let created = false;
  let closed = false;
  let cleanup: Promise<void> | undefined;
  const close = async (): Promise<void> => {
    if (!created || closed) return;
    cleanup ??= fixturePhase('drop-copy', () =>
      withPilotAdmin(baseline, 'postgres', async (client) => {
        await assertPilotCluster(client, baseline);
        await client.query(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
      }),
    );
    try {
      await cleanup;
      closed = true;
    } catch (error) {
      cleanup = undefined;
      throw error;
    }
  };
  try {
    await fixturePhase('clone', async () => {
      await withPilotAdmin(baseline, 'postgres', async (client) => {
        await assertPilotCluster(client, baseline);
        await client.query(`CREATE DATABASE "${database}" TEMPLATE agentdb`);
        created = true;
      });
      await withPilotAdmin(baseline, database, async (client) => {
        for (const sql of databaseBootstrapStatements(database)) await client.query(sql);
      });
    });
    return { database, port: baseline.port, rolePassword: baseline.rolePassword, close };
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Database copy setup and cleanup failed');
    }
    throw error;
  }
}

async function assertPilotCluster(client: pg.Client, baseline: PostgresBaseline): Promise<void> {
  const result = await client.query(
    "SELECT datallowconn, shobj_description(oid, 'pg_database') AS marker FROM pg_database WHERE datname='agentdb'",
  );
  if (
    result.rows[0]?.['datallowconn'] !== false ||
    result.rows[0]?.['marker'] !== `agentdb-fixture-${baseline.runId}`
  ) {
    throw new Error('Pilot cluster ownership marker does not match');
  }
}
