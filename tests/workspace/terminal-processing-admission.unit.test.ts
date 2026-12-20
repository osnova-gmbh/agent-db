import type { PoolClient } from 'pg';
import type { ApiTransactionalQueuePort, QueueSqlExecutor } from '@agentdb/application';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCommandPort } from '../../packages/database/src/commands/dispatch.js';
import { admitQueueWorkInTransaction } from '../../packages/database/src/queue-delivery/admission.js';
import { CommandError } from '../../packages/database/src/sql.js';

vi.mock('../../packages/database/src/commands/dispatch.js', () => ({
  createCommandPort: vi.fn(),
}));

const dispatchId = '2cf54aac-611f-4057-bdd8-7ed5d93bd6a5';
const jobId = 'ca3396b2-5e20-4f5b-8810-0c13bd98a8b6';

function fixture(result: Record<string, unknown>, businessKey = 'work:test') {
  const execute = vi.fn().mockResolvedValue(result);
  vi.mocked(createCommandPort).mockReturnValue({ capability: 'api-core-command', execute });
  const query = vi.fn().mockImplementation(async (sql: string) => ({
    rows: sql.includes('queue_admission_target')
      ? [
          {
            target: {
              queueName: 'agentdb.work.test',
              dispatchId,
              businessKey,
              jobId: null,
              retryLimit: 2,
              retryDelay: 60,
            },
          },
        ]
      : sql.includes('queue_admission_fair_priority')
        ? [{ priority: 0 }]
        : [],
  }));
  const db: QueueSqlExecutor = { executeSql: query };
  const queue: ApiTransactionalQueuePort = {
    capability: 'api-transactional-queue',
    start: vi.fn(),
    ensureQueue: vi.fn(),
    send: vi.fn().mockResolvedValue(jobId),
    fetch: vi.fn(),
    sendMany: vi.fn(),
    fetchMany: vi.fn(),
    completeMany: vi.fn(),
    touch: vi.fn(),
    complete: vi.fn(),
    fail: vi.fn(),
    cancel: vi.fn(),
    schedule: vi.fn(),
  };
  const tx = { client: { query } as unknown as PoolClient, db };
  return { queue, tx, execute, query };
}

describe('terminal processing receipt admission', () => {
  beforeEach(() => vi.clearAllMocks());

  it.each(['completed', 'review_required', 'paused'])(
    'preserves a %s receipt without republishing its settled dispatch',
    async (state) => {
      const result = { dispatchId, state };
      const { queue, tx, execute, query } = fixture(result);
      expect(
        await admitQueueWorkInTransaction(queue, tx, 'processing.admit', {}, 'duplicate'),
      ).toBe(result);
      expect(execute).toHaveBeenCalledOnce();
      expect(query).toHaveBeenCalledExactlyOnceWith('SELECT core.queue_require_recovery_active()');
      expect(queue.ensureQueue).not.toHaveBeenCalled();
      expect(queue.send).not.toHaveBeenCalled();
    },
  );

  it.each([dispatchId, `work:${dispatchId}`])(
    'publishes canonical work key for %s',
    async (key) => {
      const { queue, tx } = fixture({ dispatchId }, key);
      await admitQueueWorkInTransaction(queue, tx, 'queries.accept', {}, 'query');
      expect(queue.send).toHaveBeenCalledWith(
        'agentdb.work.test',
        { dispatchId, businessKey: `work:${dispatchId}` },
        expect.anything(),
        tx.db,
      );
    },
  );

  it('still sends and binds newly queued processing', async () => {
    const result = { dispatchId, state: 'queued' };
    const { queue, tx, query } = fixture(result);
    expect(await admitQueueWorkInTransaction(queue, tx, 'processing.admit', {}, 'new')).toBe(
      result,
    );
    expect(queue.send).toHaveBeenCalledOnce();
    expect(query).toHaveBeenCalledWith('SELECT core.queue_bind_job($1::uuid,$2::uuid)', [
      dispatchId,
      jobId,
    ]);
  });

  it('does not apply processing state rules to ordinary query admission', async () => {
    const result = { dispatchId, state: 'completed' };
    const { queue, tx } = fixture(result);
    await admitQueueWorkInTransaction(queue, tx, 'queries.accept', {}, 'query');
    expect(queue.send).toHaveBeenCalledOnce();
  });

  it.each(['queries.accept', 'processing.admit'] as const)(
    'returns the original %s receipt when its dispatch has settled',
    async (command) => {
      const result = { dispatchId, state: 'queued' };
      const { queue, tx, query } = fixture(result);
      query.mockImplementation(async (sql: string) => {
        if (sql.includes('queue_admission_target')) {
          throw new CommandError('invalid_transition', 'settled dispatch');
        }
        return { rows: [] };
      });
      expect(await admitQueueWorkInTransaction(queue, tx, command, {}, 'replay')).toBe(result);
      expect(query.mock.calls.map(([sql]) => sql)).toEqual([
        'SELECT core.queue_require_recovery_active()',
        'SAVEPOINT admission_target',
        'SELECT core.queue_admission_target($1::uuid) AS target',
        'ROLLBACK TO SAVEPOINT admission_target',
        'RELEASE SAVEPOINT admission_target',
      ]);
      expect(queue.send).not.toHaveBeenCalled();
    },
  );
});
