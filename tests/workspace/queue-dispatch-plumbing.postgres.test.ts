import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { createCoordinatorCommandPort } from '../../packages/database/src/index.ts';
import { createCommandPort } from '../../packages/database/src/commands/dispatch.ts';
import { bindNewQueueDispatches } from '../../packages/database/src/queue-delivery/bind-new.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { createCoordinator } from '../../services/coordinator/src/main.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

function codeOf(error: unknown): string {
  const record = error as { code?: unknown; message?: unknown };
  return `${String(record.code ?? '')} ${String(record.message ?? '')}`;
}

async function rejection(work: () => Promise<unknown>): Promise<string> {
  try {
    await work();
  } catch (error) {
    return codeOf(error);
  }
  throw new Error('expected a refusal');
}

it('binds new queue work, serves the review queue and runs the coordinator sweeps on PostgreSQL 17', async () => {
  const stack = await startQueryWaitStack({
    project: 'queue-plumbing-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  const connection = stack.apiConnection;
  const queuePool = new pg.Pool({ ...connection, user: 'agentdb_queue_api', max: 2 });
  const coordinatorPool = new pg.Pool({ ...connection, user: 'agentdb_coordinator', max: 2 });
  const apiPool = new pg.Pool({ ...connection, user: 'agentdb_api', max: 1 });
  const adapters = createPgBossAdapters({
    host: String(connection.host),
    port: Number(connection.port),
    user: 'agentdb_queue_coordinator',
    password: String(connection.password),
    database: String(connection.database),
  });
  const queue = adapters.createTransactionalApiQueue();
  try {
    const { tenantA, tenantB, ada, bev, installationA } = stack.ids;
    const tenant = (tenantId: string, principalId: string) => ({
      scope: 'tenant' as const,
      tenantId,
      principalId,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    });

    // 1. bindNewQueueDispatches binds the work an admission command inserted in the same
    //    queue transaction: targets, fair priority, pg-boss send and bind.
    const { dispatchId, bound } = await withQueueTransaction(
      queuePool,
      tenant(tenantA!, ada!),
      async ({ client }) => {
        await client.query('SELECT set_config($1,$2,true)', [
          'agentdb.queue_transaction_nonce',
          randomUUID(),
        ]);
        const accepted = (await createCommandPort(client).execute({
          name: 'queries.accept',
          input: {
            installationId: installationA,
            inputText: 'plumbing',
            idempotencyKey: randomUUID(),
          },
        })) as Record<string, unknown>;
        return {
          dispatchId: String(accepted['dispatchId']),
          bound: await bindNewQueueDispatches(client, queue, 'agentdb_queue_api'),
        };
      },
    );
    expect(bound).toBe(1);
    const binding = await stack.ownerQuery(
      `SELECT i.lifecycle,j.state,j.priority,j.retry_limit,j.data->>'dispatchId' AS dispatch,
          j.data->>'businessKey' AS business_key
         FROM core.work_items i JOIN pgboss.job j ON j.id=i.job_id AND j.name=i.queue_name
        WHERE i.tenant_id=$1 AND i.work_item_id=$2`,
      [tenantA, dispatchId],
    );
    expect(binding.rows).toHaveLength(1);
    expect(binding.rows[0]).toMatchObject({
      lifecycle: 'queued',
      state: 'created',
      retry_limit: 4,
      dispatch: dispatchId,
      business_key: `work:${dispatchId}`,
    });
    expect(Number(binding.rows[0]['priority'])).toBeLessThan(0);

    // The same entry point outside a queue transaction is refused, and a later queue
    // transaction finds no new work of its own to bind.
    expect(
      await rejection(() =>
        withQueueTransaction(queuePool, tenant(tenantA!, ada!), ({ client }) =>
          bindNewQueueDispatches(client, queue, 'agentdb_queue_api'),
        ),
      ),
    ).toMatch(/permission_denied/);
    expect(
      await withQueueTransaction(queuePool, tenant(tenantB!, bev!), async ({ client }) => {
        await client.query('SELECT set_config($1,$2,true)', [
          'agentdb.queue_transaction_nonce',
          randomUUID(),
        ]);
        return bindNewQueueDispatches(client, queue, 'agentdb_queue_api');
      }),
    ).toBe(0);
    // A coordinator producer transaction (no request scope, coordinator queue role) reaches
    // the same readers, as in createCoordinatorCommandPort's transactional producer port.
    const producer = await coordinatorPool.connect();
    try {
      await producer.query('BEGIN');
      await producer.query('SELECT set_config($1,$2,true)', [
        'agentdb.queue_transaction_nonce',
        randomUUID(),
      ]);
      expect(await bindNewQueueDispatches(producer, queue, 'agentdb_queue_coordinator')).toBe(0);
      await producer.query('COMMIT');
    } finally {
      producer.release();
    }

    // 2. Every delivery of the bound job expires; pg-boss fails the job at its retry limit.
    for (let delivery = 0; delivery < 5; delivery += 1) {
      const claimed = await stack.withOnlyFixtureDispatch(dispatchId, () =>
        stack.post(
          '/v1/worker/claims',
          { poolId: stack.ids.pool },
          stack.worker('worker-1', randomUUID()),
        ),
      );
      expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
      const { attemptId } = parseClaimResource(claimed.body);
      await stack.expireFixtureAttempt(attemptId);
      await stack.ownerQuery(
        `UPDATE core.work_attempts SET lease_expires_at=clock_timestamp()-interval '1 second'
          WHERE tenant_id=$1 AND attempt_id=$2 AND lifecycle='active'`,
        [tenantA, attemptId],
      );
    }
    const failed = await stack.ownerQuery(
      `SELECT j.state,i.lifecycle FROM core.work_items i JOIN pgboss.job j ON j.id=i.job_id
        WHERE i.tenant_id=$1 AND i.work_item_id=$2`,
      [tenantA, dispatchId],
    );
    expect(failed.rows[0]).toMatchObject({ state: 'failed', lifecycle: 'claimed' });

    // 3. The production failed-work maintenance handler projects it (and runs the dead
    //    action sweep, which finds no queue-bound action attempt on this schema).
    await stack.projectFailedFixtureJobs();
    const dead = await stack.ownerQuery(
      `SELECT i.lifecycle,i.settlement_kind,r.lifecycle AS run,
          (SELECT count(*)::int FROM core.work_attempts a WHERE a.tenant_id=i.tenant_id
            AND a.work_item_id=i.work_item_id AND a.lifecycle='active') AS active,
          (SELECT array_agg(e.event_type ORDER BY e.seq) FROM core.events e
            WHERE e.tenant_id=i.tenant_id AND e.work_item_id=i.work_item_id) AS events
         FROM core.work_items i JOIN core.runs r USING(tenant_id,run_id)
        WHERE i.tenant_id=$1 AND i.work_item_id=$2`,
      [tenantA, dispatchId],
    );
    expect(dead.rows[0]).toMatchObject({
      lifecycle: 'dead',
      settlement_kind: 'exhausted',
      run: 'failed',
      active: 0,
      events: ['attempt.expired', 'work.dead', 'run.failed'],
    });
    const coordinatorCommands = createCoordinatorCommandPort(coordinatorPool);
    expect(
      await coordinatorCommands.execute({
        name: 'coordinator.queue.project_failed',
        input: { limit: 20 },
        fence: 'queue',
      }),
    ).toEqual([]);
    expect(
      await coordinatorCommands.execute({
        name: 'coordinator.actions.release_dead',
        input: { limit: 20 },
        fence: 'queue',
      }),
    ).toEqual([]);

    // 4. Orphaned upload leases: the coordinator claims an expired upload exactly once.
    const upload = await stack.post(
      '/v1/artifact-uploads',
      { mediaType: 'text/plain', classification: 'internal', byteLength: 4 },
      stack.ada(randomUUID()),
    );
    expect(upload.status, JSON.stringify(upload.body)).toBe(201);
    const deleted: Array<{ handle: string; retentionClaimId: string; auditId: string }> = [];
    const coordinator = createCoordinator({
      commands: coordinatorCommands,
      queue: adapters.createCoordinatorQueue(),
      artifacts: {
        capability: 'coordinator-artifact-retention',
        deleteClaimed: async (claim) => {
          deleted.push(claim);
        },
        reconcile: async () => undefined,
        deleteTenantPrefix: async () => ({ deleted: 0 }),
      },
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    expect(await coordinator.cleanupOrphans()).toBe(0);
    await stack.ownerQuery("SELECT core.set_test_clock(clock_timestamp()+interval '16 minutes')");
    try {
      expect(await coordinator.cleanupOrphans()).toBe(1);
      expect(await coordinator.cleanupOrphans()).toBe(0);
    } finally {
      await stack.ownerQuery('SELECT core.set_test_clock(NULL)');
    }
    expect(deleted).toHaveLength(1);
    expect(deleted[0]!.handle).toBe(String(upload.body['handle']));
    const retired = await stack.ownerQuery(
      `SELECT a.status,a.metadata->>'retentionClaimId' AS claim,e.event_type
         FROM core.artifacts a JOIN core.events e ON e.tenant_id=a.tenant_id
           AND e.event_id=(a.metadata->>'auditId')::uuid
        WHERE a.tenant_id=$1 AND a.artifact_id=$2`,
      [tenantA, upload.body['uploadId']],
    );
    expect(retired.rows[0]).toEqual({
      status: 'deleted',
      claim: deleted[0]!.retentionClaimId,
      event_type: 'artifact.orphan.claimed',
    });

    // The maintenance sweeps are coordinator-only.
    for (const sql of [
      'SELECT core.queue_project_failed_jobs(1)',
      'SELECT core.queue_release_dead_action_attempts(1)',
      'SELECT core.cmd_claim_orphan_artifacts(1)',
    ]) {
      expect(await rejection(() => apiPool.query(sql))).toMatch(/42501 permission denied/);
    }

    // 5. Action review queue: the approver of tenant A has an empty queue; a principal
    //    without action.approve and the other tenant are refused.
    const claimReview = (headers: Record<string, string>) =>
      stack.post('/v1/action-reviews/claims', {}, headers);
    const empty = await claimReview(stack.approver(randomUUID()));
    expect(empty.status, JSON.stringify(empty.body)).toBe(204);
    for (const headers of [stack.ada(randomUUID()), stack.bev(randomUUID())]) {
      const denied = await claimReview(headers);
      expect(denied.status, JSON.stringify(denied.body)).toBe(403);
      expect(denied.body['code']).toBe('permission_denied');
    }
    const decision = (headers: Record<string, string>) =>
      stack.post(
        `/v1/action-reviews/${randomUUID()}/decision`,
        { deliveryGeneration: 0, decision: 'approve' },
        headers,
      );
    const unknownJob = await decision(stack.approver(randomUUID()));
    // No delivery of that job was fetched: the replay lookup finds no receipt and the
    // decision is refused before any action changes.
    expect(unknownJob.body['code'], JSON.stringify(unknownJob.body)).toBe('stale_attempt');
    const deniedDecision = await decision(stack.ada(randomUUID()));
    expect(deniedDecision.status, JSON.stringify(deniedDecision.body)).toBe(403);
  } finally {
    await adapters.stop().catch(() => undefined);
    await Promise.all([queuePool.end(), coordinatorPool.end(), apiPool.end()]).catch(
      () => undefined,
    );
    await stack.stop();
  }
}, 600_000);
