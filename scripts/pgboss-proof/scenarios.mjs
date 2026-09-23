import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fencedDelivery, queueName, transaction } from './context.mjs';

async function enqueueWithReceipt(ctx, businessKey, commit) {
  return transaction(
    ctx,
    'agentdb_queue_api',
    async (client, db) => {
      await client.query('SELECT core.p0_record($1, $2)', [businessKey, 'admitted']);
      return ctx.boss.send(queueName, { businessKey }, { db, retryLimit: 1, expireInSeconds: 1 });
    },
    commit,
  );
}

async function proveAdmission(ctx) {
  const businessKey = randomUUID();
  const rolledBack = await enqueueWithReceipt(ctx, businessKey, false);
  assert.ok(rolledBack);
  const { rows: receiptsBefore } = await ctx.adminClient.query(
    'SELECT count(*)::int AS n FROM core.p0_receipts',
  );
  const { rows: jobsBefore } = await ctx.adminClient.query(
    'SELECT count(*)::int AS n FROM pgboss.job WHERE id = $1',
    [rolledBack],
  );
  assert.equal(receiptsBefore[0].n, 0);
  assert.equal(jobsBefore[0].n, 0);
  const committed = await enqueueWithReceipt(ctx, businessKey, true);
  assert.ok(committed);
  const { rows: receiptsAfter } = await ctx.adminClient.query(
    'SELECT outcome FROM core.p0_receipts WHERE id = $1',
    [businessKey],
  );
  const { rows: jobsAfter } = await ctx.adminClient.query(
    'SELECT state FROM pgboss.job WHERE id = $1',
    [committed],
  );
  assert.equal(receiptsAfter[0].outcome, 'admitted');
  assert.equal(jobsAfter[0].state, 'created');
  return committed;
}

async function rejectOldOperations(ctx, delivery, extra) {
  for (const operation of ['touch', 'complete', 'fail']) {
    assert.equal((await fencedDelivery(ctx, delivery, operation, extra)).accepted, false);
  }
}

async function proveExpiredDelivery(ctx, jobId) {
  const [old] = await ctx.boss.fetch(queueName, { includeMetadata: true });
  assert.equal(old.id, jobId);
  await new Promise((resolve) => setTimeout(resolve, 1200));
  const deniedEvidenceId = randomUUID();
  let deniedWrites = 0;
  const forbiddenEvidence = async (client) => {
    deniedWrites += 1;
    await client.query('SELECT core.p0_record($1, $2)', [deniedEvidenceId, 'evidence']);
  };
  await rejectOldOperations(ctx, old, forbiddenEvidence);
  await ctx.boss.supervise(queueName);
  const [current] = await ctx.boss.fetch(queueName, { includeMetadata: true });
  assert.equal(current.id, old.id);
  assert.equal(current.retryCount, old.retryCount + 1);
  await rejectOldOperations(ctx, old, forbiddenEvidence);
  assert.equal(deniedWrites, 0);
  const { rows: denied } = await ctx.adminClient.query(
    'SELECT count(*)::int AS n FROM core.p0_receipts WHERE id = $1',
    [deniedEvidenceId],
  );
  assert.equal(denied[0].n, 0);
  const native = await ctx.boss.touch(queueName, old.id);
  assert.equal(native.affected, 1); // id-only mutator can touch the new delivery
  return { current, nativeIdOnlyTouchAffected: native.affected };
}

async function proveSettlement(ctx, current) {
  const businessKey = randomUUID();
  const rolledBack = await transaction(
    ctx,
    'agentdb_queue_api',
    async (client, db) => {
      await client.query('SELECT core.p0_record($1, $2)', [businessKey, 'settled']);
      return ctx.boss.complete(queueName, current.id, { proof: true }, { db });
    },
    false,
  );
  assert.equal(rolledBack.affected, 1);
  const { rows: active } = await ctx.adminClient.query(
    'SELECT state FROM pgboss.job WHERE id = $1',
    [current.id],
  );
  const { rows: absent } = await ctx.adminClient.query(
    'SELECT count(*)::int AS n FROM core.p0_receipts WHERE id = $1',
    [businessKey],
  );
  assert.equal(active[0].state, 'active');
  assert.equal(absent[0].n, 0);
  const committed = await fencedDelivery(ctx, current, 'complete', (client) =>
    client.query('SELECT core.p0_record($1, $2)', [businessKey, 'settled']),
  );
  assert.equal(committed.accepted, true);
  const { rows: settled } = await ctx.adminClient.query(
    'SELECT state FROM pgboss.job WHERE id = $1',
    [current.id],
  );
  const { rows: saved } = await ctx.adminClient.query(
    'SELECT outcome FROM core.p0_receipts WHERE id = $1',
    [businessKey],
  );
  assert.equal(settled[0].state, 'completed');
  assert.equal(saved[0].outcome, 'settled');
}

async function proveTouchAndFail(ctx) {
  const jobId = await ctx.boss.send(
    queueName,
    { proof: 'fail' },
    { retryLimit: 1, retryDelay: 3600, expireInSeconds: 10 },
  );
  const [delivery] = await ctx.boss.fetch(queueName, { includeMetadata: true });
  assert.equal(delivery.id, jobId);
  assert.equal((await fencedDelivery(ctx, delivery, 'touch')).affected, 1);
  assert.equal((await fencedDelivery(ctx, delivery, 'fail')).affected, 1);
  const { rows } = await ctx.adminClient.query('SELECT state FROM pgboss.job WHERE id = $1', [
    jobId,
  ]);
  assert.equal(rows[0].state, 'retry');
}

async function proveCancel(ctx) {
  const jobId = await ctx.boss.send(queueName, { proof: 'cancel' });
  const rolledBack = await transaction(
    ctx,
    'agentdb_queue_api',
    async (_client, db) => ctx.boss.cancel(queueName, jobId, { db }),
    false,
  );
  assert.equal(rolledBack.affected, 1);
  const { rows: before } = await ctx.adminClient.query(
    'SELECT state FROM pgboss.job WHERE id = $1',
    [jobId],
  );
  assert.equal(before[0].state, 'created');
  const committed = await transaction(ctx, 'agentdb_queue_api', async (_client, db) =>
    ctx.boss.cancel(queueName, jobId, { db }),
  );
  assert.equal(committed.affected, 1);
  const { rows: after } = await ctx.adminClient.query(
    'SELECT state FROM pgboss.job WHERE id = $1',
    [jobId],
  );
  assert.equal(after[0].state, 'cancelled');
}

async function proveDeadlineCrossing(ctx) {
  const businessKey = randomUUID();
  const jobId = await ctx.boss.send(
    queueName,
    { proof: 'deadline-crossing' },
    { expireInSeconds: 1 },
  );
  const [delivery] = await ctx.boss.fetch(queueName, { includeMetadata: true });
  assert.equal(delivery.id, jobId);
  const crossed = await fencedDelivery(ctx, delivery, 'complete', async (client) => {
    await client.query('SELECT core.p0_record($1, $2)', [businessKey, 'should-rollback']);
    await client.query('SELECT pg_sleep(1.2)');
  });
  assert.equal(crossed.accepted, false);
  const { rows: job } = await ctx.adminClient.query('SELECT state FROM pgboss.job WHERE id = $1', [
    jobId,
  ]);
  const { rows: receipt } = await ctx.adminClient.query(
    'SELECT count(*)::int AS n FROM core.p0_receipts WHERE id = $1',
    [businessKey],
  );
  assert.equal(job[0].state, 'active');
  assert.equal(receipt[0].n, 0);
  const cancelled = await ctx.boss.cancel(queueName, jobId);
  assert.equal(cancelled.affected, 1);
}

async function proveHeartbeatLapse(ctx) {
  const jobId = await ctx.boss.send(
    queueName,
    { proof: 'heartbeat' },
    { retryLimit: 1, retryDelay: 0, expireInSeconds: 60, heartbeatSeconds: 10 },
  );
  const [old] = await ctx.boss.fetch(queueName, { includeMetadata: true });
  assert.equal(old.id, jobId);
  assert.equal(old.heartbeatSeconds, 10);
  await new Promise((resolve) => setTimeout(resolve, 10_500));
  await rejectOldOperations(ctx, old, async () => {
    throw new Error('stale evidence accepted');
  });
  await ctx.boss.supervise(queueName);
  const [current] = await ctx.boss.fetch(queueName, { includeMetadata: true });
  assert.equal(current.id, old.id);
  assert.equal(current.retryCount, old.retryCount + 1);
  await rejectOldOperations(ctx, old, async () => {
    throw new Error('stale evidence accepted');
  });
  assert.equal((await fencedDelivery(ctx, current, 'complete')).accepted, true);
}

export async function runProofScenarios(ctx) {
  const jobId = await proveAdmission(ctx);
  const { current, nativeIdOnlyTouchAffected } = await proveExpiredDelivery(ctx, jobId);
  await proveSettlement(ctx, current);
  await proveTouchAndFail(ctx);
  await proveCancel(ctx);
  await proveDeadlineCrossing(ctx);
  await proveHeartbeatLapse(ctx);
  return {
    atomicEnqueue: true,
    atomicSettlement: true,
    staleBeforeSupervisionRejected: true,
    staleAfterRedeliveryRejected: true,
    staleBusinessWriteRejected: true,
    transactionalTouchFailCancel: true,
    deadlineCrossingRolledBack: true,
    heartbeatLapseRejected: true,
    nativeIdOnlyTouchAffected,
    deliveryIdentity: 'jobId + retryCount',
  };
}
