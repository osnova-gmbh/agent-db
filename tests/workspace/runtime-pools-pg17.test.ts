import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createRuntimePools } from '../../packages/platform-runtime/src/index.ts';
import { ROLE_CANARY_ENV, provisionRoleStatements } from '../../packages/db-core/src/index.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const paths = composePaths(repoRoot);
const password = 'runtime-pool-canary';

describe('runtime pools on PostgreSQL 17', () => {
  it('connects all four identities with isolated search paths', async () => {
    const env = {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: 'agentdb-runtime-pools',
      AGENTDB_PG_VOLUME: 'agentdb_runtime_pools_pg',
      AGENTDB_PG_NETWORK: 'agentdb_runtime_pools_net',
      POSTGRES_HOST_PORT: '55439',
      [ROLE_CANARY_ENV]: password,
      AGENTDB_PASSWORD_agentdb_api: password,
      AGENTDB_PASSWORD_agentdb_queue_api: password,
      AGENTDB_PASSWORD_agentdb_coordinator: password,
      AGENTDB_PASSWORD_agentdb_queue_coordinator: password,
    };
    await composeReset({ paths, env }).catch(() => undefined);
    try {
      await composeUp({ paths, env });
      for (const sql of provisionRoleStatements(env)) {
        await composeQuery(sql, { paths, env });
      }
      await composeQuery(
        'CREATE SCHEMA IF NOT EXISTS core AUTHORIZATION agentdb_owner; ' +
          'CREATE SCHEMA IF NOT EXISTS pgboss AUTHORIZATION agentdb_queue_owner;',
        { paths, env },
      );

      for (const service of ['api', 'coordinator'] as const) {
        const pools = createRuntimePools({ service, env });
        try {
          await pools.connect();
          for (const [name, pool, schema] of [
            ['core', pools.core, 'core'],
            ['queue', pools.queue, 'pgboss'],
          ] as const) {
            const client = await pool.connect();
            const result = await client.query(
              'SELECT 1 AS ok, session_user, current_setting(\'search_path\') AS search_path',
            );
            client.release();
            const expectedRole =
              service === 'api'
                ? name === 'core'
                  ? 'agentdb_api'
                  : 'agentdb_queue_api'
                : name === 'core'
                  ? 'agentdb_coordinator'
                  : 'agentdb_queue_coordinator';
            expect(result.rows[0]).toMatchObject({
              ok: 1,
              session_user: expectedRole,
              search_path: `${schema},pg_catalog`,
            });
          }
        } finally {
          await pools.close();
        }
      }
    } finally {
      await composeReset({ paths, env }).catch(() => undefined);
    }
  }, 180_000);
});
