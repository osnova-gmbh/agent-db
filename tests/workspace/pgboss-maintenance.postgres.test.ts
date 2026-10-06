import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { PgBoss } from '../../packages/queue-pgboss/node_modules/pg-boss/dist/index.js';
import { describe, expect, inject, it } from 'vitest';
import {
  databaseHardenStatements,
  provisionRoleStatements,
  runCoreMigrations,
} from '../../packages/db-core/src/index.ts';
import {
  createPgBossAdapters,
  type PgBossConnection,
} from '../../packages/queue-pgboss/src/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { composeUp } from '../../scripts/compose.mjs';
import { closeProofContext, createProofContext } from '../../scripts/pgboss-proof/context.mjs';
import { acquirePilotDatabase } from './postgres-baseline.context.ts';
import { validateBaseline, type PilotDatabase } from './postgres-baseline.helpers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const name = 'agentdb.maintenance.artifact_orphans';

function pilotAdminConnection(copy: PilotDatabase): pg.ClientConfig {
  const baseline = inject('agentdbFixtureBaseline');
  if (baseline === undefined) throw new Error('Owned pilot administrator metadata is missing');
  validateBaseline(baseline);
  if (
    copy.port !== baseline.port ||
    !new RegExp(`^agentdb_pilot_${baseline.runId}_[a-f0-9]{12}$`).test(copy.database)
  )
    throw new Error('Administrator connection is outside the owned pilot database');
  return {
    host: '127.0.0.1',
    port: copy.port,
    database: copy.database,
    user: 'agentdb_fixture',
    password: baseline.adminPassword,
  };
}

describe('pg-boss coordinator maintenance', () => {
  it('schedules one exclusive queue and runs cleanup only after a fetched job', async () => {
    const pilot = await acquirePilotDatabase();
    let ctx: Awaited<ReturnType<typeof createProofContext>> | undefined;
    try {
      ctx = pilot ? undefined : await createProofContext();
      const connection = (role: string): PgBossConnection => {
        if (pilot)
          return {
            host: '127.0.0.1',
            port: pilot.port,
            database: pilot.database,
            user: role,
            password: pilot.rolePassword,
          };
        if (!ctx) throw new Error('Cold proof context is missing');
        return ctx.connection(role);
      };
      // This fixture administrator never supplies runtime adapter credentials.
      const admin = new pg.Client(
        pilot
          ? pilotAdminConnection(pilot)
          : { ...connection('agentdb_local'), password: ctx?.env.POSTGRES_PASSWORD },
      );
      const adapters = createPgBossAdapters(connection('agentdb_queue_coordinator'));
      const sender = new PgBoss({
        ...connection('agentdb_queue_coordinator'),
        schema: 'pgboss',
        migrate: false,
        createSchema: false,
        supervise: false,
        schedule: false,
      });
      try {
        if (ctx) await composeUp({ paths: ctx.paths, env: ctx.env });
        await admin.connect();
        if (ctx) {
          for (const sql of provisionRoleStatements(ctx.env)) await admin.query(sql);
          for (const sql of databaseHardenStatements()) await admin.query(sql);
          await admin.query('GRANT CREATE ON DATABASE agentdb TO agentdb_owner');
          await runCoreMigrations(root, connection('agentdb_migrator'), { mode: 'up' });
          for (const sql of queueInstallPreludeStatements()) await admin.query(sql);
          await installQueueSchema(connection('agentdb_queue_migrator'));
          for (const sql of queueOwnershipAndGrantStatements()) await admin.query(sql);
        }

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
          (await admin.query('SELECT policy FROM pgboss.queue WHERE name=$1', [name])).rows[0]
            .policy,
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
            setTimeout(
              () => reject(new Error('maintenance shutdown waited for the handler')),
              5_000,
            ),
          ),
        ]);
      } finally {
        await sender.stop({ graceful: false, timeout: 1000 }).catch(() => undefined);
        await adapters.stop().catch(() => undefined);
        await admin.end().catch(() => undefined);
      }
    } finally {
      if (pilot) await pilot.close();
      else if (ctx) await closeProofContext(ctx);
    }
  }, 240_000);
});
