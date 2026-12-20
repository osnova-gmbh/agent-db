import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect } from 'vitest';
import type { ActionArtifactStack } from './action-artifact-stack.helpers.ts';
import { EVIDENCE_SHA, RESULT_SHA } from './publication-stack.helpers.ts';

export { EVIDENCE_SHA, RESULT_SHA };

export type FinalizedArtifactSeed = {
  artifactId: string;
  uploadId: string;
  sha256: string;
  byteLength: number;
  mediaType: string;
  classification: string;
  handle: string;
};

export async function countTable(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  table: string,
): Promise<number> {
  const row = await ownerQuery(`SELECT count(*)::int AS n FROM core.${table};`);
  return Number(row.rows[0]?.['n'] ?? 0);
}

export async function seedFinalizedArtifact(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  tenantId: string,
  options: {
    artifactId?: string;
    uploadId?: string;
    sha256: string;
    byteLength?: number;
    mediaType?: string;
    classification?: string;
    handle?: string;
    classificationRegistryVersion?: number;
  },
): Promise<FinalizedArtifactSeed> {
  const artifactId = options.artifactId ?? randomUUID();
  const uploadId = options.uploadId ?? randomUUID();
  const byteLength = options.byteLength ?? 32;
  const mediaType = options.mediaType ?? 'application/octet-stream';
  const classification = options.classification ?? 'internal';
  const registryVersion = options.classificationRegistryVersion ?? 1;
  const handle = options.handle ?? `t/${tenantId}/u/${uploadId}/g/1`;
  await ownerQuery(
    `INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification,
       storage_uri, classification_registry_version
     ) VALUES ($1::uuid, $2::uuid, decode($3, 'hex'), $4, $5, $6, $7, $8)
     ON CONFLICT (artifact_id) DO NOTHING;`,
    [
      tenantId,
      artifactId,
      options.sha256,
      byteLength,
      mediaType,
      classification,
      handle,
      registryVersion,
    ],
  );
  await ownerQuery(
    `INSERT INTO core.artifact_uploads (
       tenant_id, upload_id, artifact_id, handle, sha256, byte_length, media_type,
       classification, classification_registry_version, generation, lifecycle,
       expires_at, finalized_at
     ) VALUES (
       $1::uuid, $2::uuid, $3::uuid, $4, decode($5, 'hex'), $6, $7, $8, $9, 1,
       'finalized', clock_timestamp() + interval '15 minutes', clock_timestamp()
     )
     ON CONFLICT (tenant_id, upload_id) DO NOTHING;`,
    [
      tenantId,
      uploadId,
      artifactId,
      handle,
      options.sha256,
      byteLength,
      mediaType,
      classification,
      registryVersion,
    ],
  );
  return {
    artifactId,
    uploadId,
    sha256: options.sha256,
    byteLength,
    mediaType,
    classification,
    handle,
  };
}

export async function seedHashOnlyArtifact(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  tenantId: string,
  sha256: string,
  artifactId = randomUUID(),
): Promise<string> {
  await ownerQuery(
    `INSERT INTO core.artifacts (
       tenant_id, artifact_id, sha256, byte_length, media_type, classification
     ) VALUES ($1::uuid, $2::uuid, decode($3, 'hex'), 32, 'application/octet-stream', 'internal');`,
    [tenantId, artifactId, sha256],
  );
  return artifactId;
}

export async function seedAllocatedUpload(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  tenantId: string,
  options: {
    uploadId?: string;
    sha256: string;
    byteLength?: number;
    mediaType?: string;
    classification?: string;
  },
): Promise<{ uploadId: string; handle: string }> {
  const uploadId = options.uploadId ?? randomUUID();
  const handle = `t/${tenantId}/u/${uploadId}/g/1`;
  await ownerQuery(
    `INSERT INTO core.artifact_uploads (
       tenant_id, upload_id, handle, sha256, byte_length, media_type, classification,
       classification_registry_version, generation, lifecycle, expires_at
     ) VALUES (
       $1::uuid, $2::uuid, $3, decode($4, 'hex'), $5, $6, $7, 1, 1, 'allocated',
       clock_timestamp() + interval '15 minutes'
     );`,
    [
      tenantId,
      uploadId,
      handle,
      options.sha256,
      options.byteLength ?? 32,
      options.mediaType ?? 'application/octet-stream',
      options.classification ?? 'internal',
    ],
  );
  return { uploadId, handle };
}

export async function seedWorkerSettlementArtifacts(
  ownerQuery: (text: string, values?: unknown[]) => Promise<pg.QueryResult>,
  tenantId: string,
): Promise<{ evidence: FinalizedArtifactSeed; result: FinalizedArtifactSeed }> {
  // The timestamp catalog stores finalized uploads directly in core.artifacts.
  const seed = async (sha256: string, mediaType: string): Promise<FinalizedArtifactSeed> => {
    const artifactId = randomUUID();
    const handle = `t/${tenantId}/u/${artifactId}/g/1`;
    await ownerQuery(
      `INSERT INTO core.artifacts (
         tenant_id,artifact_id,content_sha256,byte_size,media_type,
         classification,storage_backend,storage_handle,status,finalized_at
       ) VALUES ($1,$2,decode($3,'hex'),32,$4,'internal','filesystem',$5,
                 'finalized',clock_timestamp())`,
      [tenantId, artifactId, sha256, mediaType, handle],
    );
    return {
      artifactId,
      uploadId: artifactId,
      sha256,
      byteLength: 32,
      mediaType,
      classification: 'internal',
      handle,
    };
  };
  return {
    evidence: await seed(EVIDENCE_SHA, 'application/octet-stream'),
    result: await seed(RESULT_SHA, 'application/json'),
  };
}

export async function finalizeArtifactViaApi(
  stack: {
    post: (
      path: string,
      body: unknown,
      headers: Record<string, string>,
    ) => Promise<{ status: number; body: Record<string, unknown> }>;
    putContent: (
      path: string,
      body: string | Buffer,
      headers: Record<string, string>,
    ) => Promise<{ status: number; body: Record<string, unknown> }>;
    ada: (key: string) => Record<string, string>;
  },
  body: string,
  keyPrefix: string,
  options?: { mediaType?: string; classification?: string; sha256?: string },
): Promise<FinalizedArtifactSeed> {
  const digest = options?.sha256 ?? createHash('sha256').update(body, 'utf8').digest('hex');
  const alloc = await stack.post(
    '/v1/artifact-uploads',
    {
      mediaType: options?.mediaType ?? 'text/plain',
      classification: options?.classification ?? 'internal',
      sha256: digest,
      byteLength: Buffer.byteLength(body),
    },
    stack.ada(`${keyPrefix}-alloc`),
  );
  expect(alloc.status).toBe(201);
  await stack.putContent(
    `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/content`,
    body,
    stack.ada(`${keyPrefix}-up`),
  );
  const fin = await stack.post(
    `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/finalize`,
    { sha256: digest, byteLength: Buffer.byteLength(body) },
    stack.ada(`${keyPrefix}-fin`),
  );
  expect(fin.status).toBe(200);
  return {
    artifactId: String(fin.body['artifactId']),
    uploadId: String(alloc.body['uploadId']),
    sha256: digest,
    byteLength: Buffer.byteLength(body),
    mediaType: String(fin.body['mediaType'] ?? options?.mediaType ?? 'text/plain'),
    classification: String(fin.body['classification'] ?? options?.classification ?? 'internal'),
    handle: String(fin.body['handle']),
  };
}

export function digestHex(label: string): string {
  return createHash('sha256').update(label, 'utf8').digest('hex');
}

export async function prepareQueryInput(
  stack: ActionArtifactStack,
  input: { text?: string; sha256?: string } | undefined,
  keyPrefix: string,
): Promise<{ text?: string; sha256: string }> {
  if (!input?.text && !input?.sha256) {
    throw new Error('query input required');
  }
  if (input.text) {
    const finalized = await finalizeArtifactViaApi(stack, input.text, keyPrefix);
    if (input.sha256 && input.sha256 !== finalized.sha256) {
      throw new Error('test input digest mismatch');
    }
    return input.sha256
      ? { text: input.text, sha256: input.sha256 }
      : { text: input.text, sha256: finalized.sha256 };
  }
  return { sha256: input.sha256! };
}

export async function claimWorkerRun(stack: ActionArtifactStack, key: string) {
  const nonce = randomUUID();
  const input = await prepareQueryInput(stack, { text: `${key}:${nonce}` }, `ws5-q-${key}`);
  const query = await stack.post(
    '/v1/queries',
    { installationId: stack.ids.installationA, input },
    stack.ada(`ws5-q-${key}-${nonce}`),
  );
  expect(query.status).toBe(202);
  const dispatch = await stack.ownerQuery(
    `SELECT d.dispatch_id FROM core.queue_dispatches d
       JOIN core.work_items w ON w.work_item_id = d.work_item_id
      WHERE w.run_id = $1::uuid`,
    [query.body['runId']],
  );
  const claim = await stack.post(
    '/v1/worker/claims',
    {},
    stack.worker('worker-1', `ws5-cl-${key}-${nonce}`),
  );
  expect(claim.status).toBe(201);
  expect(claim.body['dispatchId']).toBe(dispatch.rows[0]?.['dispatch_id']);
  return {
    runId: String(query.body['runId']),
    attemptId: String(claim.body['attemptId']),
    generation: Number(claim.body['generation']),
    token: String(claim.body['token']),
    nonce,
  };
}
