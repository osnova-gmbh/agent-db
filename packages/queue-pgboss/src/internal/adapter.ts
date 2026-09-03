import { PgBoss } from 'pg-boss';
import type { PgBossAdapterFactories, PgBossConnection } from '../types.js';
import { definePgBossAdapterFactories } from '../types.js';

function createBoss(connection: PgBossConnection): PgBoss {
  const boss = new PgBoss({
    ...connection,
    schema: 'pgboss',
    migrate: false,
    createSchema: false,
    supervise: false,
    schedule: false,
  });
  boss.on('error', () => undefined);
  return boss;
}

function asPayload(value: unknown): object {
  if (value !== null && typeof value === 'object') return value;
  return { value };
}

export function createPgBossAdapters(connection: PgBossConnection): PgBossAdapterFactories {
  const boss = createBoss(connection);
  let started = false;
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

  return definePgBossAdapterFactories({
    createApiQueue: () => ({
      capability: 'api-queue',
      async fetch(queue: string) {
        try {
          await ensureStarted();
          return (await boss.fetch(queue)) ?? [];
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : 'queue fetch failed');
        }
      },
      async touch(jobId: string) {
        try {
          await ensureStarted();
          await boss.touch('agentdb.work', jobId);
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : 'queue touch failed');
        }
      },
      async complete(jobId: string) {
        try {
          await ensureStarted();
          await boss.complete('agentdb.work', jobId);
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : 'queue complete failed');
        }
      },
      async fail(jobId: string) {
        try {
          await ensureStarted();
          await boss.fail('agentdb.work', jobId, { reason: 'worker failed' });
        } catch (error) {
          throw new Error(error instanceof Error ? error.message : 'queue fail failed');
        }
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
    async stop() {
      if (!started) return;
      try {
        await boss.stop({ graceful: false, timeout: 2000 });
      } catch {
        /* shutdown is best-effort */
      }
      started = false;
    },
  });
}
