import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { prepareQueryInput, seedFinalizedArtifact } from './artifact-finalize-required.helpers.ts';
import {
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

function digest(label: string): string {
  return createHash('sha256').update(label, 'utf8').digest('hex');
}

describe.sequential('process restart recovery', () => {
  let stack: ActionArtifactStack;
  const results: Record<string, { runId: string; resultSha: string }> = {};

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-process-restart',
      port: 55471,
      adminPort: 18111,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  async function finishRun(key: string): Promise<{ runId: string; resultSha: string }> {
    const nonce = randomUUID();
    const evidenceSha = digest(`evidence:${key}:${nonce}`);
    const resultSha = digest(`result:${key}:${nonce}`);
    const input = await prepareQueryInput(stack, { text: `${key}:${nonce}` }, `m5-q-${key}`);
    const query = await stack.post(
      '/v1/queries',
      { installationId: stack.ids.installationA, input },
      stack.ada(`m5-q-${key}-${nonce}`),
    );
    expect(query.status, JSON.stringify(query.body)).toBe(202);
    const runId = String(query.body['runId']);
    const dispatch = await stack.ownerQuery(
      `SELECT d.dispatch_id
         FROM core.queue_dispatches d
         JOIN core.work_items w ON w.work_item_id = d.work_item_id
        WHERE w.run_id = $1::uuid`,
      [runId],
    );
    await stack.publishPending();
    const claimed = await stack.post(
      '/v1/worker/claims',
      { dispatchId: dispatch.rows[0]?.['dispatch_id'] },
      stack.worker('worker-1', `m5-cl-${key}-${nonce}`),
    );
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
    const attemptId = String(claimed.body['attemptId']);
    const generation = Number(claimed.body['generation']);
    const attemptToken = String(claimed.body['token']);
    const started = await stack.post(
      `/v1/worker/attempts/${attemptId}/executions`,
      { generation },
      stack.workerAttempt(attemptToken, `m5-ex-${key}-${nonce}`),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: evidenceSha,
      byteLength: 32,
      mediaType: 'application/octet-stream',
    });
    const evidence = await stack.post(
      `/v1/worker/executions/${executionId}/evidence`,
      { generation, sha256: evidenceSha },
      stack.workerAttempt(attemptToken, `m5-ev-${key}-${nonce}`),
    );
    expect(evidence.status, JSON.stringify(evidence.body)).toBe(200);
    const finished = await stack.post(
      `/v1/worker/executions/${executionId}/finish`,
      { generation, lifecycle: 'succeeded' },
      stack.workerAttempt(attemptToken, `m5-fn-${key}-${nonce}`),
    );
    expect(finished.status, JSON.stringify(finished.body)).toBe(200);
    await seedFinalizedArtifact(stack.ownerQuery, stack.ids.tenantA, {
      sha256: resultSha,
      byteLength: 32,
      mediaType: 'application/json',
    });
    const complete = await stack.post(
      `/v1/worker/attempts/${attemptId}/complete`,
      { generation, resultSha256: resultSha },
      stack.workerAttempt(attemptToken, `m5-cp-${key}-${nonce}`),
    );
    expect(complete.status, JSON.stringify(complete.body)).toBe(200);
    return { runId, resultSha };
  }

  async function waitReady(): Promise<void> {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      try {
        const ready = await stack.get('/ready', stack.ada(`m5-rdy-${attempt}`));
        if (ready.status === 200) return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 250));
      }
    }
    throw new Error('api did not accept connections after restart');
  }

  async function assertReconstructed(runId: string, resultSha: string): Promise<void> {
    await waitReady();
    const run = await stack.get(`/v1/runs/${runId}`, stack.ada(`m5-rr-${runId}`));
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    const events = await stack.get(`/v1/runs/${runId}/events`, stack.ada(`m5-re-${runId}`));
    expect(events.status, JSON.stringify(events.body)).toBe(200);
    const result = await stack.get(`/v1/runs/${runId}/result`, stack.ada(`m5-rs-${runId}`));
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body['sha256']).toBe(resultSha);
  }

  it.each([
    {
      name: 'api',
      restart: async () => {
        await stack.restartApi();
      },
    },
    {
      name: 'coordinator',
      restart: async () => {
        await stack.restartCoordinator();
      },
    },
    {
      name: 'postgres',
      restart: async () => {
        await stack.restartPostgres();
      },
    },
  ])(
    'reconstructs run status after $name restart',
    async ({ name, restart }) => {
      results[name] = await finishRun(name);
      await restart();
      await assertReconstructed(results[name].runId, results[name].resultSha);
    },
    120_000,
  );
});
