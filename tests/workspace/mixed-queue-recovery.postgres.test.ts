import { randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '@agentdb/contracts';
import {
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { processingFixture } from './durable-processing.helpers.ts';

async function freePort(): Promise<number> {
  const server = createServer();
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      server.close(() => {
        if (!address || typeof address === 'string') reject(new Error('fixture port'));
        else resolve(address.port);
      });
    });
  });
}

describe('real pg-boss mixed replay queue through the HTTP API', () => {
  let stack: ClaimMaterializationStack | undefined;
  beforeAll(async () => {
    if (process.env['AGENTDB_TEST_EXISTING_POSTGRES'] === '1') {
      throw new Error('T656 requires a fresh disposable fixture, never an existing deployment');
    }
    let port = await freePort();
    while (port === 50002) port = await freePort();
    stack = await startClaimMaterializationStack({
      project: `agentdb-t656-e2e-${randomUUID().replaceAll('-', '').slice(0, 12)}`,
      port,
      adminPort: 0,
    });
  }, 240_000);
  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('keeps requeue in its pool, refuses selectors, and one ordinary poll acquires an externally held job', async () => {
    const s = stack!;
    const fixture = processingFixture(s);
    const poolId = s.ids.pool;

    // Make the later eligible recovery item reviewable while it is the ONLY job.
    // No targeted-claim, makeDue, expiry helper, provider or invoice booking runs.
    const eligible = (await fixture.admit('synthetic-eligible-' + randomUUID())).item;
    const initial = await s.post('/v1/worker/claims', { poolId }, s.worker('worker-1', 'initial'));
    expect(initial.status).toBe(201);
    const active = parseClaimResource(initial.body);
    expect(active.dispatchId).toBe(eligible['dispatchId']);
    const evidence = await fixture.workerEvidence(active, 'synthetic-review-evidence');
    const settled = await s.post(
      `/v1/worker/attempts/${active.attemptId}/processing-outcome`,
      {
        generation: active.generation,
        outcome: 'review_required',
        reasonCode: 'synthetic_requeue_probe',
        resultArtifactId: evidence['artifactId'],
      },
      s.workerAttempt(active.token, 'review'),
    );
    expect(settled.status).toBe(200);
    const current = await s.get(`/v1/processing-items/${eligible['processingId']}`, s.ada('read'));
    expect(current.status).toBe(200);
    expect(current.body['state']).toBe('review_required');

    // External annotations are test expectations, NOT new persisted hold powers.
    const held1 = (await fixture.admit('external-hold-1-' + randomUUID())).item;
    const held2 = (await fixture.admit('external-hold-2-' + randomUUID())).item;
    const requeue = await s.post(
      `/v1/processing-items/${eligible['processingId']}/requeue`,
      { expectedVersion: current.body['version'], reasonCode: 'synthetic_operator_requeue' },
      s.ada('requeue'),
    );
    expect(requeue.status).toBe(202);
    expect(requeue.body['dispatchId']).not.toBe(eligible['dispatchId']);
    const dispatchIds = [held1['dispatchId'], held2['dispatchId'], requeue.body['dispatchId']];
    const jobs = await s.ownerQuery(
      `SELECT d.dispatch_id::text AS "dispatchId", d.queue_name AS "queueName",
              j.id::text AS "jobId", j.state::text, j.priority,
              j.created_on AS "createdOn", j.start_after AS "startAfter"
         FROM core.queue_dispatches d JOIN pgboss.job j
           ON j.id=d.pgboss_job_id AND j.name=d.queue_name
        WHERE d.dispatch_id=ANY($1::uuid[]) ORDER BY j.created_on,j.id`,
      [dispatchIds],
    );
    expect(jobs.rows).toHaveLength(3);
    expect(jobs.rows.map((row) => row['dispatchId'])).toEqual(dispatchIds);
    const prior = await s.ownerQuery(
      'SELECT queue_name FROM core.queue_dispatches WHERE dispatch_id=$1::uuid',
      [eligible['dispatchId']],
    );
    expect(jobs.rows.every((row) => row['queueName'] === prior.rows[0]!['queue_name'])).toBe(true);
    expect(jobs.rows.every((row) => ['created', 'retry'].includes(String(row['state'])))).toBe(
      true,
    );

    for (const selector of ['processingId', 'dispatchId', 'skip', 'eligibleOnly']) {
      const refused = await s.post(
        '/v1/worker/claims',
        { poolId, [selector]: eligible['processingId'] },
        s.worker('worker-1', 'refuse-' + selector),
      );
      expect(refused.status).toBe(400);
    }
    const claimed = await s.post('/v1/worker/claims', { poolId }, s.worker('worker-1', 'one-poll'));
    expect(claimed.status).toBe(201);
    const claim = parseClaimResource(claimed.body);
    expect(claim.dispatchId).toBe(held1['dispatchId']);
    const activeAttempts = await s.ownerQuery(
      `SELECT dispatch_id::text AS "dispatchId" FROM core.work_attempts
        WHERE lifecycle='active' ORDER BY dispatch_id`,
    );
    expect(activeAttempts.rows).toEqual([{ dispatchId: held1['dispatchId'] }]);
    const actions = await s.ownerQuery('SELECT count(*)::int AS n FROM core.actions');
    expect(actions.rows[0]!['n']).toBe(0);
    console.info(
      JSON.stringify({
        proof: 't656-real-api-pgboss',
        admission: 202,
        initialClaim: initial.status,
        review: settled.status,
        requeue: requeue.status,
        selectorRejections: 4,
        finalClaim: claimed.status,
        externalHolds: [held1['dispatchId'], held2['dispatchId']],
        eligibleDispatch: requeue.body['dispatchId'],
        claimedDispatch: claim.dispatchId,
        originalQueue: prior.rows[0]!['queue_name'],
        jobs: jobs.rows,
        activeAttempts: activeAttempts.rows.length,
        financialActions: actions.rows[0]!['n'],
      }),
    );
  }, 60_000);
});
