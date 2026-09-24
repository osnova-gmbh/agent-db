import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

describe('attempt-scoped Runtime artifacts', () => {
  let stack: ClaimMaterializationStack;
  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-runtime-artifacts',
      port: 55518,
      adminPort: 18168,
    });
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function execution(key: string): Promise<{
    resource: ReturnType<typeof parseClaimResource>;
    input: Awaited<ReturnType<typeof acceptQueryWithFinalizedInput>>['input'];
    query: Awaited<ReturnType<typeof acceptQueryWithFinalizedInput>>['query'];
    executionId: string;
  }> {
    const { query, input } = await acceptQueryWithFinalizedInput(
      stack,
      key,
      JSON.stringify({ instruction: key }),
    );
    expect(query.status).toBe(202);
    const { resource } = await claimAndParse(
      stack,
      String(query.body['dispatchId']),
      `${key}-claim`,
    );
    const started = await stack.post(
      `/v1/worker/attempts/${resource.attemptId}/executions`,
      { generation: resource.generation },
      stack.workerAttempt(resource.token, `${key}-start`),
    );
    expect(started.status).toBe(201);
    return { resource, input, query, executionId: String(started.body['executionId']) };
  }

  it('fetches only claimed input, stores evidence once, settles, and reads bytes after restart', async () => {
    const { resource, executionId, query, input } = await execution('runtime-durable');
    const auth = (key: string) => stack.workerAttempt(resource.token, key);
    const prefix = `/v1/worker/attempts/${resource.attemptId}/artifacts`;
    const fetched = await stack.get(`${prefix}/${input.artifactId}/content`, auth('fetch'));
    expect(fetched.status).toBe(200);
    expect(fetched.body['content']).toBe(JSON.stringify({ instruction: 'runtime-durable' }));
    expect(fetched.body).not.toHaveProperty('handle');
    const unrelated = await acceptQueryWithFinalizedInput(stack, 'unrelated', 'unrelated text');
    expect(
      (await stack.get(`${prefix}/${unrelated.input.artifactId}/content`, auth('forbidden')))
        .status,
    ).toBe(404);
    const path = `/v1/worker/executions/${executionId}/artifacts`;
    const body = {
      generation: resource.generation,
      mediaType: 'application/json',
      content: '{"answer":42}',
    };
    const artifact = await stack.post(path, body, auth('store-result'));
    expect(artifact.status, JSON.stringify(artifact.body)).toBe(201);
    expect(artifact.body).toMatchObject({ classification: 'restricted', byteLength: 13 });
    const replay = await stack.post(path, body, auth('store-result'));
    expect(replay).toEqual(artifact);
    const changed = await stack.post(
      path,
      { ...body, content: '{"answer":43}' },
      auth('store-result'),
    );
    expect(changed.status).toBe(409);
    const evidence = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.events WHERE type_key = 'execution.evidence' AND payload->>'executionId' = $1`,
      [executionId],
    );
    expect(evidence.rows[0]['n']).toBe(1);
    const finish = await stack.post(
      `/v1/worker/executions/${executionId}/finish`,
      { generation: resource.generation, lifecycle: 'succeeded' },
      auth('finish'),
    );
    expect(finish.status).toBe(200);
    expect(finish.body['attemptId']).toBe(resource.attemptId);
    expect((await stack.post(path, body, auth('after-finish'))).status).toBe(409);
    const complete = await stack.post(
      `/v1/worker/attempts/${resource.attemptId}/complete`,
      { generation: resource.generation, resultSha256: artifact.body['sha256'] },
      auth('complete'),
    );
    expect(complete.status, JSON.stringify(complete.body)).toBe(200);
    await stack.restartApi();
    const result = await stack
      .get(`/v1/runs/${query.body['runId']}/result`, stack.ada('read-result'))
      .catch(() =>
        stack.get(`/v1/runs/${query.body['runId']}/result`, stack.ada('read-result-reconnect')),
      );
    expect(result.status).toBe(200);
    const bytes = await stack.get(
      `/v1/artifacts/${artifact.body['artifactId']}/content`,
      stack.ada('read-bytes'),
    );
    expect(bytes.body['content']).toBe(body.content);
    expect([401, 409]).toContain((await stack.post(path, body, auth('after-complete'))).status);
  }, 60_000);

  it('rejects an expired delivery after object storage and replays evidence on its successor', async () => {
    const { resource, executionId, query } = await execution('runtime-transfer-race');
    const path = `/v1/worker/executions/${executionId}/artifacts`;
    const body = { generation: resource.generation, mediaType: 'text/plain', content: 'race' };
    const originalWrite = stack.store.write;
    let current = resource;
    let rotationError: unknown;
    stack.store.write = async (handle: string, bytes: Uint8Array): Promise<void> => {
      await originalWrite(handle, bytes);
      try {
        await stack.expireFixtureAttempt(resource.attemptId);
        const replay = await claimAndParse(
          stack,
          String(query.body['dispatchId']),
          'runtime-transfer-race-redelivery',
        );
        current = replay.resource;
      } catch (error) {
        rotationError = error;
        throw error;
      }
    };
    try {
      const stale = await stack.post(path, body, stack.workerAttempt(resource.token, 'race-write'));
      if (rotationError) throw rotationError;
      expect([401, 409], JSON.stringify(stale.body)).toContain(stale.status);
    } finally {
      stack.store.write = originalWrite;
    }
    const before = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.events WHERE type_key = 'execution.evidence' AND payload->>'executionId' = $1`,
      [executionId],
    );
    expect(before.rows[0]['n']).toBe(0);
    const started = await stack.post(
      `/v1/worker/attempts/${current.attemptId}/executions`,
      { generation: current.generation },
      stack.workerAttempt(current.token, 'race-successor-start'),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const successorExecutionId = String(started.body['executionId']);
    const successorPath = `/v1/worker/executions/${successorExecutionId}/artifacts`;
    const successorBody = { ...body, generation: current.generation };
    const responses = await Promise.all(
      [1, 2].map(() =>
        stack.post(
          successorPath,
          successorBody,
          stack.workerAttempt(current.token, 'race-successor-write'),
        ),
      ),
    );
    expect(responses[0].status).toBe(201);
    expect(responses[1]).toEqual(responses[0]);
    const after = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.events WHERE type_key = 'execution.evidence' AND payload->>'executionId' = $1`,
      [successorExecutionId],
    );
    expect(after.rows[0]['n']).toBe(1);
  }, 60_000);

  it('rejects other attempts, replaced tokens, oversized text, and forged identities', async () => {
    const first = await execution('runtime-fencing');
    const second = await execution('runtime-fencing-other');
    const path = `/v1/worker/executions/${first.executionId}/artifacts`;
    const body = {
      generation: first.resource.generation,
      mediaType: 'text/plain',
      content: 'proof',
    };
    const foreign = await stack.post(
      path,
      body,
      stack.workerAttempt(second.resource.token, 'foreign'),
    );
    expect([401, 409]).toContain(foreign.status);
    expect(
      (
        await stack.post(
          path,
          { ...body, content: 'é'.repeat(32769) },
          stack.workerAttempt(first.resource.token, 'large'),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await stack.post(
          path,
          { ...body, tenantId: randomUUID() },
          stack.workerAttempt(first.resource.token, 'forged'),
        )
      ).status,
    ).toBe(400);
    await stack.expireFixtureAttempt(first.resource.attemptId);
    const { resource: current } = await claimAndParse(
      stack,
      String(first.query.body['dispatchId']),
      'runtime-fencing-redelivery',
    );
    expect(current.token).not.toBe(first.resource.token);
    expect([401, 409]).toContain(
      (await stack.post(path, body, stack.workerAttempt(first.resource.token, 'stale'))).status,
    );
    expect([401, 409]).toContain(
      (await stack.post(path, body, stack.workerAttempt(current.token, 'wrong-execution'))).status,
    );
  }, 60_000);
});
