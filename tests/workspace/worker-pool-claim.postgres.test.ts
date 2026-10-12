import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptQueryWithFinalizedInput,
  countAttempts,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { httpJson } from './publication-stack.helpers.ts';

describe('pool-bound worker claims', () => {
  let stack: ClaimMaterializationStack;
  let otherPool: string;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-worker-pool-claim',
      port: 55753,
      adminPort: 18193,
    });
    otherPool = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.deployment_pools
         (pool_id, definition_id, version_id, name, status,
          executable_sha256, manifest_sha256)
       SELECT $1::uuid, definition_id, version_id, 'second-pool', 'active',
              executable_sha256, manifest_sha256
         FROM core.deployment_pools WHERE pool_id=$2::uuid`,
      [otherPool, stack.ids.pool],
    );
    await stack.ownerQuery(
      `INSERT INTO core.pool_workers (pool_id, worker_id, principal_id, status)
       VALUES ($1::uuid, $2::uuid, $3::uuid, 'active')`,
      [otherPool, randomUUID(), stack.ids.worker1],
    );
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('exposes only the pool-scoped queue bridge to the queue API role', async () => {
    const result = await stack.ownerQuery(`SELECT
      has_function_privilege('agentdb_queue_api', 'core.worker_queue_names(uuid)', 'EXECUTE') AS scoped,
      has_function_privilege('agentdb_queue_api', 'core.worker_queue_names()', 'EXECUTE') AS unscoped`);
    expect(result.rows[0]).toMatchObject({ scoped: true, unscoped: false });
  });

  it('rejects missing pool, a dispatch selector, and foreign membership without consuming work', async () => {
    const accepted = await acceptQueryWithFinalizedInput(
      stack,
      'pool-bound-invalid',
      'pool-bound-invalid-input',
    );
    expect(accepted.query.status).toBe(202);
    const before = await countAttempts(stack.ownerQuery);
    const headers = stack.worker('worker-1', 'pool-bound-missing');
    const missing = await httpJson(stack.apiBaseUrl(), 'POST', '/v1/worker/claims', {}, headers);
    expect(missing.status).toBe(403);
    const selected = await stack.post(
      '/v1/worker/claims',
      { poolId: stack.ids.pool, dispatchId: accepted.query.body['dispatchId'] },
      stack.worker('worker-1', 'pool-bound-selected'),
    );
    expect(selected.status).toBe(400);
    const foreign = await stack.post(
      '/v1/worker/claims',
      { poolId: otherPool },
      stack.worker('worker-2', 'pool-bound-foreign'),
    );
    expect(foreign.status).toBe(403);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);
  });

  it('does not fetch or replay another pool when one principal belongs to both', async () => {
    const accepted = await acceptQueryWithFinalizedInput(
      stack,
      'pool-bound-replay',
      'pool-bound-replay-input',
    );
    expect(accepted.query.status).toBe(202);
    const dispatchId = String(accepted.query.body['dispatchId']);
    const before = await countAttempts(stack.ownerQuery);
    const headers = stack.worker('worker-1', 'pool-bound-shared-key');
    const wrong = await stack.post('/v1/worker/claims', { poolId: otherPool }, headers);
    expect(wrong.status).toBe(204);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);
    const correct = await stack.withOnlyFixtureDispatch(dispatchId, () =>
      stack.post('/v1/worker/claims', { poolId: stack.ids.pool }, headers),
    );
    expect(correct.status, JSON.stringify(correct.body)).toBe(201);
    expect(correct.body['dispatchId']).toBe(dispatchId);
    const wrongReplay = await stack.post('/v1/worker/claims', { poolId: otherPool }, headers);
    expect(wrongReplay.status).toBe(204);
    const correctReplay = await stack.post(
      '/v1/worker/claims',
      { poolId: stack.ids.pool },
      headers,
    );
    expect(correctReplay.status).toBe(201);
    expect(correctReplay.body['attemptId']).toBe(correct.body['attemptId']);
    expect(correctReplay.body['token']).not.toBe(correct.body['token']);
    expect(await countAttempts(stack.ownerQuery)).toBe(before + 1);
  });
});
