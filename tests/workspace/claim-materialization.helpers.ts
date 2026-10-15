import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  finalizeArtifactViaApi,
  type FinalizedArtifactSeed,
} from './artifact-finalize-required.helpers.ts';
import {
  acceptRunQuery,
  acceptRunQueryRaw,
  claimDispatch,
  startWorkLineageStack,
  type WorkLineageStack,
} from './work-lineage-settlement-kind.helpers.ts';

export type ClaimMaterializationStack = WorkLineageStack;

export async function startClaimMaterializationStack(options: {
  project: string;
  port: number;
  adminPort: number;
  isolatedDatabase?: string;
  historicalMigrationCeiling?: 199;
  legacyDefaultPoolId?: () => string | undefined;
}): Promise<ClaimMaterializationStack> {
  return startWorkLineageStack(options);
}

export async function countAttempts(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
): Promise<number> {
  const row = await ownerQuery(`SELECT count(*)::int AS n FROM core.work_attempts;`);
  return Number(row.rows[0]?.['n'] ?? 0);
}

export async function acceptQueryWithFinalizedInput(
  stack: ClaimMaterializationStack,
  key: string,
  bodyText: string,
  extra?: Record<string, unknown>,
) {
  const input = await finalizeArtifactViaApi(stack, bodyText, key);
  const nonce = randomUUID();
  const query = await stack.post(
    '/v1/queries',
    {
      installationId: stack.ids.installationA,
      input: { sha256: input.sha256 },
      ...(extra ?? {}),
    },
    stack.ada(`${key}-${nonce}`),
  );
  return { query, input, nonce };
}

export async function claimAndParse(
  stack: ClaimMaterializationStack,
  dispatchId: string,
  key: string,
) {
  const claim = await claimDispatch(stack, dispatchId, key);
  expect(claim.status, JSON.stringify(claim.body)).toBe(201);
  const resource = parseClaimResource(claim.body);
  expect(claim.body['token']).toBe(resource.token);
  expect(claim.body['tenantDerived']).toBe(true);
  return { claim, resource };
}

export async function seedTriageRunWork(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  tenantId: string,
  input: FinalizedArtifactSeed,
) {
  const route = await ownerQuery(
    `SELECT d.installation_id, d.definition_id, d.version_id, d.deployment_id, d.pool_id
       FROM core.agent_deployments d
      WHERE d.tenant_id = $1::uuid AND d.status = 'active'
      LIMIT 1`,
    [tenantId],
  );
  const row = route.rows[0]!;
  const poolId = String(row['pool_id']);
  const installationId = String(row['installation_id']);
  const definitionId = String(row['definition_id']);
  const versionId = String(row['version_id']);
  const deploymentId = String(row['deployment_id']);
  const runId = randomUUID();
  const workItemId = randomUUID();
  const dispatchId = randomUUID();
  const intakeId = randomUUID();
  const workspaceRow = await ownerQuery(
    `SELECT workspace_id FROM core.workspaces WHERE tenant_id = $1::uuid AND is_default LIMIT 1`,
    [tenantId],
  );
  const workspaceId = String(workspaceRow.rows[0]?.['workspace_id']);
  await ownerQuery(
    `INSERT INTO core.case_intakes (
       tenant_id, intake_id, source, external_event_id, artifact_id, artifact_sha256,
       artifact_byte_length, artifact_media_type, artifact_classification, source_type, lifecycle, version
     ) VALUES (
       $1::uuid, $2::uuid, 'api', $3, $4::uuid, decode($5, 'hex'), $6, $7, $8, 'api.upload', 'accepted', 1
     );`,
    [
      tenantId,
      intakeId,
      `triage-${randomUUID()}`,
      input.artifactId,
      input.sha256,
      input.byteLength,
      input.mediaType,
      input.classification,
    ],
  );
  await ownerQuery(
    `INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
     VALUES ($1::uuid, $2::uuid, 'run', 1, $3::uuid);`,
    [tenantId, runId, workspaceId],
  );
  await ownerQuery(
    `INSERT INTO core.runs (
       tenant_id, run_id, workspace_id, installation_id, definition_id, version_id,
       deployment_id, pool_id, lifecycle, input_artifact_id
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, $7::uuid, $8::uuid,
       'queued', $9::uuid
     );`,
    [
      tenantId,
      runId,
      workspaceId,
      installationId,
      definitionId,
      versionId,
      deploymentId,
      poolId,
      input.artifactId,
    ],
  );
  await ownerQuery(
    `SELECT core.create_work_with_dispatch(
       $1::uuid, $2::uuid, $3::uuid, 'run', $4::uuid, NULL, NULL, $5::uuid, 1,
       $2::uuid, NULL, NULL, NULL, NULL, '{}'::jsonb, NULL
     );`,
    [tenantId, workItemId, dispatchId, runId, poolId],
  );
  return { runId, workItemId, dispatchId, intakeId };
}

export async function obsoleteDispatch(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  dispatchId: string,
) {
  await ownerQuery(
    `UPDATE core.queue_dispatches SET lifecycle = 'obsolete'
      WHERE dispatch_id = $1::uuid AND lifecycle IN ('pending', 'published')`,
    [dispatchId],
  );
}

export { acceptRunQuery, acceptRunQueryRaw, parseClaimResource, finalizeArtifactViaApi };
