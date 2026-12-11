import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { ownerCallCreateWork } from './work-lineage-settlement-kind.helpers.ts';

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

  type Active = Awaited<ReturnType<typeof execution>>;

  async function output(active: Active, key: string) {
    const stored = await stack.post(
      `/v1/worker/executions/${active.executionId}/artifacts`,
      {
        generation: active.resource.generation,
        mediaType: 'application/json',
        content: JSON.stringify({ key }),
      },
      stack.workerAttempt(active.resource.token, `recovery-output-${key}`),
    );
    expect(stored.status, JSON.stringify(stored.body)).toBe(201);
    return stored.body;
  }

  function ref(artifact: Record<string, unknown>) {
    return {
      id: artifact['artifactId'],
      mime_type: artifact['mediaType'],
      size: artifact['byteLength'],
      metadata: { hash: artifact['sha256'] },
    };
  }

  async function recoveryCheckpoint(active: Active, runtime: Record<string, unknown>) {
    const published = await stack.post(
      `/v1/worker/executions/${active.executionId}/checkpoints`,
      {
        generation: active.resource.generation,
        payload: {
          format: 'agentdb.checkpoint.v2',
          resumeFormat: 'agentdb.checkpoint.v2',
          cursor: { kind: 'cogit.runtime.continuation.v1', value: '1' },
          completedActions: [],
          pendingWaits: [],
          pendingActions: [],
          runtime: {
            format: 'cogit.runtime.continuation.v1',
            execution_id: active.executionId,
            original_work_id: active.query.body['rootWorkItemId'],
            ...runtime,
          },
        },
      },
      stack.workerAttempt(active.resource.token, `recovery-checkpoint-${randomUUID()}`),
    );
    expect(published.status, JSON.stringify(published.body)).toBe(201);
    return published.body;
  }

  async function recoveryRead(
    claim: ReturnType<typeof parseClaimResource>,
    artifactId: unknown,
    key: string,
  ) {
    return stack.get(
      `/v1/worker/attempts/${claim.attemptId}/artifacts/${String(artifactId)}/content`,
      stack.workerAttempt(claim.token, `recovery-read-${key}`),
    );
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
    const originalWrite = stack.store.writeStream.bind(stack.store);
    let current = resource;
    let rotationError: unknown;
    stack.store.writeStream = async (handle, body, expected) => {
      const written = await originalWrite(handle, body, expected);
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
      return written;
    };
    try {
      const stale = await stack.post(path, body, stack.workerAttempt(resource.token, 'race-write'));
      if (rotationError) throw rotationError;
      expect([401, 409], JSON.stringify(stale.body)).toContain(stale.status);
    } finally {
      stack.store.writeStream = originalWrite;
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

  it('reads only exact finalized outputs in the pinned Runtime checkpoint', async () => {
    const active = await execution('recovery-exact');
    const supported = await Promise.all(
      ['model', 'pipeline', 'loop-initial', 'loop-snapshot', 'tool-request', 'tool-result'].map(
        (key) => output(active, key),
      ),
    );
    const unpinned = await output(active, 'unpinned');
    const wrongHash = await output(active, 'wrong-hash');
    const wrongSize = await output(active, 'wrong-size');
    const wrongMedia = await output(active, 'wrong-media');
    const unrelated = await execution('recovery-other-run');
    const foreignRun = await output(unrelated, 'foreign-run');
    const foreignBytes = Buffer.from('{"foreign":"tenant"}', 'utf8');
    const foreignCommitment = {
      sha256: createHash('sha256').update(foreignBytes).digest('hex'),
      byteLength: foreignBytes.length,
      mediaType: 'application/json',
    };
    const foreignAllocation = await stack.post(
      '/v1/artifact-uploads',
      { ...foreignCommitment, classification: 'restricted' },
      stack.bev('recovery-foreign-allocate'),
    );
    expect(foreignAllocation.status).toBe(201);
    const foreignUpload = `/v1/artifact-uploads/${String(foreignAllocation.body['uploadId'])}`;
    expect(
      (
        await stack.putContent(
          foreignUpload + '/content',
          foreignBytes,
          stack.bev('recovery-foreign-put'),
        )
      ).status,
    ).toBe(200);
    const foreignTenant = await stack.post(
      foreignUpload + '/finalize',
      { sha256: foreignCommitment.sha256, byteLength: foreignCommitment.byteLength },
      stack.bev('recovery-foreign-finalize'),
    );
    expect(foreignTenant.status).toBe(200);
    const checkpoint = await recoveryCheckpoint(active, {
      model_slots: { model: { phase: 'completed', response: ref(supported[0]!) } },
      pipelines: {
        pipeline: {
          steps: {
            completed: { phase: 'completed', result: ref(supported[1]!) },
            wrong_hash: {
              phase: 'completed',
              result: { ...ref(wrongHash), metadata: { hash: 'a'.repeat(64) } },
            },
            wrong_size: {
              phase: 'completed',
              result: { ...ref(wrongSize), size: Number(wrongSize['byteLength']) + 1 },
            },
            wrong_media: {
              phase: 'completed',
              result: { ...ref(wrongMedia), mime_type: 'text/plain' },
            },
            foreign_run: { phase: 'completed', result: ref(foreignRun) },
            foreign_tenant: { phase: 'completed', result: ref(foreignTenant.body) },
          },
        },
      },
      loops: {
        loop: { initial: ref(supported[2]!), snapshot: ref(supported[3]!) },
      },
      loop_tools: {
        tool: {
          phase: 'completed',
          request: ref(supported[4]!),
          result: ref(supported[5]!),
        },
      },
      arbitrary: { result: ref(unpinned) },
    });
    expect(checkpoint['checkpointId']).toBeTruthy();
    const links = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.artifact_links
        WHERE object_id=$1::uuid AND rel='execution_output'`,
      [active.executionId],
    );
    expect(links.rows[0]?.['n']).toBe(10);
    await stack.expireFixtureAttempt(active.resource.attemptId);
    const { resource: replacement } = await claimAndParse(
      stack,
      String(active.query.body['dispatchId']),
      'recovery-exact-replacement',
    );
    for (const [index, artifact] of supported.entries()) {
      const read = await recoveryRead(replacement, artifact['artifactId'], `supported-${index}`);
      expect(read.status, JSON.stringify(read.body)).toBe(200);
      expect(read.body['content']).toBe(
        JSON.stringify({
          key: [
            'model',
            'pipeline',
            'loop-initial',
            'loop-snapshot',
            'tool-request',
            'tool-result',
          ][index],
        }),
      );
    }
    for (const artifact of [
      unpinned,
      wrongHash,
      wrongSize,
      wrongMedia,
      foreignRun,
      foreignTenant.body,
    ]) {
      const read = await recoveryRead(
        replacement,
        artifact['artifactId'],
        String(artifact['artifactId']),
      );
      expect(read.status, JSON.stringify(read.body)).toBe(404);
    }
    const stale = await recoveryRead(active.resource, supported[0]!['artifactId'], 'stale');
    expect([401, 409]).toContain(stale.status);
    const wrongToken = await stack.get(
      `/v1/worker/attempts/${replacement.attemptId}/artifacts/${String(supported[0]!['artifactId'])}/content`,
      stack.workerAttempt(active.resource.token, 'recovery-wrong-token'),
    );
    expect([401, 409]).toContain(wrongToken.status);
  }, 120_000);

  it('keeps ancestor output readable across two successor works and excludes another root', async () => {
    const first = await execution('recovery-ancestor');
    const ancestorOutput = await output(first, 'ancestor-output');
    const firstCheckpoint = await recoveryCheckpoint(first, {
      pipelines: { p: { steps: { a: { phase: 'completed', result: ref(ancestorOutput) } } } },
    });
    const runId = String(first.query.body['runId']);
    const rootId = String(first.query.body['rootWorkItemId']);
    const pool = await stack.ownerQuery('SELECT pool_id FROM core.runs WHERE run_id=$1::uuid', [
      runId,
    ]);
    const poolId = String(pool.rows[0]?.['pool_id']);

    const otherRootId = randomUUID();
    const otherDispatchId = randomUUID();
    await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA!, {
      workItemId: otherRootId,
      dispatchId: otherDispatchId,
      parentShape: 'run',
      runId,
      poolId,
    });
    const { resource: otherRootClaim } = await claimAndParse(
      stack,
      otherDispatchId,
      'recovery-other-root',
    );
    const otherRootExecution = await stack.post(
      `/v1/worker/attempts/${otherRootClaim.attemptId}/executions`,
      { generation: otherRootClaim.generation },
      stack.workerAttempt(otherRootClaim.token, 'recovery-other-root-start'),
    );
    expect(otherRootExecution.status).toBe(201);
    const otherRootOutput = await output(
      {
        ...first,
        resource: otherRootClaim,
        executionId: String(otherRootExecution.body['executionId']),
      },
      'same-run-other-root',
    );

    async function successor(
      priorWorkId: string,
      priorExecutionId: string,
      priorCheckpointId: string,
      generation: number,
    ) {
      const workItemId = randomUUID();
      const dispatchId = randomUUID();
      await ownerCallCreateWork(stack.ownerQuery, stack.ids.tenantA!, {
        workItemId,
        dispatchId,
        parentShape: 'run',
        runId,
        poolId,
        generation,
        rootWorkItemId: rootId,
        supersedesWorkItemId: priorWorkId,
      });
      await stack.ownerQuery(
        `UPDATE core.work_items SET resume_checkpoint_id=$2::uuid,
          prior_execution_id=$3::uuid WHERE work_item_id=$1::uuid`,
        [workItemId, priorCheckpointId, priorExecutionId],
      );
      const { resource } = await claimAndParse(stack, dispatchId, `recovery-hop-${generation}`);
      return { workItemId, dispatchId, resource };
    }

    const second = await successor(
      String(first.query.body['workItemId']),
      first.executionId,
      String(firstCheckpoint['checkpointId']),
      2,
    );
    expect(
      (await recoveryRead(second.resource, ancestorOutput['artifactId'], 'second')).status,
    ).toBe(200);
    expect(
      (await recoveryRead(second.resource, otherRootOutput['artifactId'], 'other-root')).status,
    ).toBe(404);
    const secondExecution = await stack.post(
      `/v1/worker/attempts/${second.resource.attemptId}/executions`,
      { generation: second.resource.generation },
      stack.workerAttempt(second.resource.token, 'recovery-second-start'),
    );
    expect(secondExecution.status).toBe(201);
    const secondActive: Active = {
      ...first,
      resource: second.resource,
      executionId: String(secondExecution.body['executionId']),
    };
    const secondCheckpoint = await recoveryCheckpoint(secondActive, {
      pipelines: { p: { steps: { a: { phase: 'completed', result: ref(ancestorOutput) } } } },
    });
    const third = await successor(
      second.workItemId,
      secondActive.executionId,
      String(secondCheckpoint['checkpointId']),
      3,
    );
    expect((await recoveryRead(third.resource, ancestorOutput['artifactId'], 'third')).status).toBe(
      200,
    );
    expect(
      (await recoveryRead(third.resource, otherRootOutput['artifactId'], 'other-root-third'))
        .status,
    ).toBe(404);
  }, 120_000);
});
