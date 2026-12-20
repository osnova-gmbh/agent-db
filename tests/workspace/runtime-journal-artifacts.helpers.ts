import { createHash, randomUUID } from 'node:crypto';
import { get } from 'node:http';
import { expect } from 'vitest';
import type { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

export type Claim = ReturnType<typeof parseClaimResource>;
export interface Active {
  resource: Claim;
  executionId: string;
  query: Awaited<ReturnType<typeof acceptQueryWithFinalizedInput>>['query'];
}
export interface ArtifactRef {
  id: string;
  mime_type: 'application/json';
  size: number;
  metadata: { hash: string };
}
export type Grant = [string, string, number];
export const format = 'cogit.runtime.continuation.v2';

export async function startExecution(
  stack: ClaimMaterializationStack,
  key: string,
): Promise<Active> {
  const { query } = await acceptQueryWithFinalizedInput(
    stack,
    key,
    JSON.stringify({ instruction: key }),
  );
  expect(query.status, JSON.stringify(query.body)).toBe(202);
  const { resource } = await claimAndParse(stack, String(query.body['dispatchId']), key + '-claim');
  const started = await stack.post(
    '/v1/worker/attempts/' + resource.attemptId + '/executions',
    { generation: resource.generation },
    stack.workerAttempt(resource.token, key + '-start'),
  );
  expect(started.status, JSON.stringify(started.body)).toBe(201);
  return { resource, query, executionId: String(started.body['executionId']) };
}

export async function storeOutput(
  stack: Pick<ClaimMaterializationStack, 'workerAttempt' | 'post' | 'putContent'>,
  active: Pick<Active, 'resource' | 'executionId'>,
  content: string,
): Promise<ArtifactRef> {
  const bytes = Buffer.from(content, 'utf8');
  const hash = createHash('sha256').update(bytes).digest('hex');
  const auth = (suffix: string) =>
    stack.workerAttempt(active.resource.token, randomUUID() + suffix);
  const prefix = '/v1/worker/executions/' + active.executionId + '/artifact-uploads';
  const body = {
    generation: active.resource.generation,
    mediaType: 'application/json',
    sha256: hash,
    byteLength: bytes.length,
  };
  const allocated = await stack.post(prefix, body, auth('-allocate'));
  expect(allocated.status, JSON.stringify(allocated.body)).toBe(201);
  const upload = prefix + '/' + String(allocated.body['uploadId']);
  const transferred = await stack.putContent(upload + '/content', bytes, auth('-put'));
  expect(transferred.status, JSON.stringify(transferred.body)).toBe(200);
  const finalized = await stack.post(
    upload + '/finalize',
    { generation: body.generation, sha256: hash, byteLength: bytes.length },
    auth('-finalize'),
  );
  expect(finalized.status, JSON.stringify(finalized.body)).toBe(201);
  return {
    id: String(finalized.body['artifactId']),
    mime_type: 'application/json',
    size: bytes.length,
    metadata: { hash },
  };
}

export function grant(ref: ArtifactRef): Grant {
  return [ref.id, ref.metadata.hash, ref.size];
}

export function payload(
  active: Active,
  index: ArtifactRef,
  artifacts: Grant[],
  changes: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    format: 'agentdb.checkpoint.v2',
    resumeFormat: 'agentdb.checkpoint.v2',
    cursor: { kind: format, value: '1' },
    completedActions: [],
    pendingWaits: [],
    pendingActions: [],
    runtime: {
      format,
      original_work_id: active.query.body['rootWorkItemId'],
      execution_id: active.executionId,
      revision: 1,
      identity: {},
      index,
      artifacts: [...artifacts].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
      ...changes,
    },
  };
}

export async function publishAndReplace(
  stack: ClaimMaterializationStack,
  active: Active,
  value: Record<string, unknown>,
): Promise<Claim> {
  const published = await stack.post(
    '/v1/worker/executions/' + active.executionId + '/checkpoints',
    { generation: active.resource.generation, payload: value },
    stack.workerAttempt(active.resource.token, randomUUID()),
  );
  expect(published.status, JSON.stringify(published.body)).toBe(201);
  await stack.expireFixtureAttempt(active.resource.attemptId);
  return (await claimAndParse(stack, String(active.query.body['dispatchId']), randomUUID()))
    .resource;
}

export async function readBytes(
  stack: ClaimMaterializationStack,
  claim: Claim,
  id: string,
): Promise<{ status: number; bytes: Buffer }> {
  // A fresh socket proves the restarted server; no pooled pre-restart connection.
  return new Promise((resolve, reject) => {
    const request = get(
      stack.apiBaseUrl() + '/v1/worker/attempts/' + claim.attemptId + '/artifacts/' + id + '/bytes',
      { agent: false, headers: stack.workerAttempt(claim.token, randomUUID()) },
      (response) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('error', reject);
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            bytes: Buffer.concat(chunks),
          }),
        );
      },
    );
    request.on('error', reject);
    request.setTimeout(25_000, () => request.destroy(new Error('Fixture artifact read timed out')));
  });
}
