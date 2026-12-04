import { expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import type { ApiQueueDeliveryPort, ApiTransactionalQueuePort } from '@agentdb/application';
import { parseFailAttemptRequest, type RequestIdentity } from '@agentdb/contracts';
import { dispatchQueueDeliveryHttp } from '../../services/api/src/queue-delivery-routes.ts';
import { mutateQueueDelivery } from '../../packages/database/src/queue-delivery/mutate.ts';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('../../packages/database/src/queue-delivery/transaction.ts', async (original) => ({
  ...(await original<object>()),
  withQueueTransaction: async (
    _pool: unknown,
    _identity: unknown,
    work: (tx: object) => Promise<unknown>,
  ) => work({ client: { query }, db: {} }),
  assertOriginalDeadline: vi.fn(),
}));
vi.mock('../../packages/database/src/queue-delivery/bind-new.ts', () => ({
  bindNewQueueDispatches: vi.fn(),
}));

const id = '11111111-1111-4111-8111-111111111111';
const identity: RequestIdentity = {
  scope: 'worker',
  principalId: id,
  requestId: id,
  correlationId: id,
  attemptId: id,
  attemptToken: 'fixture-token',
};

it.each([false, true, undefined])('carries retryable=%s from HTTP to SQL', async (retryable) => {
  query.mockReset();
  query.mockImplementation(async (sql: string) => {
    if (sql.includes('queue_delivery_target'))
      return {
        rows: [
          {
            target: {
              queueName: 'fixture',
              jobId: id,
              attemptGeneration: 1,
            },
          },
        ],
      };
    if (sql.includes('queue_fail_attempt'))
      return { rows: [{ result: { outcome: 'retryable_failure' } }] };
    return { rows: [] };
  });
  const queue = { fail: vi.fn().mockResolvedValue(1) } as unknown as ApiTransactionalQueuePort;
  const port = {
    capability: 'api-queue-delivery',
    mutate: (actor, action, attempt, input, key) =>
      mutateQueueDelivery({} as Pool, queue, actor, action, attempt, input, key),
  } as ApiQueueDeliveryPort;
  const body = { generation: 1, ...(retryable === undefined ? {} : { retryable }) };
  const result = await dispatchQueueDeliveryHttp(
    'POST',
    `/v1/worker/attempts/${id}/fail`,
    identity,
    'failure-key',
    body,
    port,
  );
  expect(result?.status).toBe(200);
  expect(query).toHaveBeenCalledWith(
    'SELECT core.queue_fail_attempt($1::uuid,$2,$3,$4,$5::uuid,$6::boolean) AS result',
    [id, 1, identity.attemptToken, 'worker_failed', null, retryable ?? true],
  );
  expect(queue.fail).toHaveBeenCalledOnce();
});

it.each([null, 'false', 0, {}, []])('rejects invalid retryable=%s', (retryable) => {
  expect(() => parseFailAttemptRequest({ generation: 1, retryable })).toThrow('validation_failed');
});

it('rejects unknown fields and invalid generations', () => {
  expect(() => parseFailAttemptRequest({ generation: 0, retryable: false })).toThrow();
  expect(() => parseFailAttemptRequest({ generation: 1, retryable: false, extra: true })).toThrow();
});
