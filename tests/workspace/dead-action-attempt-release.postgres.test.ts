import './existing-postgres.setup.ts';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PgBoss } from '../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js';
import type { CoordinatorActionClaim } from '../../packages/application/src/index.ts';
import {
  finalizeArtifactViaApi,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

// Incident 2-9 Dec 2026: a reconciliation attempt stayed active after its
// agentdb.action.reconcile job failed at its last retry ("job timed out"). Its
// provider-resource lock was never released, every other action on the resource
// was deferred as busy, and the action itself could not start a new attempt.
describe('provider-resource lock of an attempt whose pg-boss job is dead', () => {
  let stack: ClaimMaterializationStack;
  const resource = `teams:dead-attempt:${randomUUID()}`;
  const account = `dead-attempt-${randomUUID()}`;
  let stuck: { actionId: string; claim: CoordinatorActionClaim } | undefined;
  let blockedActionId = '';

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-dead-action-attempt',
      port: 55525,
      adminPort: 18175,
    });
    await stack.coordinatorQuery(
      'SELECT core.cmd_configure_provider_operation($1,$2,$3,$4,$5,$6)',
      ['test', 'notify', true, true, false, 'low'],
    );
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function configure(credentialAccount: string, resourceKey: string) {
    await stack.coordinatorQuery('SELECT core.cmd_configure_provider_resource($1,$2,$3,$4)', [
      stack.ids.tenantA,
      'test',
      credentialAccount,
      resourceKey,
    ]);
  }

  async function prepare(credentialAccount: string): Promise<string> {
    const key = `dead-attempt-${randomUUID()}`;
    const input = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ key, message: 'invoice notification' }),
      `input-${key}`,
      { mediaType: 'application/json' },
    );
    const response = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount,
        operation: 'notify',
        idempotencyKey: key,
        inputSha256: input.sha256,
        inputArtifactId: input.artifactId,
        inputAttachments: [],
      },
      stack.ada(`prepare-${key}`),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return String(response.body['actionId']);
  }

  async function queueJob(actionId: string, kind: 'dispatch' | 'reconcile') {
    const row = await stack.ownerQuery(
      `SELECT q.pgboss_job_id AS id,j.state,j.retry_count,j.retry_limit,j.start_after
         FROM core.action_queue_jobs q JOIN pgboss.job j ON j.id=q.pgboss_job_id
        WHERE q.tenant_id=$1 AND q.action_id=$2 AND q.kind=$3
        ORDER BY q.transition_version DESC LIMIT 1`,
      [stack.ids.tenantA, actionId, kind],
    );
    return row.rows[0] as {
      id: string;
      state: string;
      retry_count: number;
      retry_limit: number;
      start_after: Date;
    };
  }

  // Claim exactly this action's job: other cases' jobs stay deferred meanwhile.
  async function claimOnly(actionId: string, kind: 'dispatch' | 'reconcile') {
    const job = await queueJob(actionId, kind);
    const queueName = `agentdb.action.${kind}`;
    await stack.queueFixtureQuery(
      'UPDATE pgboss.job SET start_after=clock_timestamp() WHERE id=$1',
      [job.id],
    );
    const parked = await stack.queueFixtureQuery(
      `WITH other_jobs AS (
         SELECT id,start_after FROM pgboss.job
          WHERE name=$1 AND id<>$2 AND state IN ('created','retry') FOR UPDATE
       )
       UPDATE pgboss.job j SET start_after=clock_timestamp()+interval '1 day'
         FROM other_jobs o WHERE j.id=o.id RETURNING o.id,o.start_after`,
      [queueName, job.id],
    );
    try {
      return await stack.actionQueue!.claim(kind);
    } finally {
      for (const row of parked.rows)
        await stack.queueFixtureQuery(
          `UPDATE pgboss.job SET start_after=$2 WHERE id=$1 AND state IN ('created','retry')`,
          [row['id'], row['start_after']],
        );
    }
  }

  // Let pg-boss itself expire the active delivery, exactly as its supervisor
  // does in production: retry while retries remain, otherwise failed.
  async function expireDelivery(jobId: string, queueName: string) {
    await stack.queueFixtureQuery(
      `UPDATE pgboss.job SET started_on=clock_timestamp()-interval '3 seconds',
        expire_seconds=1,retry_delay=0 WHERE id=$1 AND state='active'`,
      [jobId],
    );
    await stack.queueFixtureQuery(
      "UPDATE pgboss.queue SET monitor_on=clock_timestamp()-interval '2 minutes' WHERE name=$1",
      [queueName],
    );
    const supervisor = new PgBoss({
      ...stack.apiConnection,
      user: 'agentdb_queue_coordinator',
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    supervisor.on('error', () => undefined);
    await supervisor.start();
    try {
      await supervisor.supervise(queueName);
    } finally {
      await supervisor.stop({ graceful: false, timeout: 1000 });
    }
  }

  async function attempt(attemptId: string) {
    return (
      await stack.ownerQuery(
        'SELECT lifecycle,outcome FROM core.action_attempts WHERE attempt_id=$1',
        [attemptId],
      )
    ).rows[0];
  }

  async function action(actionId: string) {
    return (
      await stack.ownerQuery(
        'SELECT lifecycle,current_attempt_id FROM core.actions WHERE tenant_id=$1 AND action_id=$2',
        [stack.ids.tenantA, actionId],
      )
    ).rows[0];
  }

  async function ownership(resourceKey: string) {
    return (
      await stack.ownerQuery(
        'SELECT action_id,attempt_id,quarantined FROM core.provider_resource_ownership WHERE resource_key=$1',
        [resourceKey],
      )
    ).rows;
  }

  async function claimReconcileDirectly(actionId: string) {
    const results = (await stack.ownerQuery(
      `SELECT set_config('agentdb.action_target_tenant','${stack.ids.tenantA}',true);
       SELECT set_config('agentdb.action_target_id','${actionId}',true);
       SELECT core.cmd_claim_action_reconcile(1) AS claimed;`,
    )) as unknown as Array<{ rows: Array<Record<string, unknown>> }>;
    return results[2]!.rows[0]!['claimed'];
  }

  it('reproduces a lock held by a reconciliation attempt whose job failed at its last retry', async () => {
    await configure(account, resource);
    const actionId = await prepare(account);
    const dispatch = await claimOnly(actionId, 'dispatch');
    expect(dispatch?.actionId).toBe(actionId);
    // The provider call timed out without consuming its authority: unknown.
    await stack.actionQueue!.settle(dispatch!, 'dispatch', 'unknown');
    expect((await action(actionId)).lifecycle).toBe('reconciliation_required');
    const reconcileJob = await queueJob(actionId, 'reconcile');
    expect(reconcileJob).toMatchObject({ state: 'created', retry_count: 0, retry_limit: 2 });

    // Each delivery hangs until pg-boss times it out; each redelivery closes the
    // previous attempt and opens a new one, until the final retry.
    let last: CoordinatorActionClaim | undefined;
    for (let delivery = 0; delivery <= 2; delivery += 1) {
      last = await claimOnly(actionId, 'reconcile');
      expect(last?.jobId).toBe(reconcileJob.id);
      expect(last?.deliveryGeneration).toBe(delivery);
      await expireDelivery(reconcileJob.id, 'agentdb.action.reconcile');
    }
    expect(await queueJob(actionId, 'reconcile')).toMatchObject({
      state: 'failed',
      retry_count: 2,
      retry_limit: 2,
    });
    // Today's behaviour: the final attempt stays active and keeps the lock.
    expect(await attempt(last!.attemptId)).toEqual({ lifecycle: 'active', outcome: null });
    expect(await action(actionId)).toEqual({
      lifecycle: 'reconciliation_required',
      current_attempt_id: last!.attemptId,
    });
    expect(await ownership(resource)).toEqual([
      { action_id: actionId, attempt_id: dispatch!.attemptId, quarantined: false },
    ]);
    // The action cannot start another reconciliation while that attempt is active.
    expect(await claimReconcileDirectly(actionId)).toEqual([]);

    // A second notification on the same Teams resource is deferred as busy.
    blockedActionId = await prepare(account);
    expect(await claimOnly(blockedActionId, 'dispatch')).toBeUndefined();
    expect(await action(blockedActionId)).toMatchObject({ lifecycle: 'prepared' });
    const deferred = await queueJob(blockedActionId, 'dispatch');
    expect(deferred).toMatchObject({ state: 'retry', retry_count: 0 });
    expect(await ownership(resource)).toHaveLength(1);
    stuck = { actionId, claim: last! };
  }, 120_000);
});
