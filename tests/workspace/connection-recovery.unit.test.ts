import type { Pool, PoolClient } from 'pg';
import type { ApiTransactionalQueuePort } from '@agentdb/application';
import { describe, expect, it, vi } from 'vitest';
import { createCoordinatorActionQueue } from '../../packages/database/src/action-queue.ts';
import { createAttemptCredentialVerifier } from '../../packages/database/src/attempt-credential.ts';
import { createCoordinatorCommandPort } from '../../packages/database/src/commands/coordinator.ts';
import { cutoverTransaction } from '../../packages/database/src/commands/cutover/context.ts';
import { createQueueCutover } from '../../packages/database/src/commands/cutover/index.ts';
import {
  hasUnknownQueryOutcome,
  rollbackForReuse,
} from '../../packages/database/src/connection-recovery.ts';
import {
  createPrincipalMembershipDirectory,
  lookupPrincipalMemberships,
} from '../../packages/database/src/principal-directory.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
import { CommandError } from '../../packages/database/src/sql.ts';
import { createCoordinatorTimerQueue } from '../../packages/database/src/timer-queue.ts';
import { createApiRequestUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import {
  applyStartupRecoveryMode,
  readDispatchFrozenFromDb,
} from '../../services/agentdb/src/wiring/recovery-startup.ts';

const identity = {
  scope: 'platform' as const,
  principalId: '11111111-1111-4111-8111-111111111111',
  requestId: '22222222-2222-4222-8222-222222222222',
  correlationId: '33333333-3333-4333-8333-333333333333',
};
const queue = {} as ApiTransactionalQueuePort;

type Boundary = { name: string; run: (pool: Pool) => Promise<unknown>; pipelinedQueries?: number };
const transactions: Boundary[] = [
  {
    name: 'API request',
    run: (pool) => createApiRequestUnitOfWork(pool).run(identity, async () => 1),
    pipelinedQueries: 2,
  },
  {
    name: 'worker delivery',
    run: (pool) => withQueueTransaction(pool, identity, async () => 1),
    pipelinedQueries: 2,
  },
  {
    name: 'action queue',
    run: (pool) => createCoordinatorActionQueue(pool, queue).claim('dispatch'),
  },
  { name: 'timer queue', run: (pool) => createCoordinatorTimerQueue(pool, queue).releaseDue() },
  {
    name: 'coordinator producer',
    run: (pool) =>
      createCoordinatorCommandPort(pool, { queue }).execute({
        name: 'coordinator.timers.release',
        input: { limit: 1 },
      }),
  },
  { name: 'cutover step', run: (pool) => cutoverTransaction(pool, queue, async () => 1) },
  { name: 'cutover enable', run: (pool) => createQueueCutover(pool, queue).enable() },
];
const reads: Boundary[] = [
  {
    name: 'attempt credential',
    run: (pool) =>
      createAttemptCredentialVerifier(pool).verify({
        workerPrincipalId: identity.principalId,
        executionId: identity.requestId,
        attemptTokenHeader: 'test-token',
        requestId: identity.requestId,
        correlationId: identity.correlationId,
      }),
    pipelinedQueries: 3,
  },
  {
    name: 'principal identity',
    run: (pool) => createPrincipalMembershipDirectory(pool).lookupIdentity('test', 'test'),
  },
  {
    name: 'principal memberships',
    run: (pool) =>
      createPrincipalMembershipDirectory(pool).listActiveMemberships(identity.principalId),
  },
  {
    name: 'combined principal lookup',
    run: (pool) => lookupPrincipalMemberships(pool, 'test', 'test'),
  },
  { name: 'cutover inventory', run: (pool) => createQueueCutover(pool, queue).inventory() },
];

function failingConnection(error: Error, rollbackError?: Error) {
  const query = vi.fn(async (sql: string) => {
    if (sql !== 'ROLLBACK') throw error;
    if (rollbackError) throw rollbackError;
    return { rows: [] };
  });
  const release = vi.fn();
  const client = { query, release } as unknown as PoolClient;
  const pool = { connect: async () => client } as unknown as Pool;
  return { query, release, client, pool };
}

describe('uncertain PostgreSQL connection disposal', () => {
  it('recognizes raw and current translated response deadlines, not confirmed failures', () => {
    expect(hasUnknownQueryOutcome(new Error('Query read timeout'))).toBe(true);
    expect(hasUnknownQueryOutcome(new CommandError('database_response_timeout'))).toBe(true);
    expect(hasUnknownQueryOutcome(new CommandError('database_timeout', undefined, true))).toBe(
      false,
    );
    expect(hasUnknownQueryOutcome(new CommandError('version_conflict', undefined, true))).toBe(
      false,
    );
    expect(hasUnknownQueryOutcome(new Error('ordinary error'))).toBe(false);
    expect(hasUnknownQueryOutcome(undefined)).toBe(false);
  });

  for (const { name, run, pipelinedQueries = 1 } of [...transactions, ...reads]) {
    it.each([
      ['raw', new Error('Query read timeout')],
      ['translated', new CommandError('database_response_timeout')],
    ])(
      `discards the %s deadline at the ${name} boundary without another query`,
      async (_, error) => {
        const fixture = failingConnection(error as Error);
        await expect(run(fixture.pool)).rejects.toThrow();
        expect(fixture.release).toHaveBeenCalledExactlyOnceWith(true);
        expect(fixture.query).toHaveBeenCalledTimes(pipelinedQueries);
        expect(fixture.query).not.toHaveBeenCalledWith('ROLLBACK');
      },
    );
  }

  for (const { name, run } of transactions) {
    it(`reuses ${name} only after an acknowledged rollback`, async () => {
      const failure = new Error('ordinary failure');
      const fixture = failingConnection(failure);
      await expect(run(fixture.pool)).rejects.toBe(failure);
      expect(fixture.query).toHaveBeenLastCalledWith('ROLLBACK');
      expect(fixture.release).toHaveBeenCalledExactlyOnceWith(false);
    });

    it(`discards ${name} after failed rollback while preserving the original error`, async () => {
      const failure = new Error('ordinary failure');
      const fixture = failingConnection(failure, new Error('connection closed'));
      await expect(run(fixture.pool)).rejects.toBe(failure);
      expect(fixture.query).toHaveBeenLastCalledWith('ROLLBACK');
      expect(fixture.release).toHaveBeenCalledExactlyOnceWith(true);
    });
  }

  it('does not attempt rollback for a translated deadline', async () => {
    const fixture = failingConnection(new Error('should not run'));
    expect(
      await rollbackForReuse(fixture.client, new CommandError('database_response_timeout')),
    ).toBe(false);
    expect(fixture.query).not.toHaveBeenCalled();
  });

  it('keeps single-statement startup and readiness queries under pool ownership', async () => {
    const query = vi.fn().mockRejectedValue(new Error('Query read timeout'));
    const connect = vi.fn();
    const pool = { query, connect } as unknown as Pool;
    await expect(applyStartupRecoveryMode(pool, 'freeze')).rejects.toMatchObject({
      code: 'database_response_timeout',
      retryable: false,
    });
    await expect(readDispatchFrozenFromDb(pool)).rejects.toThrow('Query read timeout');
    expect(query).toHaveBeenCalledTimes(2);
    expect(connect).not.toHaveBeenCalled();
  });

  it('does not enter freeze on active startup and fails closed for missing readiness state', async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const pool = { query } as unknown as Pool;
    await applyStartupRecoveryMode(pool, 'active');
    expect(query).not.toHaveBeenCalled();
    await expect(readDispatchFrozenFromDb(pool)).rejects.toThrow('recovery state unreadable');
    query.mockResolvedValueOnce({ rows: [{ mode: 'freeze' }] });
    await expect(readDispatchFrozenFromDb(pool)).resolves.toBe(true);
    query.mockResolvedValueOnce({ rows: [{ mode: 'active' }] });
    await expect(readDispatchFrozenFromDb(pool)).resolves.toBe(false);
  });
});
