import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCoordinatorTimerQueue } from '../../packages/database/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  createBoundedScheduler,
  createProviderRegistry,
} from '../../services/coordinator/src/main.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (!address || typeof address === 'string') reject(new Error('no free port'));
        else resolve(address.port);
      });
    });
  });
}

describe('coordinator fetched timer family (PostgreSQL/pg-boss)', () => {
  let stack: QueryWaitStack;
  let pool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;
  let scheduler: ReturnType<typeof createBoundedScheduler>;

  beforeAll(async () => {
    const project = `agentdb-timer-${randomUUID().slice(0, 8)}`;
    const port = await freePort();
    let adminPort = await freePort();
    while (adminPort === port) adminPort = await freePort();
    stack = await startQueryWaitStack({ project, port, adminPort, queueBacked: true });
    const { host, port: databasePort, database, password } = stack.apiConnection;
    if (
      typeof host !== 'string' ||
      typeof databasePort !== 'number' ||
      typeof database !== 'string' ||
      typeof password !== 'string'
    ) {
      throw new Error('Timer fixture requires an explicit database connection');
    }
    const connection = { host, port: databasePort, database, password };
    pool = new pg.Pool({ ...connection, user: 'agentdb_coordinator', max: 4 });
    pool.on('error', () => undefined);
    adapters = createPgBossAdapters({ ...connection, user: 'agentdb_queue_coordinator' });
    scheduler = createBoundedScheduler({
      commands: {
        capability: 'coordinator-command',
        execute: async (command) => {
          if (command.name !== 'coordinator.recovery.mode') {
            throw new Error(`unexpected coordinator SQL command ${command.name}`);
          }
          return 'active';
        },
      },
      queue: adapters.createCoordinatorQueue(),
      timerQueue: createCoordinatorTimerQueue(pool, adapters.createTransactionalApiQueue()),
      providers: createProviderRegistry(),
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
  }, 240_000);

  afterAll(async () => {
    await adapters?.stop();
    await pool?.end();
    await stack?.stop();
  }, 120_000);

  it('fires one due wait through the fetched timer delivery and acknowledges its job', async () => {
    const opened = await stack.post(
      '/v1/cases',
      { title: 'Fetched timer' },
      stack.ada('timer-case'),
    );
    expect(opened.status).toBe(201);
    const caseId = String(opened.body['caseId']);
    const task = await stack.post(
      `/v1/cases/${caseId}/tasks`,
      { title: 'Timer task' },
      stack.ada('timer-task'),
    );
    expect(task.status).toBe(201);
    const dueAt = new Date(Date.now() + 1500).toISOString();
    const wait = await stack.post(
      `/v1/cases/${caseId}/waits`,
      { kind: 'time', dueAt, mandatory: true, taskId: task.body['taskId'] },
      stack.ada('timer-wait'),
    );
    expect(wait.status, JSON.stringify(wait.body)).toBe(201);
    const waitId = String(wait.body['waitId']);
    const before = await stack.ownerQuery(
      `SELECT timer_id,pgboss_job_id,lifecycle FROM core.timers WHERE wait_id=$1::uuid`,
      [waitId],
    );
    expect(before.rows[0]?.['pgboss_job_id']).toBeTruthy();
    expect(before.rows[0]?.['lifecycle']).toBe('scheduled');

    let fired = 0;
    for (let attempt = 0; attempt < 30 && fired === 0; attempt += 1) {
      fired = await scheduler.runOnce('timer');
      if (fired === 0) await sleep(200);
    }
    expect(fired).toBe(1);
    expect(await scheduler.runOnce('timer')).toBe(0);
    const after = await stack.ownerQuery(
      `SELECT t.lifecycle AS timer,w.lifecycle AS wait,j.state AS job
         FROM core.timers t JOIN core.waits w ON w.tenant_id=t.tenant_id AND w.wait_id=t.wait_id
         JOIN pgboss.job j ON j.id=t.pgboss_job_id WHERE t.wait_id=$1::uuid`,
      [waitId],
    );
    expect(after.rows[0]).toMatchObject({ timer: 'fired', wait: 'expired', job: 'completed' });
    const events = await stack.ownerQuery(
      `SELECT type_key,count(*)::int AS count FROM core.events
         WHERE tenant_id=$1::uuid AND payload->>'waitId'=$2
           AND type_key IN ('timer.fired','wait.expired') GROUP BY type_key`,
      [stack.ids.tenantA, waitId],
    );
    expect(events.rows).toEqual(
      expect.arrayContaining([
        { type_key: 'timer.fired', count: 1 },
        { type_key: 'wait.expired', count: 1 },
      ]),
    );
  }, 120_000);
});
