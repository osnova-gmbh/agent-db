import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  SECURITY_SNAPSHOT_QUERIES,
  assertSecurityInvariants,
  databaseHardenStatements,
  evaluateComponentCompatibility,
  normalizeSecuritySnapshot,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { closeProofContext, createProofContext } from '../../scripts/pgboss-proof/context.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));

describe('queue delivery migration and role boundary', () => {
  it('installs additive core functions before queue schema and retains narrow roles', async () => {
    const ctx = await createProofContext();
    const admin = new pg.Client({
      ...ctx.connection('agentdb_local'),
      password: ctx.env.POSTGRES_PASSWORD,
    });
    try {
      await composeUp({ paths: ctx.paths, env: ctx.env });
      await admin.connect();
      for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
      for (const sql of databaseHardenStatements()) await admin.query(sql);
      await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
      await runCoreMigrations(root, ctx.connection('agentdb_migrator'), { mode: 'up' });
      for (const sql of queueInstallPreludeStatements()) await admin.query(sql);
      await installQueueSchema(ctx.connection('agentdb_queue_migrator'));
      for (const sql of queueOwnershipAndGrantStatements()) await admin.query(sql);
      const { rows } = await admin.query<{
        directCore: boolean;
        coreBridge: boolean;
        ownerQueueRead: boolean;
      }>(`SELECT
        has_table_privilege('agentdb_queue_api','core.queue_dispatches','SELECT') AS "directCore",
        has_function_privilege('agentdb_queue_api',
          'core.queue_claim_delivery(uuid,uuid,integer,text,bytea)','EXECUTE') AS "coreBridge",
        has_table_privilege('agentdb_owner','pgboss.job','SELECT') AS "ownerQueueRead"`);
      expect(rows[0]).toEqual({ directCore: false, coreBridge: true, ownerQueueRead: true });
      const components = await admin.query(`SELECT component,version
        FROM core.component_versions ORDER BY component`);
      expect(evaluateComponentCompatibility(RELEASE_MANIFEST.components, components.rows)).toEqual({
        compatible: true,
        failures: [],
      });
      const claimRelease = await admin.query(
        'SELECT core.claim_release_compatibility() AS release',
      );
      expect(claimRelease.rows[0].release.schemaSurface).toBe(RELEASE_MANIFEST.components.schema);
      const beforeCutover = await admin.query('SELECT core.queue_cutover_readiness() AS readiness');
      expect(beforeCutover.rows[0].readiness).toMatchObject({
        ready: false,
        cutoverEnabled: false,
        unboundRunnableDispatches: 0,
        unboundActiveAttempts: 0,
      });
      await admin.query('UPDATE core.queue_cutover_state SET enabled=true WHERE singleton');
      expect(
        (await admin.query('SELECT core.queue_cutover_readiness() AS readiness')).rows[0].readiness
          .ready,
      ).toBe(true);
      await admin.query('UPDATE core.queue_cutover_state SET enabled=false WHERE singleton');
      const coreRole = new pg.Client(ctx.connection('agentdb_api'));
      await coreRole.connect();
      try {
        await expect(coreRole.query('SELECT id FROM pgboss.job LIMIT 1')).rejects.toMatchObject({
          code: '42501',
        });
        await coreRole.query('BEGIN');
        await coreRole.query('SET LOCAL ROLE agentdb_queue_api');
        await coreRole.query('SELECT id FROM pgboss.job LIMIT 1');
        await coreRole.query('ROLLBACK');
        await expect(coreRole.query('SELECT id FROM pgboss.job LIMIT 1')).rejects.toMatchObject({
          code: '42501',
        });
        await coreRole.query('BEGIN');
        await coreRole.query('SET LOCAL ROLE agentdb_queue_api');
        await coreRole.query('COMMIT');
        await expect(coreRole.query('SELECT id FROM pgboss.job LIMIT 1')).rejects.toMatchObject({
          code: '42501',
        });
        await expect(coreRole.query('SET ROLE agentdb_queue_coordinator')).rejects.toMatchObject({
          code: '42501',
        });
      } finally {
        await coreRole.query('ROLLBACK').catch(() => undefined);
        await coreRole.end();
      }
      const unrelatedRole = new pg.Client(ctx.connection('agentdb_health'));
      await unrelatedRole.connect();
      try {
        await expect(unrelatedRole.query('SET ROLE agentdb_queue_api')).rejects.toMatchObject({
          code: '42501',
        });
        await expect(
          unrelatedRole.query('SET ROLE agentdb_queue_coordinator'),
        ).rejects.toMatchObject({ code: '42501' });
      } finally {
        await unrelatedRole.end();
      }
      const snapshot = {
        roles: (await admin.query(SECURITY_SNAPSHOT_QUERIES.roles)).rows,
        memberships: (await admin.query(SECURITY_SNAPSHOT_QUERIES.memberships)).rows,
        owners: (await admin.query(SECURITY_SNAPSHOT_QUERIES.owners)).rows,
        privileges: (await admin.query(SECURITY_SNAPSHOT_QUERIES.privileges)).rows,
        defaultPrivileges: (await admin.query(SECURITY_SNAPSHOT_QUERIES.defaultPrivileges)).rows,
      };
      assertSecurityInvariants(normalizeSecuritySnapshot(snapshot));
    } finally {
      await admin.end().catch(() => undefined);
      await closeProofContext(ctx);
    }
  }, 240_000);
});
