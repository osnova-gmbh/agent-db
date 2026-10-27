import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import {
  financialPins,
  hold,
  orphanSeed,
  protectedSnapshot,
  restoreJob,
  retainSeeds,
  state,
  type OrphanSeed,
} from './orphaned-processing-hold.helpers.ts';

describe('operator-only missing-delivery review hold', () => {
  let stack: GovernanceStack;
  const seeds: OrphanSeed[] = [];
  let newer: string;
  beforeAll(async () => {
    stack = await startGovernanceStack('orphan_hold', 18878);
    const fixture = processingFixture(stack);
    for (let n = 0; n < 8; n++) seeds.push(await orphanSeed(stack, fixture, n === 6));
    newer = await financialPins(stack, seeds[0]!);
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('refuses an active cohort and old pool membership before retention', async () => {
    await expect(hold(stack, seeds[0]!)).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'inactive retained execution cohort required',
    });
    await retainSeeds(stack, seeds[0]!.poolId);
  });

  it('holds only the orphan, preserves finance/cohort pins, emits one audit, and creates no jobs', async () => {
    const seed = seeds[0]!;
    const diagnostics = await stack.coordinatorQuery(
      'SELECT core.query_orphaned_retained_processing(100) AS rows',
    );
    expect(diagnostics.rows[0]['rows']).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          processing_id: seed.processingId,
          dispatch_id: seed.request['dispatchId'],
          worker_pool_active: false,
        }),
      ]),
    );
    const before = await protectedSnapshot(stack, newer);
    const key = randomUUID();
    const result = await hold(stack, seed, key);
    expect(result.rows[0]['result']).toMatchObject({
      processingId: seed.processingId,
      state: 'review_required',
      reasonCode: 'queue_delivery_missing',
      heldAttemptId: seed.attemptId,
    });
    expect(await state(stack, seed)).toMatchObject({
      state: 'review_required',
      work: 'dead',
      current_attempt_id: null,
      run: 'failed',
      dispatch: 'settled',
      attempt: 'expired',
      execution: 'interrupted',
    });
    expect(await protectedSnapshot(stack, newer)).toEqual(before);
    const audit = await stack.ownerQuery(
      `SELECT payload FROM core.events
      WHERE type_key='processing.orphaned_delivery_held' AND payload->'current'->>'processingId'=$1`,
      [seed.processingId],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]['payload']).toMatchObject({
      actorDatabaseRole: 'agentdb_coordinator',
      previous: { state: 'processing' },
      current: { state: 'review_required' },
      previousAttempt: { attemptId: seed.attemptId, lifecycle: 'active' },
      previousWork: { lifecycle: 'claimed' },
      previousRun: { lifecycle: 'running' },
    });
    expect((await hold(stack, seed, key)).rows).toEqual(result.rows);
    await expect(hold(stack, seed, key, { reasonCode: 'changed_reason' })).rejects.toMatchObject({
      message: 'idempotency_conflict',
    });
    const count = await stack.ownerQuery(
      `SELECT count(*)::int AS n FROM core.events
      WHERE type_key='processing.orphaned_delivery_held' AND payload->'current'->>'processingId'=$1`,
      [seed.processingId],
    );
    expect(count.rows[0]['n']).toBe(1);
  });

  it.each([
    ['expectedVersion', 999, 'version_conflict'],
    ['expectedAttemptVersion', 999, 'invalid_transition'],
    ['attemptId', randomUUID(), 'invalid_transition'],
    ['dispatchId', randomUUID(), 'invalid_transition'],
    ['jobId', randomUUID(), 'invalid_transition'],
    ['installationId', randomUUID(), 'invalid_transition'],
    ['deliveryGeneration', 999, 'invalid_transition'],
    ['reasonCode', 'invalid reason', 'validation_failed'],
  ])('refuses changed %s without changing a projection', async (field, value, code) => {
    const seed = seeds[1]!;
    const before = await state(stack, seed);
    await expect(hold(stack, seed, randomUUID(), { [field]: value })).rejects.toMatchObject({
      message: code,
    });
    expect(await state(stack, seed)).toEqual(before);
  });

  it('refuses a reappeared exact queue job in any state', async () => {
    const seed = seeds[2]!;
    await restoreJob(stack, seed);
    await expect(hold(stack, seed)).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'missing exact delivery required',
    });
    await stack.queueFixtureQuery('DELETE FROM pgboss.job WHERE id=$1', [seed.request['jobId']]);
  });

  it('preserves freeze and requires the old pool membership to stay inactive', async () => {
    const seed = seeds[1]!;
    await stack.ownerQuery(
      "UPDATE core.recovery_state SET mode='freeze' WHERE state_key='singleton'",
    );
    try {
      await expect(hold(stack, seed)).rejects.toMatchObject({ message: 'permission_denied' });
    } finally {
      await stack.ownerQuery(
        "UPDATE core.recovery_state SET mode='active' WHERE state_key='singleton'",
      );
    }
    await stack.ownerQuery("UPDATE core.pool_workers SET status='active' WHERE pool_id=$1", [
      seed.poolId,
    ]);
    try {
      await expect(hold(stack, seed)).rejects.toMatchObject({ message: 'invalid_transition' });
    } finally {
      await stack.ownerQuery("UPDATE core.pool_workers SET status='disabled' WHERE pool_id=$1", [
        seed.poolId,
      ]);
    }
  });

  it.each(['pool_worker', 'queue_job'])(
    'fails closed while a %s can change or reappear',
    async (kind) => {
      const seed = seeds[1]!;
      const client = new pg.Client({
        ...stack.apiConnection,
        user: kind === 'queue_job' ? 'agentdb_coordinator' : 'agentdb_migrator',
      });
      await client.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          kind === 'queue_job'
            ? 'SET LOCAL ROLE agentdb_queue_coordinator'
            : 'SET LOCAL ROLE agentdb_owner',
        );
        if (kind === 'queue_job')
          await client.query(
            'INSERT INTO pgboss.job SELECT * FROM jsonb_populate_record(NULL::pgboss.job,$1::jsonb)',
            [seed.job],
          );
        else
          await client.query("UPDATE core.pool_workers SET status='active' WHERE pool_id=$1", [
            seed.poolId,
          ]);
        await expect(hold(stack, seed)).rejects.toMatchObject({
          message: 'version_conflict',
          detail: 'orphan recovery state changing',
        });
      } finally {
        await client.query('ROLLBACK');
        await client.end();
      }
    },
  );

  it('serializes same-key replay and different-key requests at one original version', async () => {
    const key = randomUUID();
    const same = await Promise.all([hold(stack, seeds[3]!, key), hold(stack, seeds[3]!, key)]);
    expect(same[0]!.rows).toEqual(same[1]!.rows);
    const different = await Promise.allSettled([hold(stack, seeds[4]!), hold(stack, seeds[4]!)]);
    expect(different.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(different.find((r) => r.status === 'rejected')).toMatchObject({
      reason: { message: 'version_conflict' },
    });
  });

  it('retains an explicit operator principal in the canonical audit', async () => {
    const seed = seeds[5]!;
    await stack.coordinatorQuery(
      `WITH actor AS MATERIALIZED (SELECT core.begin_request('tenant',
      $1::uuid,$2::uuid,gen_random_uuid(),gen_random_uuid(),NULL))
      SELECT core.cmd_hold_orphaned_processing($1::uuid,$3::jsonb,$4) FROM actor`,
      [stack.ids.tenantA, stack.ids.ada, seed.request, randomUUID()],
    );
    const audit = await stack.ownerQuery(
      `SELECT payload->>'actorPrincipalId' AS actor FROM core.events
      WHERE type_key='processing.orphaned_delivery_held' AND payload->'current'->>'processingId'=$1`,
      [seed.processingId],
    );
    expect(audit.rows).toEqual([{ actor: stack.ids.ada }]);
  });

  it('excludes prior accepted intake-review provenance and any old execution action', async () => {
    const reviewed = seeds[6]!;
    await expect(hold(stack, reviewed)).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'orphan action or review history',
    });
    const acted = seeds[7]!;
    const actionId = randomUUID();
    await stack.ownerQuery(
      "INSERT INTO core.objects(tenant_id,object_id,type_key,type_version) VALUES($1,$2,'action',1)",
      [stack.ids.tenantA, actionId],
    );
    await stack.ownerQuery(
      `INSERT INTO core.actions(tenant_id,action_id,lifecycle,provider,credential_account,
      operation,idempotency_key,principal_id,input_sha256,execution_id)
      VALUES($1,$2,'failed','lexware','fixture','voucher_ingestion',$2::uuid::text,$3,sha256('fixture'::bytea),$4)`,
      [stack.ids.tenantA, actionId, stack.ids.ada, acted.executionId],
    );
    await expect(hold(stack, acted)).rejects.toMatchObject({
      message: 'invalid_transition',
      detail: 'orphan action or review history',
    });
  });

  it('keeps the operation private even if an API execution grant is accidentally added', async () => {
    const signature = 'core.cmd_hold_orphaned_processing(uuid,jsonb,text)';
    const grants = await stack.ownerQuery(
      `SELECT has_function_privilege('agentdb_api',$1,'EXECUTE') AS api,
      has_function_privilege('agentdb_queue_api',$1,'EXECUTE') AS queue,
      has_function_privilege('agentdb_coordinator',$1,'EXECUTE') AS host`,
      [signature],
    );
    expect(grants.rows[0]).toEqual({ api: false, queue: false, host: true });
    await stack.ownerQuery(
      'GRANT EXECUTE ON FUNCTION core.cmd_hold_orphaned_processing(uuid,jsonb,text) TO agentdb_api',
    );
    const client = new pg.Client(stack.apiConnection);
    await client.connect();
    try {
      await expect(
        client.query('SELECT core.cmd_hold_orphaned_processing($1,$2,$3)', [
          stack.ids.tenantA,
          seeds[1]!.request,
          randomUUID(),
        ]),
      ).rejects.toMatchObject({ message: 'permission_denied' });
    } finally {
      await client.end();
      await stack.ownerQuery(
        'REVOKE EXECUTE ON FUNCTION core.cmd_hold_orphaned_processing(uuid,jsonb,text) FROM agentdb_api',
      );
    }
  });

  it('explains the missing delivery while preserving every existing reason', async () => {
    const reason =
      await stack.ownerQuery(`SELECT core.attention_reason('queue_delivery_missing') AS reason,
      core.attention_reason('review_required')=core.attention_reason_before_orphan_hold('review_required') AS preserved`);
    expect(reason.rows[0]).toEqual({
      preserved: true,
      reason: {
        code: 'queue_delivery_missing',
        human_reason:
          'The agent lost the task needed to continue this invoice. Processing has been stopped for review.',
      },
    });
  });
});
