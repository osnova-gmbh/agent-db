import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { acceptRunQuery } from './work-lineage-settlement-kind.helpers.ts';

describe('cancel/claim PostgreSQL transaction conflict', () => {
  let stack: GovernanceStack;
  beforeAll(async () => {
    stack = await startGovernanceStack('queue_transaction_conflict', 18269);
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it.each([
    ['immediate dispatch conflict', false],
    ['run-lock wait then dispatch conflict', true],
  ])(
    'returns a retryable %s and permits a fresh cancellation',
    async (_path, holdRunLock) => {
      const suffix = randomUUID();
      const accepted = await acceptRunQuery(stack, `queue-conflict-barrier-${suffix}`);
      expect(accepted.status).toBe(202);
      const runId = String(accepted.body['runId']);
      const dispatchId = String(accepted.body['dispatchId']);
      const job = await stack.ownerQuery(
        'SELECT pgboss_job_id::text AS id FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
        [dispatchId],
      );
      const jobId = job.rows[0]?.['id'];
      let signalFetched!: () => void;
      const fetched = new Promise<void>((resolve) => {
        signalFetched = resolve;
      });
      let releaseFetch!: () => void;
      const released = new Promise<void>((resolve) => {
        releaseFetch = resolve;
      });
      // Preserve the real fetch and dispatch lock while cancellation reaches
      // its nonblocking dispatch lock check.
      const original = pg.Client.prototype.query;
      const spy = vi.spyOn(pg.Client.prototype, 'query').mockImplementation(function (
        this: pg.Client,
        ...args: Parameters<typeof original>
      ) {
        const result = original.apply(this, args);
        const query = args[0] as unknown;
        const text =
          typeof query === 'string'
            ? query
            : typeof query === 'object' && query !== null && 'text' in query
              ? query.text
              : undefined;
        if (
          typeof text !== 'string' ||
          !text.includes('started_on = now()') ||
          !text.includes("state = 'active'")
        ) {
          return result;
        }
        return Promise.resolve(result).then(async (reply: unknown) => {
          const rows = (reply as pg.QueryResult | undefined)?.rows;
          if (rows?.some((row: Record<string, unknown>) => row['id'] === jobId)) {
            signalFetched();
            await released;
          }
          return reply;
        }) as ReturnType<typeof original>;
      });
      let claimPromise: ReturnType<typeof stack.post> | undefined;
      let cancelPromise: ReturnType<typeof stack.post> | undefined;
      let barrierTimeout: ReturnType<typeof setTimeout> | undefined;
      let runLock: pg.Client | undefined;
      let blockerPid: number | undefined;
      try {
        claimPromise = stack.withOnlyFixtureDispatch(dispatchId, () =>
          stack.post(
            '/v1/worker/claims',
            {},
            stack.worker('worker-1', `conflict-barrier-claim-${suffix}`),
          ),
        );
        await Promise.race([
          fetched,
          new Promise<never>((_, reject) => {
            barrierTimeout = setTimeout(
              () => reject(new Error('fetch lock barrier not reached')),
              10_000,
            );
          }),
        ]);
        clearTimeout(barrierTimeout);
        if (holdRunLock) {
          runLock = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
          await runLock.connect();
          blockerPid = Number(
            (await runLock.query('SELECT pg_backend_pid() AS pid')).rows[0]?.['pid'],
          );
          await runLock.query('BEGIN');
          await runLock.query('SET LOCAL ROLE agentdb_owner');
          await runLock.query('SELECT 1 FROM core.runs WHERE run_id=$1::uuid FOR UPDATE', [runId]);
        }
        cancelPromise = stack.post(
          `/v1/runs/${runId}/cancel`,
          { expectedVersion: 1 },
          stack.ada(`conflict-barrier-cancel-${suffix}`),
        );
        if (holdRunLock) {
          let waiting = false;
          for (let count = 0; count < 100; count += 1) {
            const row = await stack.ownerQuery(
              `SELECT EXISTS(
                SELECT 1 FROM pg_locks l JOIN pg_stat_activity a ON a.pid=l.pid
                WHERE a.datid=(SELECT oid FROM pg_database WHERE datname=current_database())
                  AND NOT l.granted AND $1::int = ANY(pg_blocking_pids(a.pid))
              ) AS waiting`,
              [blockerPid],
            );
            if (row.rows[0]?.['waiting'] === true) {
              waiting = true;
              break;
            }
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
          expect(waiting).toBe(true);
          await runLock?.query('COMMIT');
        }
        const cancel = await Promise.race([
          cancelPromise,
          new Promise<never>((_, reject) => {
            barrierTimeout = setTimeout(
              () => reject(new Error('nonblocking cancellation did not return')),
              10_000,
            );
          }),
        ]);
        clearTimeout(barrierTimeout);
        expect(cancel.status, JSON.stringify(cancel.body)).toBe(409);
        releaseFetch();
        const claim = await claimPromise;
        const responses = [cancel, claim];
        const diagnostics = JSON.stringify({
          statuses: responses.map((response) => response.status),
          errors: responses
            .filter((response) => response.status >= 400)
            .map((response) => response.body),
        });
        expect([201, 204, 404, 409], diagnostics).toContain(claim.status);
        const victims = responses.filter((response) => response.status === 409);
        expect(victims, diagnostics).toHaveLength(1);
        expect(victims[0]?.body).toMatchObject({
          code: 'version_conflict',
          retryable: true,
          details: {},
        });
        const current = await stack.ownerQuery(
          'SELECT version FROM core.runs WHERE run_id=$1::uuid',
          [runId],
        );
        const finalCancel = await stack.post(
          `/v1/runs/${runId}/cancel`,
          { expectedVersion: Number(current.rows[0]?.['version']) },
          stack.ada(`conflict-cancel-retry-${suffix}`),
        );
        expect(finalCancel.status, JSON.stringify(finalCancel.body)).toBe(200);
        const state = await stack.ownerQuery(
          `SELECT lifecycle, (SELECT count(*)::int FROM core.work_attempts a
          JOIN core.work_items w USING (tenant_id, work_item_id)
          WHERE w.run_id=$1::uuid AND a.lifecycle='active') AS active
         FROM core.runs WHERE run_id=$1::uuid`,
          [runId],
        );
        expect(state.rows[0]).toMatchObject({ lifecycle: 'cancelled', active: 0 });
      } finally {
        clearTimeout(barrierTimeout);
        releaseFetch();
        await runLock?.query('ROLLBACK').catch(() => undefined);
        await runLock?.end().catch(() => undefined);
        await Promise.allSettled([claimPromise, cancelPromise]);
        spy.mockRestore();
      }
    },
    60_000,
  );
});
