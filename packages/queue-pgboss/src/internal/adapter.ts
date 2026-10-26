import { PgBoss } from 'pg-boss';
import type { QueueSqlExecutor } from '@agentdb/application';
import type { PgBossAdapterFactories, PgBossConnection } from '../types.js';
import { definePgBossAdapterFactories } from '../types.js';

function createBoss(connection: PgBossConnection, coordinator: boolean): PgBoss {
  const boss = new PgBoss({
    ...connection,
    schema: 'pgboss',
    migrate: false,
    createSchema: false,
    supervise: coordinator,
    schedule: coordinator,
  });
  boss.on('error', () => undefined);
  return boss;
}

function asPayload(value: unknown): object {
  if (value !== null && typeof value === 'object') return value;
  return { value };
}

function affected(response: unknown): number {
  if (!response || typeof response !== 'object' || !('affected' in response)) {
    throw new Error('queue command did not return an affected count');
  }
  const count = response.affected;
  if (typeof count !== 'number') throw new Error('invalid queue affected count');
  return count;
}

export function createPgBossAdapters(connection: PgBossConnection): PgBossAdapterFactories {
  const boss = createBoss(connection, true);
  const apiBoss = createBoss(connection, false);
  let started = false;
  let apiStarted = false;
  const ensureStarted = async () => {
    if (started) return;
    await boss.start();
    started = true;
    try {
      await boss.createQueue('agentdb.work');
    } catch {
      /* queue may already exist */
    }
  };
  const ensureApiStarted = async () => {
    if (apiStarted) return;
    await apiBoss.start();
    apiStarted = true;
  };
  const asDb = (db: QueueSqlExecutor) => ({
    executeSql: (sql: string, values?: unknown[]) => db.executeSql(sql, values),
  });
  const orphanQueueName = 'agentdb.maintenance.artifact_orphans';
  const failedWorkQueueName = 'agentdb.maintenance.failed_work';
  const maintenanceWorkers = new Set<string>();
  const startMaintenance = async (
    queueName: string,
    kind: string,
    handler: () => Promise<void>,
  ): Promise<void> => {
    await ensureStarted();
    if (maintenanceWorkers.has(queueName)) return;
    const existing = await boss.getQueue(queueName);
    if (existing && existing.policy !== 'exclusive') {
      throw new Error('maintenance queue policy mismatch');
    }
    if (!existing) {
      await boss.createQueue(queueName, {
        policy: 'exclusive',
        heartbeatSeconds: 60,
        expireInSeconds: 900,
      });
    }
    await boss.schedule(queueName, '* * * * *', { kind }, { retryLimit: 3, retryDelay: 60 });
    await boss.work<{ kind: string }>(
      queueName,
      { batchSize: 1, localConcurrency: 1, pollingIntervalSeconds: 5 },
      async (jobs) => {
        if (jobs.length !== 1 || jobs[0]?.data?.kind !== kind) {
          throw new Error('invalid maintenance delivery');
        }
        await handler();
      },
    );
    maintenanceWorkers.add(queueName);
  };

  return definePgBossAdapterFactories({
    createTransactionalApiQueue: () => ({
      capability: 'api-transactional-queue',
      start: ensureApiStarted,
      async ensureQueue(queue) {
        await ensureApiStarted();
        if (
          queue !== 'agentdb.timer' &&
          !/^agentdb\.work\.[0-9a-f-]{36}$/.test(queue) &&
          !/^agentdb\.invoice\.review\.[0-9a-f-]{36}\.[0-9a-f]{64}$/.test(queue) &&
          !/^agentdb\.action\.(dispatch|reconcile)$/.test(queue) &&
          !/^agentdb\.action\.review\.[0-9a-f-]{36}$/.test(queue) &&
          !/^agentdb\.discovery\.(scan|attachment)\.[0-9a-f-]{36}\.[0-9a-f-]{36}$/.test(queue)
        ) {
          throw new Error('invalid queue');
        }
        const existing = await apiBoss.getQueue(queue);
        const exclusive = queue.startsWith('agentdb.discovery.scan.');
        const oneActionReview = queue.startsWith('agentdb.action.review.');
        const invoiceReview = queue.startsWith('agentdb.invoice.review.');
        if (existing) {
          if (invoiceReview && existing.deleteAfterSeconds !== 0)
            await apiBoss.updateQueue(queue, { deleteAfterSeconds: 0 });
          if (exclusive && existing.policy !== 'exclusive') {
            throw new Error('mailbox scan queue policy mismatch');
          }
          return;
        }
        try {
          await apiBoss.createQueue(queue, {
            ...(exclusive ? { policy: 'exclusive' as const } : {}),
            ...(invoiceReview ? { deleteAfterSeconds: 0 } : {}),
            ...(!oneActionReview ? { heartbeatSeconds: 60 } : {}),
            expireInSeconds: 900,
          });
        } catch (error) {
          if (!(await apiBoss.getQueue(queue))) throw error;
        }
      },
      async send(queue, data, policy, db) {
        await ensureApiStarted();
        const id = await apiBoss.send(
          queue,
          { ...data },
          {
            retryLimit: policy.retryLimit,
            retryDelay: policy.retryDelay,
            ...(policy.startAfter ? { startAfter: new Date(policy.startAfter) } : {}),
            db: asDb(db),
          },
        );
        if (!id) throw new Error('queue send did not create a job');
        return id;
      },
      async fetch(queue, db) {
        await ensureApiStarted();
        const [job] = await apiBoss.fetch<Record<string, unknown>>(queue, {
          includeMetadata: true,
          db: asDb(db),
        });
        return job ? { id: job.id, retryCount: job.retryCount, data: job.data } : undefined;
      },
      async touch(queue, jobId, db) {
        await ensureApiStarted();
        return affected(await apiBoss.touch(queue, jobId, { db: asDb(db) }));
      },
      async complete(queue, jobId, db) {
        await ensureApiStarted();
        return affected(await apiBoss.complete(queue, jobId, null, { db: asDb(db) }));
      },
      async fail(queue, jobId, db) {
        await ensureApiStarted();
        return affected(
          await apiBoss.fail(queue, jobId, { reason: 'retryable_failure' }, { db: asDb(db) }),
        );
      },
      async cancel(queue, jobId, db) {
        await ensureApiStarted();
        return affected(await apiBoss.cancel(queue, jobId, { db: asDb(db) }));
      },
      async schedule(queue, cron, data, key, db) {
        await ensureApiStarted();
        // pg-boss schedule uses its configured DB adapter. Bind that adapter to the
        // checked-out transaction so the source registry and cron row commit together.
        const transactionalBoss = new PgBoss({
          db: asDb(db),
          schema: 'pgboss',
          migrate: false,
          createSchema: false,
          supervise: false,
          schedule: false,
        });
        await transactionalBoss.schedule(
          queue,
          cron,
          { ...data },
          {
            key,
            retryLimit: 3,
            retryDelay: 60,
          },
        );
      },
    }),
    createCoordinatorQueue: () => ({
      capability: 'coordinator-queue',
      async start() {
        await ensureStarted();
      },
      async publish(job) {
        try {
          await ensureStarted();
          await boss.createQueue(job.queue).catch(() => undefined);
          await boss.send(job.queue, asPayload(job.payload), { singletonKey: job.jobId });
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : 'queue publish failed');
        }
      },
      async schedule() {
        await ensureStarted();
      },
      async redrive() {
        await ensureStarted();
      },
      async reconcile() {
        await ensureStarted();
      },
    }),
    createCoordinatorMaintenanceQueue: () => ({
      capability: 'coordinator-maintenance-queue',
      async startOrphanCleanup(handler) {
        await startMaintenance(orphanQueueName, 'artifact_orphans', handler);
      },
      async startFailedWorkProjection(handler) {
        await startMaintenance(failedWorkQueueName, 'failed_work', handler);
      },
      async stop() {
        // A stuck object-store request must not hold service shutdown. The subsequent
        // boss.stop() fails any in-flight job so pg-boss can retry it elsewhere.
        for (const queueName of maintenanceWorkers) {
          await boss.offWork(queueName, { wait: false });
          maintenanceWorkers.delete(queueName);
        }
      },
    }),
    async stop() {
      for (const instance of [boss, apiBoss]) {
        if (instance === boss && !started) continue;
        if (instance === apiBoss && !apiStarted) continue;
        try {
          await instance.stop({ graceful: false, timeout: 2000 });
        } catch {
          /* shutdown is best-effort */
        }
      }
      started = false;
      apiStarted = false;
      maintenanceWorkers.clear();
    },
  });
}
