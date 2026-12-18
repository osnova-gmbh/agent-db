import { PgBoss } from 'pg-boss';
import type { QueueSqlExecutor } from '@agentdb/application';
import type { PgBossAdapterFactories, PgBossConnection } from '../types.js';
import { definePgBossAdapterFactories } from '../types.js';
import { assertQueuePayload } from './payload-contract.js';

/** Completed pg-boss jobs are retained for 15 minutes instead of pg-boss's 7-day default. */
export const COMPLETED_JOB_RETENTION_SECONDS = 900;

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

/** pg-boss stores priority in an integer column; AgentDB's fair share keeps it at or below 0. */
export function sendPriority(priority: number | undefined): { priority?: number } {
  if (priority === undefined) return {};
  if (!Number.isSafeInteger(priority) || priority < -2147483648 || priority > 2147483647) {
    throw new Error('invalid queue priority');
  }
  return { priority };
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
      const existing =
        typeof boss.getQueue === 'function' ? await boss.getQueue('agentdb.work') : null;
      if (existing) {
        if (
          existing.deleteAfterSeconds !== COMPLETED_JOB_RETENTION_SECONDS &&
          typeof boss.updateQueue === 'function'
        ) {
          await boss.updateQueue('agentdb.work', {
            deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
          });
        }
      } else {
        await boss.createQueue('agentdb.work', {
          deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
        });
      }
    } catch {
      /* queue may already exist */
    }
  };
  // Queues known to exist, per process: ensureQueue reads the queue row only once per name.
  const knownQueues = new Set<string>();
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
  const tenantPurgeQueueName = 'agentdb.maintenance.tenant_purge';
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
        deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
      });
    } else if (existing.deleteAfterSeconds !== COMPLETED_JOB_RETENTION_SECONDS) {
      await boss.updateQueue(queueName, {
        deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
      });
    }
    assertQueuePayload(queueName, { kind });
    await boss.schedule(
      queueName,
      '* * * * *',
      { kind },
      { retryLimit: 3, retryDelay: 60, deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS },
    );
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
          !/^agentdb\.message\.outbound\.[0-9a-f]{64}$/.test(queue) &&
          !/^agentdb\.work\.[0-9a-f-]{36}$/.test(queue) &&
          !/^agentdb\.action\.(dispatch|reconcile)$/.test(queue) &&
          !/^agentdb\.action\.review\.[0-9a-f-]{36}$/.test(queue) &&
          !/^agentdb\.discovery\.(scan|attachment)\.[0-9a-f-]{36}\.[0-9a-f-]{36}$/.test(queue)
        ) {
          throw new Error('invalid queue');
        }
        if (knownQueues.has(queue)) return;
        const existing = await apiBoss.getQueue(queue);
        const exclusive = queue.startsWith('agentdb.discovery.scan.');
        const oneActionReview = queue.startsWith('agentdb.action.review.');
        if (existing) {
          if (exclusive && existing.policy !== 'exclusive') {
            throw new Error('mailbox scan queue policy mismatch');
          }
          if (existing.deleteAfterSeconds !== COMPLETED_JOB_RETENTION_SECONDS) {
            await apiBoss.updateQueue(queue, {
              deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
            });
          }
          knownQueues.add(queue);
          return;
        }
        try {
          await apiBoss.createQueue(queue, {
            ...(exclusive ? { policy: 'exclusive' as const } : {}),
            ...(!oneActionReview ? { heartbeatSeconds: 60 } : {}),
            expireInSeconds: 900,
            deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
          });
        } catch (error) {
          if (!(await apiBoss.getQueue(queue))) throw error;
        }
        knownQueues.add(queue);
      },
      async send(queue, data, policy, db) {
        assertQueuePayload(queue, data);
        await ensureApiStarted();
        const id = await apiBoss.send(
          queue,
          { ...data },
          {
            retryLimit: policy.retryLimit,
            retryDelay: policy.retryDelay,
            deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
            ...(policy.startAfter ? { startAfter: new Date(policy.startAfter) } : {}),
            ...sendPriority(policy.priority),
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
      async sendMany(queue, jobs, policy, db) {
        await ensureApiStarted();
        if (jobs.length < 1 || jobs.length > 1000) throw new Error('queue batch size');
        for (const job of jobs) assertQueuePayload(queue, job.data);
        const priority = sendPriority(policy.priority);
        const ids = await apiBoss.insert(
          queue,
          jobs.map((job) => ({
            id: job.id,
            data: { ...job.data },
            retryLimit: policy.retryLimit,
            retryDelay: policy.retryDelay,
            deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
            ...(policy.startAfter ? { startAfter: new Date(policy.startAfter).toISOString() } : {}),
            ...priority,
          })),
          { db: asDb(db), returnId: true },
        );
        // insert skips conflicting ids; a batch is all or nothing.
        if (ids?.length !== jobs.length) throw new Error('queue insert did not create every job');
      },
      async fetchMany(queue, limit, db) {
        await ensureApiStarted();
        if (!Number.isSafeInteger(limit) || limit < 1 || limit > 1000)
          throw new Error('queue batch size');
        const jobs = await apiBoss.fetch<Record<string, unknown>>(queue, {
          batchSize: limit,
          includeMetadata: true,
          db: asDb(db),
        });
        return jobs.map((job) => ({ id: job.id, retryCount: job.retryCount, data: job.data }));
      },
      async completeMany(queue, jobIds, db) {
        await ensureApiStarted();
        if (jobIds.length === 0) return 0;
        if (jobIds.length > 1000) throw new Error('queue batch size');
        return affected(await apiBoss.complete(queue, [...jobIds], null, { db: asDb(db) }));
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
        assertQueuePayload(queue, data);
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
            deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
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
        assertQueuePayload(job.queue, job.payload);
        try {
          await ensureStarted();
          const existing =
            typeof boss.getQueue === 'function' ? await boss.getQueue(job.queue) : null;
          if (existing) {
            if (
              existing.deleteAfterSeconds !== COMPLETED_JOB_RETENTION_SECONDS &&
              typeof boss.updateQueue === 'function'
            ) {
              await boss.updateQueue(job.queue, {
                deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
              });
            }
          } else {
            await boss
              .createQueue(job.queue, {
                deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
              })
              .catch(() => undefined);
          }
          await boss.send(job.queue, asPayload(job.payload), {
            singletonKey: job.jobId,
            deleteAfterSeconds: COMPLETED_JOB_RETENTION_SECONDS,
          });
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
      async startTenantPurge(handler) {
        await startMaintenance(tenantPurgeQueueName, 'tenant_purge', handler);
      },
      async deleteJobs(queue, jobIds) {
        // pg-boss public API only: deleteJob removes the rows by id within one queue.
        if (jobIds.length === 0) return 0;
        if (jobIds.length > 1000) throw new Error('queue batch size');
        await ensureStarted();
        return affected(await boss.deleteJob(queue, [...jobIds]));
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
