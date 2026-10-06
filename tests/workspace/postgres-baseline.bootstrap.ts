import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { composePaths, composeReset, composeUp } from '../../scripts/compose.mjs';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  ROLE_CANARY_ENV,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import {
  fixturePhase,
  validateBaseline,
  withPilotAdmin,
  type PostgresBaseline,
} from './postgres-baseline.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));

async function unusedPort(): Promise<number> {
  const server = createServer();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close((error) => {
        if (error) reject(error);
        else if (address === null || typeof address === 'string')
          reject(new Error('Cannot reserve fixture port'));
        else resolve(address.port);
      });
    });
  });
}

export function pilotComposeEnv(baseline: PostgresBaseline): NodeJS.ProcessEnv {
  validateBaseline(baseline);
  return {
    ...process.env,
    AGENTDB_TEST_COMPOSE_OVERRIDE_FILE: process.env['AGENTDB_TEST_COMPOSE_OVERRIDE_FILE'] ?? '',
    AGENTDB_COMPOSE_PROJECT: baseline.project,
    AGENTDB_PG_VOLUME: `${baseline.project}_pg`,
    AGENTDB_PG_NETWORK: `${baseline.project}_net`,
    POSTGRES_HOST_PORT: String(baseline.port),
    POSTGRES_USER: 'agentdb_fixture',
    POSTGRES_PASSWORD: baseline.adminPassword,
    POSTGRES_DB: 'agentdb',
  };
}

export async function stopPostgresBaseline(baseline: PostgresBaseline): Promise<void> {
  await fixturePhase('cluster-cleanup', async () => {
    await composeReset({ paths: composePaths(repoRoot), env: pilotComposeEnv(baseline) });
  });
}

async function installBaseline(baseline: PostgresBaseline): Promise<void> {
  await fixturePhase('roles', () =>
    withPilotAdmin(baseline, 'agentdb', async (client) => {
      for (const sql of provisionRoleStatements({ [ROLE_CANARY_ENV]: baseline.rolePassword }))
        await client.query(sql);
      for (const sql of databaseHardenStatements()) await client.query(sql);
    }),
  );
  const config = {
    host: '127.0.0.1',
    port: baseline.port,
    database: 'agentdb',
    password: baseline.rolePassword,
  };
  await fixturePhase('migrations', async () => {
    await runCoreMigrations(repoRoot, { ...config, user: 'agentdb_migrator' }, { mode: 'up' });
  });
  await fixturePhase('queue-install', () =>
    withPilotAdmin(baseline, 'agentdb', async (client) => {
      for (const sql of queueInstallPreludeStatements()) await client.query(sql);
      await installQueueSchema({ ...config, user: 'agentdb_queue_migrator' });
      for (const sql of queueOwnershipAndGrantStatements()) await client.query(sql);
    }),
  );
  await withPilotAdmin(baseline, 'postgres', async (client) => {
    await client.query(`COMMENT ON DATABASE agentdb IS 'agentdb-fixture-${baseline.runId}'`);
    await client.query('ALTER DATABASE agentdb ALLOW_CONNECTIONS false');
  });
}

export async function startPostgresBaseline(): Promise<PostgresBaseline> {
  const runId = randomUUID().replaceAll('-', '').slice(0, 12);
  const baseline: PostgresBaseline = {
    runId,
    project: `agentdb-fixture-pilot-${runId}`,
    port: await unusedPort(),
    adminPassword: randomUUID().replaceAll('-', ''),
    rolePassword: randomUUID().replaceAll('-', ''),
  };
  try {
    await fixturePhase('cluster-startup', async () => {
      await composeUp({ paths: composePaths(repoRoot), env: pilotComposeEnv(baseline) });
    });
    await installBaseline(baseline);
    return baseline;
  } catch (error) {
    await stopPostgresBaseline(baseline);
    throw error;
  }
}
