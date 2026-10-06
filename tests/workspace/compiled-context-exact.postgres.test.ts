import { bindBaselineEnv } from './postgres-baseline.env.ts';
import type { PilotDatabase } from './postgres-baseline.helpers.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  compileManifest,
  createCompiledContextExactEnv,
  createContextItem,
  createManifest,
  ownerQuery,
  TENANT_A,
  TENANT_B,
  withTenantRequest,
} from './compiled-context-exact.helpers.ts';
import {
  startCompiledContextExactStack,
  stopCompiledContextExactStack,
} from './compiled-context-exact.stack.ts';
import { readSnapshot } from './compiled-context-exact.read.ts';

const stackEnv = createCompiledContextExactEnv('core', 55486);

describe('compiled context exact contract paths', () => {
  let pilot: PilotDatabase | undefined;
  beforeAll(async () => {
    pilot = await bindBaselineEnv(stackEnv);
    await startCompiledContextExactStack(stackEnv, pilot);
  }, 240_000);

  afterAll(async () => {
    await stopCompiledContextExactStack(stackEnv, pilot);
  }, 120_000);

  it('records the current schema component version', async () => {
    const row = await ownerQuery(
      `SELECT version FROM core.component_versions WHERE component = 'schema';`,
      undefined,
      stackEnv,
    );
    expect(row.rows[0]?.['version']).toBe('000178__optional_database_modules_release');
  });

  it('keeps legacy compile snapshots hash-only and rejects exact consumers', async () => {
    const item = await createContextItem(
      TENANT_A,
      {
        authorityClass: 'user_request',
        provenance: 'operator',
        classification: 'internal',
        content: 'legacy compile bytes',
      },
      stackEnv,
    );
    const manifest = await createManifest(TENANT_A, [item.itemId], undefined, stackEnv);
    const compiled = await compileManifest(TENANT_A, manifest.manifestId, undefined, stackEnv);
    const snapshot = await readSnapshot(TENANT_A, compiled.snapshotId, stackEnv);
    expect(snapshot?.['rendered_artifact_id']).toBeNull();
    expect(snapshot?.['template_version']).toBeNull();
    await expect(
      ownerQuery(
        `SELECT core.require_exact_compiled_snapshot($1::uuid, $2::uuid)`,
        [TENANT_A, compiled.snapshotId],
        stackEnv,
      ),
    ).rejects.toThrow(/legacy snapshot|validation_failed/);
  }, 60_000);

  it('grants cmd_record_compiled_context to runtime roles only', async () => {
    const grants = await ownerQuery(
      `SELECT grantee FROM information_schema.routine_privileges
        WHERE routine_schema = 'core'
          AND routine_name = 'cmd_record_compiled_context'
          AND privilege_type = 'EXECUTE'
          AND grantee IN ('agentdb_api', 'agentdb_coordinator', 'PUBLIC')
        ORDER BY grantee;`,
      undefined,
      stackEnv,
    );
    expect(grants.rows.map((row) => row['grantee'])).toEqual([
      'agentdb_api',
      'agentdb_coordinator',
    ]);
  });

  it('hides compiled snapshots from another tenant', async () => {
    const item = await createContextItem(
      TENANT_A,
      {
        authorityClass: 'preferences',
        provenance: 'user',
        classification: 'internal',
        content: 'tenant secret',
      },
      stackEnv,
    );
    const manifest = await createManifest(TENANT_A, [item.itemId], undefined, stackEnv);
    const compiled = await compileManifest(TENANT_A, manifest.manifestId, undefined, stackEnv);
    await withTenantRequest(
      TENANT_B,
      async (client) => {
        const row = await client.query(
          `SELECT count(*)::int AS n FROM core.compiled_context_snapshots
          WHERE snapshot_id = $1::uuid`,
          [compiled.snapshotId],
        );
        expect(row.rows[0]?.['n']).toBe(0);
      },
      stackEnv,
    );
  }, 60_000);
});
