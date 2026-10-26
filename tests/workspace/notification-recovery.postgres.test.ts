import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createHeldNotification,
  projectReview,
  resolveNotification,
  settleDelivered,
  startNotificationRecoveryFixture,
  type RecoveryFixture,
} from './notification-recovery.helpers.ts';

let f: RecoveryFixture;
describe('administrator recovery of proven never-dispatched notifications', () => {
  beforeAll(async () => {
    f = await startNotificationRecoveryFixture();
  }, 240000);
  afterAll(async () => {
    await f?.stack.stop();
  }, 120000);
  it('preserves the same action and input, binds one fresh dispatch, and replays the committed receipt', async () => {
    const { stack } = f;
    const held = await createHeldNotification(f);
    expect((await resolveNotification(stack, held.actionId, randomUUID(), 2, true)).status).toBe(
      403,
    );
    expect((await resolveNotification(stack, held.actionId, randomUUID(), 1)).status).toBe(409);
    await stack.ownerQuery(
      "UPDATE core.recovery_state SET mode='freeze' WHERE state_key='singleton'",
    );
    try {
      expect((await resolveNotification(stack, held.actionId)).status).toBe(503);
    } finally {
      await stack.ownerQuery(
        "UPDATE core.recovery_state SET mode='active' WHERE state_key='singleton'",
      );
    }
    const key = randomUUID();
    const responses = await Promise.all([
      resolveNotification(stack, held.actionId, key),
      resolveNotification(stack, held.actionId, key),
    ]);
    expect(responses[0]!.status, JSON.stringify(responses[0]!.body)).toBe(200);
    expect(responses[1]).toEqual(responses[0]);
    expect(responses[0]!.body).toMatchObject({
      actionId: held.actionId,
      lifecycle: 'retry_authorized',
      version: 3,
    });
    const proof = await stack.ownerQuery(
      `SELECT a.input_artifact_id,encode(a.input_sha256,'hex') AS sha,a.input_attachments,
      a.idempotency_key,a.principal_id,a.review_reason,
      (SELECT count(*)::int FROM core.action_attempts t WHERE t.action_id=a.action_id) AS attempts,
      (SELECT count(*)::int FROM core.action_queue_jobs q WHERE q.action_id=a.action_id AND q.kind='dispatch') AS dispatch_jobs,
      (SELECT count(*)::int FROM core.action_queue_jobs q WHERE q.action_id=a.action_id AND q.kind='reconcile') AS reconcile_jobs
      FROM core.actions a WHERE a.action_id=$1`,
      [held.actionId],
    );
    expect(proof.rows[0]).toMatchObject({
      input_artifact_id: f.manifest.artifactId,
      sha: f.manifest.sha256,
      input_attachments: [f.attachment],
      principal_id: stack.ids.cam,
      review_reason: null,
      attempts: 0,
      dispatch_jobs: 2,
      reconcile_jobs: 0,
    });
    const audit = await stack.ownerQuery(
      "SELECT payload FROM core.events WHERE type_key='action.retry_authorized' AND payload->>'actionId'=$1",
      [held.actionId],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].payload).toMatchObject({
      reason: 'authorized_never_dispatched_notification',
      priorVersion: 2,
      priorAttemptCount: 0,
    });
    const claim = await stack.actionQueue!.claim('dispatch');
    expect(claim?.actionId).toBe(held.actionId);
    expect(claim?.generation).toBe(1);
    expect(claim?.inputSha256).toBe(f.manifest.sha256);
    const authority = await stack.get('/v1/provider-dispatches/' + claim!.attemptId, {
      authorization: 'Bearer ' + claim!.dispatchToken,
      'x-agentdb-correlation-id': randomUUID(),
    });
    expect(authority.status, JSON.stringify(authority.body)).toBe(200);
    await settleDelivered(stack, claim!);
    expect(await resolveNotification(stack, held.actionId, key)).toEqual(responses[0]);
  });
  it('serializes different operator requests at the original version', async () => {
    const { stack } = f;
    const held = await createHeldNotification(f);
    const responses = await Promise.all([
      resolveNotification(stack, held.actionId),
      resolveNotification(stack, held.actionId),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const claim = await stack.actionQueue!.claim('dispatch');
    expect(claim?.actionId).toBe(held.actionId);
    await settleDelivered(stack, claim!);
  });
  it('keeps a previous unknown provider attempt on status-only reconciliation', async () => {
    const { stack } = f;
    const held = await createHeldNotification(f);
    await resolveNotification(stack, held.actionId);
    const dispatch = await stack.actionQueue!.claim('dispatch');
    expect(dispatch?.actionId).toBe(held.actionId);
    await stack.actionQueue!.settle(dispatch!, 'dispatch', 'unknown');
    await projectReview(stack, held.actionId, 'queue_defer_exhausted');
    const before = await stack.get('/v1/actions/' + held.actionId, stack.cam(randomUUID()));
    const result = await resolveNotification(
      stack,
      held.actionId,
      randomUUID(),
      Number(before.body['version']),
    );
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(result.body['lifecycle']).toBe('reconciliation_required');
    const counts = await stack.ownerQuery(
      "SELECT count(*)::int AS n FROM core.action_attempts WHERE action_id=$1 AND kind='dispatch'",
      [held.actionId],
    );
    expect(counts.rows[0].n).toBe(1);
    expect(await stack.actionQueue!.claim('dispatch')).toBeUndefined();
  });
  it('keeps zero-attempt financial actions on the existing reconciliation path', async () => {
    const { stack } = f;
    const created = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'financial',
        operation: 'succeed',
        idempotencyKey: randomUUID(),
        inputSha256: 'a'.repeat(64),
      },
      stack.ada(randomUUID()),
    );
    expect(created.status).toBe(201);
    await projectReview(stack, String(created.body['actionId']), 'queue_defer_exhausted');
    const result = await resolveNotification(stack, String(created.body['actionId']));
    expect(result.status).toBe(200);
    expect(result.body['lifecycle']).toBe('reconciliation_required');
  });
  it('rejects revoked source authority and unsafe delivery evidence without changing the hold', async () => {
    const { stack } = f;
    const held = await createHeldNotification(f);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='operational.attention.read'",
      [stack.ids.tenantA, stack.ids.cam],
    );
    expect((await resolveNotification(stack, held.actionId)).status).toBe(403);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability='operational.attention.read'",
      [stack.ids.tenantA, stack.ids.cam],
    );
    await stack.ownerQuery('UPDATE core.actions SET requires_approval=true WHERE action_id=$1', [
      held.actionId,
    ]);
    expect((await resolveNotification(stack, held.actionId)).status).toBe(409);
    await stack.ownerQuery('UPDATE core.actions SET requires_approval=false WHERE action_id=$1', [
      held.actionId,
    ]);
    await stack.ownerQuery(
      "UPDATE pgboss.job j SET state='active' FROM core.action_queue_jobs q WHERE q.action_id=$1 AND q.pgboss_job_id=j.id",
      [held.actionId],
    );
    expect((await resolveNotification(stack, held.actionId)).status).toBe(409);
    const read = await stack.get('/v1/actions/' + held.actionId, stack.cam(randomUUID()));
    expect(read.body).toMatchObject({ lifecycle: 'review_required', version: 2 });
  });
  it('does not infer no-dispatch from a missing exhausted job or revoked send authority', async () => {
    const { stack } = f;
    const missing = await createHeldNotification(f);
    const original = await stack.ownerQuery(
      'SELECT pgboss_job_id FROM core.action_queue_jobs WHERE action_id=$1',
      [missing.actionId],
    );
    await stack.queueFixtureQuery('DELETE FROM pgboss.job WHERE id=$1', [
      original.rows[0].pgboss_job_id,
    ]);
    expect((await resolveNotification(stack, missing.actionId)).status).toBe(409);
    const revoked = await createHeldNotification(f);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=core.now() WHERE tenant_id=$1 AND principal_id=$2 AND capability='notification.send' AND scope->>'credentialAccount'=$3",
      [stack.ids.tenantA, stack.ids.cam, revoked.account],
    );
    expect((await resolveNotification(stack, revoked.actionId)).status).toBe(403);
  });
  it('preserves resource quarantine and approval-review fences', async () => {
    const { stack } = f;
    const held = await createHeldNotification(f);
    const owners = await stack.ownerQuery(
      'SELECT resource_key FROM core.provider_resource_ownership ORDER BY resource_key LIMIT 1',
    );
    expect(owners.rows).toHaveLength(1);
    await stack.ownerQuery(
      "UPDATE core.provider_account_resources SET resource_key=$3 WHERE tenant_id=$1 AND provider='microsoft-teams' AND credential_account=$2",
      [stack.ids.tenantA, held.account, owners.rows[0].resource_key],
    );
    expect((await resolveNotification(stack, held.actionId)).status).toBe(409);
    await stack.ownerQuery(
      "UPDATE core.actions SET review_reason='approval_ignored' WHERE action_id=$1",
      [held.actionId],
    );
    expect((await resolveNotification(stack, held.actionId)).status).toBe(409);
    expect(
      (
        await stack.ownerQuery(
          'SELECT resource_key FROM core.provider_resource_ownership ORDER BY resource_key LIMIT 1',
        )
      ).rows,
    ).toEqual(owners.rows);
  });
  it('treats even a prior reconciliation attempt as potentially external and never dispatches', async () => {
    const { stack } = f;
    const held = await createHeldNotification(f);
    await stack.ownerQuery(
      "INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,kind,generation,lifecycle,outcome,completed_at) VALUES($1,gen_random_uuid(),$2,'reconciliation',1,'failed','unknown',core.now())",
      [stack.ids.tenantA, held.actionId],
    );
    const result = await resolveNotification(stack, held.actionId);
    expect(result.status).toBe(200);
    expect(result.body['lifecycle']).toBe('reconciliation_required');
    const jobs = await stack.ownerQuery(
      "SELECT count(*)::int AS n FROM core.action_queue_jobs WHERE action_id=$1 AND kind='dispatch'",
      [held.actionId],
    );
    expect(jobs.rows[0].n).toBe(1);
  });
});
