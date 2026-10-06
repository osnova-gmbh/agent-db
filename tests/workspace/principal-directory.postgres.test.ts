import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { lookupPrincipalMemberships } from '../../packages/database/src/principal-directory.ts';
import { composePaths, composeQuery, composeReset, composeUp } from '../../scripts/compose.mjs';
import { acquirePilotDatabase, pilotPhase } from './postgres-baseline.context.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';

const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const port = 55468;

describe('principal membership directory (000065)', () => {
  const project = `agentdb-principal-dir-${randomUUID().slice(0, 8)}`;
  const canary = `CANARY_${project}_do_not_print`;
  const paths = composePaths(repoRoot);
  let apiPool: pg.Pool;
  let ownerPool: pg.Pool;
  let pilot: PilotDatabase | undefined;
  let coldStarted = false;

  beforeAll(async () => {
    pilot = await acquirePilotDatabase();
    const env = {
      ...process.env,
      AGENTDB_COMPOSE_PROJECT: project,
      POSTGRES_HOST_PORT: String(port),
      AGENTDB_PG_VOLUME: `${project}_pg`,
      AGENTDB_PG_NETWORK: `${project}_net`,
      AGENTDB_ROLE_CANARY: canary,
    };
    if (!pilot) {
      coldStarted = true;
      await composeReset({ paths, env }).catch(() => undefined);
      await pilotPhase('cold-startup', async () => {
        await composeUp({ paths, env });
      });
      await pilotPhase('cold-roles', async () => {
        for (const sql of provisionRoleStatements(env)) await composeQuery(sql, { paths, env });
      });
      await pilotPhase('cold-hardening', async () => {
        for (const sql of databaseHardenStatements()) await composeQuery(sql, { paths, env });
      });
      await pilotPhase('cold-migrations', async () => {
        await runCoreMigrations(
          repoRoot,
          {
            host: '127.0.0.1',
            port,
            database: 'agentdb',
            user: 'agentdb_migrator',
            password: canary,
          },
          { mode: 'up' },
        );
      });
    }
    apiPool = new pg.Pool({
      host: '127.0.0.1',
      port: pilot?.port ?? port,
      user: 'agentdb_api',
      password: pilot?.rolePassword ?? canary,
      database: pilot?.database ?? 'agentdb',
      max: 4,
    });
    ownerPool = new pg.Pool({
      host: '127.0.0.1',
      port: pilot?.port ?? port,
      user: 'agentdb_migrator',
      password: pilot?.rolePassword ?? canary,
      database: pilot?.database ?? 'agentdb',
      max: 2,
    });
    const owner = await ownerPool.connect();
    try {
      await owner.query('SET ROLE agentdb_owner');
      await owner.query(`SELECT core.set_test_clock('2026-01-01T00:00:00Z'::timestamptz)`);
      const tenantId = randomUUID();
      await owner.query(
        `INSERT INTO core.tenants (tenant_id, slug, display_name, lifecycle, version)
         VALUES ($1::uuid, $2, 'Principal Dir', 'active', 1)`,
        [tenantId, `pd-${randomUUID().slice(0, 8)}`],
      );
      const principalId = randomUUID();
      await owner.query(
        `INSERT INTO core.principals (principal_id, kind, display_name, status)
         VALUES ($1::uuid, 'user', 'Lookup User', 'active')`,
        [principalId],
      );
      await owner.query(
        `INSERT INTO core.principal_identities (identity_id, principal_id, issuer, subject)
         VALUES ($1::uuid, $2::uuid, 'https://idp.example', 'lookup-user')`,
        [randomUUID(), principalId],
      );
      await owner.query(
        `INSERT INTO core.memberships (tenant_id, membership_id, principal_id, role_name, valid_from)
         VALUES ($1::uuid, $2::uuid, $3::uuid, 'member', core.now())`,
        [tenantId, randomUUID(), principalId],
      );
      await owner.query('DELETE FROM core.test_clock');
    } finally {
      owner.release();
    }
  }, 240_000);

  afterAll(async () => {
    await apiPool?.end().catch(() => undefined);
    await ownerPool?.end().catch(() => undefined);
    if (pilot) await pilot.close();
    else if (coldStarted)
      await composeReset({
        paths,
        env: {
          ...process.env,
          AGENTDB_COMPOSE_PROJECT: project,
          AGENTDB_PG_VOLUME: `${project}_pg`,
          AGENTDB_PG_NETWORK: `${project}_net`,
        },
      }).catch(() => undefined);
  }, 120_000);

  it('resolves active principal memberships through agentdb_api', async () => {
    const result = await lookupPrincipalMemberships(apiPool, 'https://idp.example', 'lookup-user');
    expect(result.identity?.status).toBe('active');
    expect(result.memberships.length).toBe(1);
    expect(result.memberships[0]?.tenantId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});
