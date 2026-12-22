import { createHash } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

type Body = Record<string, unknown>;

/**
 * Managed intake rows (kind 'intake', core.cmd_admit_processing_intake) store only the bare
 * source commitment: no registry version, no delivery, no context and no release pins, and
 * core.cmd_claim_work copies those parts into the claim as they are. A ClaimResource
 * requires all of them, so the claim of an intake row is completed here from the claimed
 * row, on the first answer and on every replay alike:
 *
 * - input: the stored commitment with registry version 1 and an attempt-authorized fetch
 *   of the source artifact. The source is bound to the row's run and work item while it is
 *   unbound, as query admission binds an uploaded input, so core.cmd_get_claim_artifact
 *   serves it to the claiming attempt.
 * - context: the empty context query admission compiles, inline, in a snapshot artifact of
 *   the row whose ids derive from the work item, so every claim of the row carries the same.
 * - release: core.claim_release_compatibility().
 * - processing: the processing identity and attempt budget of the row.
 * - parents: the case intake receipt the row was admitted with, if any.
 *
 * Parts the row already carries are left as they are.
 */
const SNAPSHOT_TEXT = '{"contextVersion":1,"items":[]}';
const REGISTRY_VERSION = 1;
const FETCH = {
  operationId: 'getClaimArtifactContent',
  authorization: 'attempt',
  pathTemplate: '/v1/worker/attempts/{attemptId}/artifacts/{artifactId}/content',
} as const;

type IntakeRow = {
  item_id: string;
  run_id: string;
  attempt_count: number;
  max_attempts: number;
  payload: Body;
  configuration_digest: string;
  release: Body;
};

const INTAKE_ROW_SQL = `SELECT q.item_id, q.run_id, q.attempt_count, q.max_attempts, q.payload,
    encode(sha256(convert_to(i.config_fingerprint::text, 'UTF8')), 'hex') AS configuration_digest,
    core.claim_release_compatibility() AS release
  FROM core.queue q
  JOIN core.agent_installations i ON i.tenant_id = q.tenant_id AND i.installation_id = q.installation_id
  WHERE q.tenant_id = core.current_tenant_id() AND q.item_id = $1::uuid AND q.kind = 'intake'`;

const BIND_SOURCE_SQL = `UPDATE core.artifacts SET run_id = $2::uuid, work_item_id = $3::uuid
  WHERE tenant_id = core.current_tenant_id() AND artifact_id = $1::uuid
    AND run_id IS NULL AND work_item_id IS NULL`;

const SNAPSHOT_SQL = `INSERT INTO core.artifacts (tenant_id, artifact_id, run_id, work_item_id,
    content_sha256, byte_size, media_type, storage_backend, storage_handle, classification,
    status, metadata, created_by_principal_id, finalized_at)
  VALUES (core.current_tenant_id(), $1::uuid, $2::uuid, $3::uuid, sha256(convert_to($4, 'UTF8')),
    octet_length(convert_to($4, 'UTF8')), 'application/json', 'inline', 'inline:' || $1,
    'internal', 'finalized', $5::jsonb, $6::uuid, clock_timestamp())
  ON CONFLICT (tenant_id, artifact_id) DO NOTHING`;

/** A name-based UUID (RFC 9562 version 8) for one part of one work item's claim. */
function derivedId(part: string, itemId: string): string {
  const bytes = createHash('sha256').update(`agentdb.intake-claim.${part}:${itemId}`).digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x80;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return [0, 8, 12, 16, 20].map((at, i, all) => hex.slice(at, all[i + 1])).join('-');
}

const isRecord = (value: unknown): value is Body =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function sourceInput(stored: Body): Body {
  const input: Body = { classificationRegistryVersion: REGISTRY_VERSION, ...stored };
  if (input['delivery'] !== undefined) return input;
  const { artifactId, sha256, byteLength, mediaType, classification } = input;
  const fetch = { artifactId, sha256, byteLength, mediaType, classification };
  const registry = { classificationRegistryVersion: input['classificationRegistryVersion'] };
  return { ...input, delivery: { fetch: { ...fetch, ...registry, ...FETCH } } };
}

async function emptyContext(client: SqlClient, row: IntakeRow): Promise<Body> {
  const manifestId = derivedId('manifest', row.item_id);
  const snapshotId = derivedId('snapshot', row.item_id);
  const artifactId = derivedId('snapshot-artifact', row.item_id);
  const metadata = {
    purpose: 'context_snapshot',
    inlineUtf8: SNAPSHOT_TEXT,
    manifestId,
    snapshotId,
  };
  const admittedBy = row.payload['admittedBy'];
  await queryOne(client, SNAPSHOT_SQL, [
    artifactId,
    row.run_id,
    row.item_id,
    SNAPSHOT_TEXT,
    JSON.stringify(metadata),
    typeof admittedBy === 'string' ? admittedBy : null,
  ]);
  const snapshot = Buffer.from(SNAPSHOT_TEXT, 'utf8');
  return {
    manifest: {
      manifestId,
      maxClassification: 'internal',
      classificationRegistryVersion: REGISTRY_VERSION,
      itemCount: 0,
      byteLength: 0,
      items: [],
    },
    snapshot: {
      artifactId,
      sha256: createHash('sha256').update(snapshot).digest('hex'),
      byteLength: snapshot.byteLength,
      mediaType: 'application/json',
      classification: 'internal',
      classificationRegistryVersion: REGISTRY_VERSION,
      snapshotId,
      manifestId,
      provenance: {
        compilerVersion: 1,
        configurationDigest: row.configuration_digest,
        redactionPolicyVersion: 1,
      },
      delivery: { inlineUtf8: SNAPSHOT_TEXT },
      itemVersions: [],
    },
  };
}

/** Completes the claim of a managed intake row; any other claim is returned unchanged. */
export async function completeIntakeClaim(client: SqlClient, claim: Body): Promise<Body> {
  if (claim['kind'] !== 'intake' || typeof claim['workItemId'] !== 'string') return claim;
  const row = await queryOne<IntakeRow>(client, INTAKE_ROW_SQL, [claim['workItemId']]);
  if (!row) return claim;
  const { payload } = row;
  const completed: Body = { ...claim };
  const stored = isRecord(claim['input']) ? claim['input'] : payload['input'];
  if (isRecord(stored)) {
    completed['input'] = sourceInput(stored);
    if (stored['delivery'] === undefined && typeof stored['artifactId'] === 'string') {
      await queryOne(client, BIND_SOURCE_SQL, [stored['artifactId'], row.run_id, row.item_id]);
    }
  }
  if (!isRecord(claim['context'])) completed['context'] = await emptyContext(client, row);
  if (!isRecord(claim['release'])) completed['release'] = row.release;
  if (!isRecord(claim['processing'])) {
    completed['processing'] = {
      processingId: row.item_id,
      namespace: payload['namespace'],
      contentSha256: payload['contentSha256'],
      configurationSha256: payload['configurationSha256'],
      sourceArtifactId: payload['sourceArtifactId'],
      attempts: row.attempt_count,
      maxAttempts: row.max_attempts,
    };
  }
  const parents = claim['parents'];
  if (
    isRecord(parents) &&
    parents['parentShape'] === 'run' &&
    parents['intakeId'] === undefined &&
    typeof payload['intakeId'] === 'string'
  ) {
    completed['parents'] = { ...parents, intakeId: payload['intakeId'] };
  }
  return completed;
}
