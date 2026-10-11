import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createCoordinatorActionQueue } from '../../packages/database/src/action-queue.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { createProviderRegistry } from '../../services/coordinator/src/provider-registry.ts';
import {
  dispatchPendingActions,
  reconcilePendingActions,
} from '../../services/coordinator/src/actions.ts';
import {
  sha256Hex,
  startActionArtifactStack,
  type ActionArtifactStack,
} from './action-artifact-stack.helpers.ts';

describe('external actions and coordinator safety', () => {
  let stack: ActionArtifactStack;

  beforeAll(async () => {
    stack = await startActionArtifactStack({
      project: 'agentdb-gate-f',
      port: 55492,
      adminPort: 18222,
    });
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('committed intent exists before provider dispatch', async () => {
    const before = stack.provider.calls.length;
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'gate-f-intent',
        inputSha256: sha256Hex('gate-f-intent'),
      },
      stack.ada('gate-f-intent'),
    );
    expect(prepared.status).toBe(201);
    expect(stack.provider.calls.length).toBe(before);
    await stack.dispatchPending();
    expect(stack.provider.calls.length).toBe(before + 1);
  }, 120_000);

  it('unregistered provider fails closed without external effect', async () => {
    const before = stack.provider.calls.length;
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'gate-f-missing',
        inputSha256: sha256Hex('gate-f-missing'),
      },
      stack.ada('gate-f-missing'),
    );
    expect(prepared.status).toBe(201);
    await dispatchPendingActions(stack.actionQueue, createProviderRegistry());
    expect(stack.provider.calls.length).toBe(before);
    const got = await stack.get(
      `/v1/actions/${String(prepared.body['actionId'])}`,
      stack.ada('gate-f-missing-g'),
    );
    expect(got.body['lifecycle']).toBe('failed');
  }, 120_000);

  it('recovery freeze prevents coordinator dispatch', async () => {
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: 'gate-f-freeze',
        inputSha256: sha256Hex('gate-f-freeze'),
      },
      stack.ada('gate-f-freeze'),
    );
    expect(prepared.status).toBe(201);
    await stack.ownerQuery(`SELECT core.enter_recovery_freeze()`);
    try {
      const frozenAdmission = await stack.post(
        '/v1/actions',
        {
          provider: 'test',
          credentialAccount: 'acct-1',
          operation: 'succeed',
          idempotencyKey: 'gate-f-freeze-new',
          inputSha256: sha256Hex('gate-f-freeze-new'),
        },
        stack.ada('gate-f-freeze-new'),
      );
      expect(frozenAdmission.status).toBe(503);
      const before = stack.provider.calls.length;
      await expect(stack.dispatchPending()).rejects.toThrow();
      expect(stack.provider.calls.length).toBe(before);
      const frozenRead = await stack.get(
        `/v1/actions/${String(prepared.body['actionId'])}`,
        stack.ada('gate-f-freeze-g'),
      );
      expect(frozenRead.status, JSON.stringify(frozenRead.body)).toBe(200);
      expect(frozenRead.body['lifecycle']).toBe('prepared');
    } finally {
      await stack.ownerQuery(
        `UPDATE core.recovery_state SET mode = 'active', updated_at = core.now() WHERE state_key = 'singleton'`,
      );
    }
    await stack.dispatchPending();
  }, 120_000);

  it('two coordinator dispatches converge without duplicate provider effects', async () => {
    const body = {
      provider: 'test',
      credentialAccount: 'acct-1',
      operation: 'succeed',
      idempotencyKey: 'gate-f-dedupe',
      inputSha256: sha256Hex('gate-f-dedupe'),
    };
    const prepared = await stack.post('/v1/actions', body, stack.ada('gate-f-dedupe'));
    await stack.dispatchPending();
    await stack.dispatchPending();
    const callsForAction = stack.provider.calls.filter(
      (call) => call.idempotencyKey === 'gate-f-dedupe',
    );
    expect(callsForAction.length).toBeLessThanOrEqual(1);
    expect(
      (
        await stack.get(
          `/v1/actions/${String(prepared.body['actionId'])}`,
          stack.ada('gate-f-dedupe-g'),
        )
      ).body['lifecycle'],
    ).toBe('succeeded');
  }, 120_000);

  async function prepareHeartbeatAction(key: string) {
    const prepared = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'acct-1',
        operation: 'succeed',
        idempotencyKey: key,
        inputSha256: sha256Hex(key),
      },
      stack.ada(key),
    );
    expect(prepared.status).toBe(201);
    return String(prepared.body['actionId']);
  }

  it.each(['dispatch', 'reconcile'] as const)(
    'keeps a real %s delivery valid through a provider call exceeding 60 seconds',
    async (kind) => {
      const actionId = await prepareHeartbeatAction(`gate-f-heartbeat-${kind}`);
      if (!stack.actionQueue) throw new Error('action queue missing');
      if (kind === 'reconcile') {
        const dispatch = await stack.actionQueue.claim('dispatch');
        if (!dispatch) throw new Error('dispatch claim missing');
        await stack.actionQueue.settle(dispatch, 'dispatch', 'unknown');
      }
      let calls = 0;
      async function slowProvider() {
        calls += 1;
        await new Promise((resolve) => setTimeout(resolve, 65_000));
      }
      const providers = createProviderRegistry({
        test: {
          dispatch: async () => {
            await slowProvider();
            return { status: 'succeeded' };
          },
          lookupStatus: async () => {
            await slowProvider();
            return 'applied';
          },
        },
      });
      const run = kind === 'dispatch' ? dispatchPendingActions : reconcilePendingActions;
      await expect(run(stack.actionQueue, providers)).resolves.toBe(1);
      expect(calls).toBe(1);
      const job = await stack.queueFixtureQuery(
        `SELECT state, heartbeat_on > started_on + interval '50 seconds' AS renewed
         FROM pgboss.job WHERE data->>'actionId'=$1 AND data->>'kind'=$2`,
        [actionId, kind],
      );
      expect(job.rows).toEqual([{ state: 'completed', renewed: true }]);
      const got = await stack.get(`/v1/actions/${actionId}`, stack.ada(`heartbeat-${kind}-get`));
      expect(got.body['lifecycle']).toBe('succeeded');
    },
    120_000,
  );

  it('rejects a heartbeat for the wrong queue, job or retry generation', async () => {
    await prepareHeartbeatAction('gate-f-heartbeat-fence');
    if (!stack.actionQueue) throw new Error('action queue missing');
    const claim = await stack.actionQueue.claim('dispatch');
    if (!claim) throw new Error('dispatch claim missing');
    const before = await stack.queueFixtureQuery(
      'SELECT heartbeat_on FROM pgboss.job WHERE id=$1',
      [claim.jobId],
    );
    for (const mismatch of [
      { queueName: 'agentdb.action.reconcile' },
      { jobId: '00000000-0000-4000-8000-000000000099' },
      { deliveryGeneration: claim.deliveryGeneration + 1 },
    ]) {
      await expect(stack.actionQueue.heartbeat({ ...claim, ...mismatch })).rejects.toMatchObject({
        code: 'stale_attempt',
      });
    }
    const after = await stack.queueFixtureQuery('SELECT heartbeat_on FROM pgboss.job WHERE id=$1', [
      claim.jobId,
    ]);
    expect(after.rows).toEqual(before.rows);
    await stack.actionQueue.heartbeat(claim);
    await stack.actionQueue.settle(claim, 'dispatch', 'succeeded');
    await expect(stack.actionQueue.heartbeat(claim)).rejects.toMatchObject({
      code: 'stale_attempt',
    });
  });

  it('rolls back a touch when the original deadline passes inside its transaction', async () => {
    await prepareHeartbeatAction('gate-f-heartbeat-crossed');
    if (!stack.actionQueue) throw new Error('action queue missing');
    const claim = await stack.actionQueue.claim('dispatch');
    if (!claim) throw new Error('dispatch claim missing');
    const pool = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_coordinator' });
    const adapters = createPgBossAdapters({
      host: String(stack.apiConnection.host),
      port: Number(stack.apiConnection.port),
      database: String(stack.apiConnection.database),
      password: String(stack.apiConnection.password),
      user: 'agentdb_queue_coordinator',
    });
    try {
      const transactionalQueue = adapters.createTransactionalApiQueue();
      const queue = createCoordinatorActionQueue(pool, {
        ...transactionalQueue,
        async touch(name, id, db) {
          const touched = await transactionalQueue.touch(name, id, db);
          await db.executeSql('SELECT pg_sleep(2)');
          return touched;
        },
      });
      const before = await stack.queueFixtureQuery(
        `UPDATE pgboss.job SET heartbeat_seconds=1,heartbeat_on=clock_timestamp()
         WHERE id=$1 RETURNING heartbeat_on`,
        [claim.jobId],
      );
      await expect(queue.heartbeat(claim)).rejects.toMatchObject({ code: 'stale_attempt' });
      const after = await stack.queueFixtureQuery(
        'SELECT heartbeat_on FROM pgboss.job WHERE id=$1',
        [claim.jobId],
      );
      expect(after.rows).toEqual(before.rows);
    } finally {
      await adapters.stop();
      await pool.end();
    }
  });

  it('never revives a delivery after its original heartbeat deadline', async () => {
    await prepareHeartbeatAction('gate-f-heartbeat-expired');
    if (!stack.actionQueue) throw new Error('action queue missing');
    const claim = await stack.actionQueue.claim('dispatch');
    if (!claim) throw new Error('dispatch claim missing');
    const before = await stack.queueFixtureQuery(
      `UPDATE pgboss.job SET heartbeat_on=clock_timestamp()-interval '61 seconds'
       WHERE id=$1 RETURNING heartbeat_on`,
      [claim.jobId],
    );
    await expect(stack.actionQueue.heartbeat(claim)).rejects.toMatchObject({
      code: 'stale_attempt',
    });
    const after = await stack.queueFixtureQuery('SELECT heartbeat_on FROM pgboss.job WHERE id=$1', [
      claim.jobId,
    ]);
    expect(after.rows).toEqual(before.rows);
  });
});
