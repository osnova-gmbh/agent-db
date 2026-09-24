import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  acceptQueryWithFinalizedInput,
  countAttempts,
  obsoleteDispatch,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { acceptRunQueryRaw, countTable } from './work-lineage-settlement-kind.helpers.ts';

describe('claim materialization rejections (WS3-T02 postgres)', () => {
  let stack: ClaimMaterializationStack;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-ws3-claim-materialization-reject',
      port: 55692,
      adminPort: 18132,
    });
  }, 240_000);

  afterAll(async () => {
    await stack.stop();
  }, 120_000);

  it('rejects unfinalized text input at accept with no semantic side effects', async () => {
    const runsBefore = await countTable(stack.ownerQuery, 'runs');
    const workBefore = await countTable(stack.ownerQuery, 'work_items');
    const dispatchBefore = await countTable(stack.ownerQuery, 'queue_dispatches');
    const query = await acceptRunQueryRaw(stack, 'ws3-cm-unfinalized', {
      input: { text: `unfinalized-${randomUUID()}` },
    });
    expect(query.status).toBe(404);
    expect(await countTable(stack.ownerQuery, 'runs')).toBe(runsBefore);
    expect(await countTable(stack.ownerQuery, 'work_items')).toBe(workBefore);
    expect(await countTable(stack.ownerQuery, 'queue_dispatches')).toBe(dispatchBefore);
  });

  it('rejects hash-only input without finalized bytes at accept', async () => {
    const runsBefore = await countTable(stack.ownerQuery, 'runs');
    const query = await acceptRunQueryRaw(stack, 'ws3-cm-hash-only', {
      input: { sha256: 'a'.repeat(64) },
    });
    expect(query.status).toBe(404);
    expect(await countTable(stack.ownerQuery, 'runs')).toBe(runsBefore);
  });

  it('rejects empty text input at accept', async () => {
    const runsBefore = await countTable(stack.ownerQuery, 'runs');
    const query = await acceptRunQueryRaw(stack, 'ws3-cm-empty-text', {
      input: { text: '' },
    });
    expect(query.status).toBe(400);
    expect(await countTable(stack.ownerQuery, 'runs')).toBe(runsBefore);
  });

  it('rejects obsolete dispatches without creating an attempt', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-cm-stale',
      'stale-dispatch-input',
    );
    const dispatchId = String(query.body['dispatchId']);
    await obsoleteDispatch(stack.ownerQuery, dispatchId);
    const before = await countAttempts(stack.ownerQuery);
    const stale = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'ws3-cm-stale-second'),
    );
    expect([404, 409]).toContain(stale.status);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);
  });

  it('rotates a fresh token for idempotency replay without storing bearer plaintext', async () => {
    const { query } = await acceptQueryWithFinalizedInput(
      stack,
      'ws3-cm-idem',
      'idempotency-input',
    );
    const headers = stack.worker('worker-1', 'ws3-cm-idem-key');
    const first = await stack.withOnlyFixtureDispatch(String(query.body['dispatchId']), () =>
      stack.post('/v1/worker/claims', {}, headers),
    );
    expect(first.status).toBe(201);
    expect(first.body['dispatchId']).toBe(query.body['dispatchId']);
    const resource = parseClaimResource(first.body);
    expect(resource.token).toMatch(/^[0-9a-f]{64}$/);
    expect(first.body['token']).toBe(resource.token);
    const before = await countAttempts(stack.ownerQuery);
    const replay = await stack.post('/v1/worker/claims', {}, headers);
    expect(replay.status).toBe(201);
    const replayResource = parseClaimResource(replay.body);
    expect(replayResource.attemptId).toBe(resource.attemptId);
    expect(replayResource.generation).toBe(resource.generation);
    expect(replayResource.token).not.toBe(resource.token);
    expect(await countAttempts(stack.ownerQuery)).toBe(before);
    const stored = await stack.ownerQuery(
      `SELECT response_body FROM core.idempotency_records
        WHERE operation = 'worker.claims' AND idempotency_key = $1`,
      ['ws3-cm-idem-key'],
    );
    expect(stored.rows[0]?.['response_body']?.['token']).toBeUndefined();
  });

  it('issues distinct bearer secrets across separate claims', async () => {
    const firstQuery = await acceptQueryWithFinalizedInput(stack, 'ws3-cm-tok-a', 'token-a-input');
    const secondQuery = await acceptQueryWithFinalizedInput(stack, 'ws3-cm-tok-b', 'token-b-input');
    const first = await stack.withOnlyFixtureDispatch(
      String(firstQuery.query.body['dispatchId']),
      () => stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'ws3-cm-tok-a')),
    );
    const second = await stack.withOnlyFixtureDispatch(
      String(secondQuery.query.body['dispatchId']),
      () => stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'ws3-cm-tok-b')),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect([first.body['dispatchId'], second.body['dispatchId']].sort()).toEqual(
      [firstQuery.query.body['dispatchId'], secondQuery.query.body['dispatchId']].sort(),
    );
    const tokenA = String(first.body['token']);
    const tokenB = String(second.body['token']);
    expect(tokenA).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenB).toMatch(/^[0-9a-f]{64}$/);
    expect(tokenA).not.toBe(tokenB);
  });
});
