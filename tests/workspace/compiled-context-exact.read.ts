import { randomUUID } from 'node:crypto';
import { beginRequest } from '../../packages/database/src/index.ts';
import {
  ACTOR,
  apiClient,
  type CompiledContextExactEnv,
  env,
} from './compiled-context-exact.helpers.ts';

export async function readSnapshot(
  tenantId: string,
  snapshotId: string,
  stackEnv: CompiledContextExactEnv = env,
) {
  const client = apiClient(stackEnv);
  await client.connect();
  try {
    await client.query('BEGIN');
    await beginRequest(client, {
      scope: 'tenant',
      tenantId,
      principalId: ACTOR,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    });
    const row = await client.query(
      `SELECT snapshot_id::text AS snapshot_id, manifest_id::text AS manifest_id,
              execution_id::text AS execution_id, rendered_artifact_id::text AS rendered_artifact_id,
              encode(rendered_sha256, 'hex') AS rendered_sha256,
              rendered_byte_length::text AS rendered_byte_length, rendered_media_type,
              rendered_classification, template_version, compiler_version,
              encode(configuration_digest, 'hex') AS configuration_digest,
              redaction_policy_version, redaction_result, policy_binding_versions,
              model_id, tokenizer_id, token_count, item_versions
         FROM core.compiled_context_snapshots
        WHERE tenant_id = $1::uuid AND snapshot_id = $2::uuid`,
      [tenantId, snapshotId],
    );
    await client.query('COMMIT');
    return row.rows[0] as Record<string, unknown> | undefined;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    await client.end();
  }
}
