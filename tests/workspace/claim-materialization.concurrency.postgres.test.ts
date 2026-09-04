import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  acceptQueryWithFinalizedInput,
  countAttempts,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

describe('claim materialization concurrency (WS3-T02 postgres)', () => {
  let stack: ClaimMaterializationStack;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-ws3-claim-materialization-race',
      port: 55497,
      adminPort: 18134,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('allows only one attempt when two workers claim the same dispatch', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-cm-race',
      'concurrency-input',
    );
    const dispatchId = String(query.body['dispatchId']);
    await stack.publishPending();
    const before = await countAttempts(stack.ownerQuery);
    const [c1, c2] = await Promise.all([
      stack.post(
        '/v1/worker/claims',
        { dispatchId },
        stack.worker('worker-1', 'ws3-cm-race-1'),
      ),
      stack.post(
        '/v1/worker/claims',
        { dispatchId },
        stack.worker('worker-2', 'ws3-cm-race-2'),
      ),
    ]);
    const winner = c1.status === 201 ? c1 : c2;
    const loser = c1.status === 201 ? c2 : c1;
    expect(winner.status).toBe(201);
    expect([404, 409]).toContain(loser.status);
    expect(await countAttempts(stack.ownerQuery)).toBe(before + 1);
    parseClaimResourceSafe(winner.body);
  });
});

function parseClaimResourceSafe(body: Record<string, unknown>) {
  expect(body['contractVersion']).toBe('agentdb.claim-resource.v1');
  expect(body['token']).toBeDefined();
}
