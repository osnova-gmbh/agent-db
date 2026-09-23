import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PgBoss } from '../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js';
import { describe, expect, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { closeProofContext, createProofContext } from '../../scripts/pgboss-proof/context.mjs';

const root = fileURLToPath(new URL('../..', import.meta.url));
const name = 'agentdb.maintenance.artifact_orphans';

describe('pg-boss coordinator maintenance', () => {
  it('schedules one exclusive queue and runs cleanup only after a fetched job', async () => {
    const ctx = await createProofContext();
    const admin = new pg.Client({
      ...ctx.connection('agentdb_local'),
      password: ctx.env.POSTGRES_PASSWORD,
    });
    const adapters = createPgBossAdapters(ctx.connection('agentdb_queue_coordinator'));
    const sender = new PgBoss({
      ...ctx.connection('agentdb_queue_coordinator'),
      schema: 'pgboss',
      migrate: false,
      createSchema: false,
      supervise: false,
      schedule: false,
    });
    try {
      await composeUp({ paths: ctx.paths, env: ctx.env });
      await admin.connect();
      for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
      for (const sql of databaseHardenStatements()) await admin.query(sql);
      await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
      await runCoreMigrations(root, ctx.connection('agentdb_migrator'), { mode: 'up' });
      for (const sql of queueInstallPreludeStatements()) await admin.query(sql);
      await installQueueSchema(ctx.connection('agentdb_queue_migrator'));
      for (const sql of queueOwnershipAndGrantStatements()) await admin.query(sql);

      let resolveHandled: (() => void) | undefined;
      const handled = new Promise<void>((resolve) => {
        resolveHandled = resolve;
      });
      let calls = 0;
      const maintenance = adapters.createCoordinatorMaintenanceQueue();
      await maintenance.startOrphanCleanup(async () => {
        calls += 1;
        resolveHandled?.();
      });
      await maintenance.startOrphanCleanup(async () => {
        throw new Error('duplicate worker');
      });
      expect(
        (await admin.query('SELECT policy FROM pgboss.queue WHERE name=$1', [name])).rows[0].policy,
      ).toBe('exclusive');
      expect(
        (await admin.query('SELECT cron FROM pgboss.schedule WHERE name=$1', [name])).rows,
      ).toEqual([{ cron: '* * * * *' }]);

      await sender.start();
      const jobId = await sender.send(name, { kind: 'artifact_orphans' }, { retryLimit: 0 });
      expect(jobId).toBeTruthy();
      await Promise.race([
        handled,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('maintenance timed out')), 20_000),
        ),
      ]);
      const deadline = Date.now() + 10_000;
      let state = '';
      while (Date.now() < deadline) {
        const result = await admin.query<{ state: string }>(
          'SELECT state FROM pgboss.job WHERE id=$1',
          [jobId],
        );
        state = result.rows[0]?.state ?? '';
        if (state === 'completed') break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      expect(state).toBe('completed');
      expect(calls).toBe(1);
      await maintenance.stop();

      let signalStarted: (() => void) | undefined;
      const started = new Promise<void>((resolve) => {
        signalStarted = resolve;
      });
      await maintenance.startOrphanCleanup(async () => {
        signalStarted?.();
        await new Promise<void>(() => undefined);
      });
      await sender.send(name, { kind: 'artifact_orphans' }, { retryLimit: 1 });
      await Promise.race([
        started,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('hanging maintenance job was not fetched')), 20_000),
        ),
      ]);
      await Promise.race([
        (async () => {
          await maintenance.stop();
          await adapters.stop();
        })(),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('maintenance shutdown waited for the handler')), 5_000),
        ),
      ]);
    } finally {
      await sender.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);
      await adapters.stop().catch(() => undefined);
      await admin.end().catch(() => undefined);
      await closeProofContext(ctx);
    }
  }, 240_000);
});
