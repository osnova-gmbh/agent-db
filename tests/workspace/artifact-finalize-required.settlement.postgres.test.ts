import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  claimWorkerRun,
  countTable,
  digestHex,
  EVIDENCE_SHA,
  RESULT_SHA,
  seedFinalizedArtifact,
} from './artifact-finalize-required.helpers.ts';
import {
  startActionArtifactStack,
  sha256Hex,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('artifact finalize settlement and upload fencing', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-artifact-finalize-settle',
      port: 55485,
      adminPort: 18125,
    });
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: EVIDENCE_SHA,
      byteLength: 32,
      mediaType: 'application/octet-stream',
    });
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: RESULT_SHA,
      byteLength: 32,
      mediaType: 'application/json',
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('returns the same artifact on duplicate complete settlement', async () => {
    const resultSha = digestHex('duplicate-result');
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: resultSha,
      mediaType: 'application/json',
    });
    const ctx = await claimWorkerRun(stack, 'dup');
    const exec = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/executions`,
      { generation: ctx.generation },
      stack.workerAttempt(ctx.token, 'ws5-ex-dup'),
    );
    await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/finish`,
      { generation: ctx.generation, lifecycle: 'succeeded' },
      stack.workerAttempt(ctx.token, 'ws5-fn-dup'),
    );
    const first = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/complete`,
      { generation: ctx.generation, resultSha256: resultSha },
      stack.workerAttempt(ctx.token, 'ws5-cp-dup'),
    );
    const replay = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/complete`,
      { generation: ctx.generation, resultSha256: resultSha },
      stack.workerAttempt(ctx.token, 'ws5-cp-dup'),
    );
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(replay.body['resultArtifactId']).toBe(first.body['resultArtifactId']);
  }, 120_000);

  it('keeps stale attempt evidence and complete fenced with no link side effects', async () => {
    const ctx = await claimWorkerRun(stack, 'stale');
    const beforeLinks = await countTable(stack.ownerQuery, 'artifact_links');
    const beforeRuns = await stack.ownerQuery(
      `SELECT result_artifact_id FROM core.runs WHERE run_id = $1::uuid`,
      [ctx.runId],
    );
    const exec = await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/executions`,
      { generation: ctx.generation },
      stack.workerAttempt(ctx.token, 'ws5-ex-stale'),
    );
    const checkpoint = await stack.post(
      `/v1/worker/executions/${String(exec.body['executionId'])}/checkpoints`,
      {
        generation: ctx.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          cursor: { kind: 'deterministic', value: 'ws5-before-park' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          resumeFormat: 'agentdb.checkpoint.v2',
        },
      },
      stack.workerAttempt(ctx.token, 'ws5-checkpoint-stale'),
    );
    expect(checkpoint.status).toBe(201);
    await stack.post(
      `/v1/worker/attempts/${ctx.attemptId}/park`,
      { generation: ctx.generation },
      stack.workerAttempt(ctx.token, 'ws5-park-stale'),
    );
    const replacement = await stack.post(
      '/v1/worker/claims',
      {
        dispatchId: (
          await stack.ownerQuery(
            `SELECT dispatch_id FROM core.work_attempts WHERE attempt_id = $1::uuid`,
            [ctx.attemptId],
          )
        ).rows[0]?.['dispatch_id'],
      },
      stack.worker('worker-1', 'ws5-cl-replace'),
    );
    expect(replacement.status).toBe(201);
    expect(
      (
        await stack.post(
          `/v1/worker/executions/${String(exec.body['executionId'])}/evidence`,
          { generation: ctx.generation, sha256: EVIDENCE_SHA },
          stack.workerAttempt(ctx.token, 'ws5-ev-stale'),
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await stack.post(
          `/v1/worker/attempts/${ctx.attemptId}/complete`,
          { generation: ctx.generation, resultSha256: RESULT_SHA },
          stack.workerAttempt(ctx.token, 'ws5-cp-stale'),
        )
      ).status,
    ).toBe(409);
    expect(await countTable(stack.ownerQuery, 'artifact_links')).toBe(beforeLinks);
    expect(
      (
        await stack.ownerQuery(`SELECT result_artifact_id FROM core.runs WHERE run_id = $1::uuid`, [
          ctx.runId,
        ])
      ).rows[0]?.['result_artifact_id'],
    ).toBe(beforeRuns.rows[0]?.['result_artifact_id']);
  }, 120_000);

  it('rejects finalize byte_length and sha256 commitment mismatches', async () => {
    const body = 'commitment-check';
    const goodSha = sha256Hex(body);
    const alloc = await stack.post(
      '/v1/artifact-uploads',
      {
        mediaType: 'text/plain',
        classification: 'internal',
        sha256: goodSha,
        byteLength: Buffer.byteLength(body),
      },
      stack.ada('ws5-alloc-commit'),
    );
    expect(alloc.status).toBe(201);
    await stack.putContent(
      `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/content`,
      body,
      stack.ada('ws5-up-commit'),
    );
    expect(
      (
        await stack.post(
          `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/finalize`,
          { sha256: digestHex('other'), byteLength: Buffer.byteLength(body) },
          stack.ada('ws5-fin-bad-sha'),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await stack.post(
          `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/finalize`,
          { sha256: goodSha, byteLength: Buffer.byteLength(body) + 1 },
          stack.ada('ws5-fin-bad-len'),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await stack.post(
          `/v1/artifact-uploads/${String(alloc.body['uploadId'])}/finalize`,
          { sha256: goodSha, byteLength: Buffer.byteLength(body) },
          stack.ada('ws5-fin-ok'),
        )
      ).status,
    ).toBe(200);
  }, 60_000);
});
