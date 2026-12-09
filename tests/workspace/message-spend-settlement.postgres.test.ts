import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { acceptQueryWithFinalizedInput, claimAndParse } from './claim-materialization.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';

// Drives one message-budget reservation through the real model-spend worker protocol
// (migration 190): a settled call, an uncertain call, the run's end, and the later
// reconciliation. Also measures the outbound backlog plans on a table with history.
let stack: GovernanceStack;
const key = () => randomUUID();
const version = `reviewed-${randomUUID().replaceAll('-', '').slice(0, 12)}`;

async function asRequest<T>(
  scope: 'tenant' | 'worker',
  principal: string,
  attemptId: string | null,
  work: (client: pg.Client) => Promise<T>,
  user?: string,
): Promise<T> {
  const client = new pg.Client({ ...stack.apiConnection, ...(user ? { user } : {}) });
  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,$6)', [
      scope,
      scope === 'tenant' ? stack.ids.tenantA : null,
      principal,
      key(),
      key(),
      attemptId,
    ]);
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    await client.end();
  }
}

/** The SQL function the native message admission calls, for the run's caller (ada). */
async function reserve(runId: string): Promise<Record<string, unknown>> {
  return asRequest(
    'tenant',
    stack.ids.ada!,
    null,
    async (client) =>
      (await client.query('SELECT core.reserve_message_spend($1::uuid) AS d', [runId])).rows[0].d,
    'agentdb_queue_api',
  );
}

async function reservation(runId: string) {
  return (
    await stack.ownerQuery(
      'SELECT reserved::text, settled::text FROM core.message_spend_reservations WHERE tenant_id=$1 AND run_id=$2',
      [stack.ids.tenantA, runId],
    )
  ).rows[0] as { reserved: string; settled: string | null };
}

async function admit() {
  const accepted = await acceptQueryWithFinalizedInput(
    stack,
    `message-spend-${key()}`,
    JSON.stringify({ prompt: 'settle' }),
    { modelSpend: { currency: 'USD', maxCost: '3.25' } },
  );
  expect(accepted.query.status, JSON.stringify(accepted.query.body)).toBe(202);
  return accepted.query.body as Record<string, unknown>;
}

describe('message spend settlement with uncertain model calls', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('msg_spend_settle', 18879);
    await stack.ownerQuery(
      `INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by)
       VALUES($1,'USD',$2::jsonb,decode(repeat('00',32),'hex'),'test-reviewer')`,
      [
        version,
        JSON.stringify({ 'model.test': { inputPerMillion: '1.25', outputPerMillion: '2.5' } }),
      ],
    );
    const policy = await stack.post(
      '/v1/agent-settings',
      {
        installationId: stack.ids.installationA,
        settingsKey: 'model-spend',
        schemaKey: 'model.spend.v1',
        expectedVersion: 0,
        values: { currency: 'USD', priceVersion: version, maxRunCost: '10' },
      },
      stack.mailboxAdmin(key()),
    );
    expect(policy.status, JSON.stringify(policy.body)).toBe(200);
    // A day budget that holds one settled run plus one more cap, but not an uncertain one.
    await stack.ownerQuery(
      `INSERT INTO core.message_spend_budgets(tenant_id,budget_id,principal_id,period,currency,amount,updated_by)
       VALUES($1::uuid,gen_random_uuid(),$2::uuid,'day','USD','4.625',$2::uuid)`,
      [stack.ids.tenantA, stack.ids.ada],
    );
  }, 240000);

  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('holds uncertain spend after the run ends and releases it only on reconciliation', async () => {
    const admitted = await admit();
    const runId = String(admitted['runId']);
    expect(await reserve(runId)).toMatchObject({ outcome: 'reserved', reserved: '3.250000000000' });

    const claim = (await claimAndParse(stack, String(admitted['dispatchId']), key())).resource;
    const started = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/executions`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, key()),
    );
    expect(started.status, JSON.stringify(started.body)).toBe(201);
    const executionId = String(started.body['executionId']);
    const worker = (path: string, body: object) =>
      stack.post(
        `/v1/worker/executions/${executionId}/model-spend/reservations${path}`,
        { generation: claim.generation, ...body },
        stack.workerAttempt(claim.token, key()),
      );
    const call = () => ({
      callId: key(),
      requestId: `req-${key()}`,
      requestSha256: 'a'.repeat(64),
      modelKey: 'model.test',
      priceVersion: version,
      currency: 'USD',
      maxInputTokens: 500000,
      maxOutputTokens: 500000,
    });
    // One call charged 0.375 of its 1.875 bound; a second call's 1.875 stays uncertain.
    const charged = call();
    expect((await worker('', charged)).status).toBe(201);
    const settledCall = await worker(`/${charged.callId}/settle`, {
      actualInputTokens: 100000,
      actualOutputTokens: 100000,
      evidenceSha256: 'b'.repeat(64),
    });
    expect(settledCall.body['actualCost']).toBe('0.375000000000');
    const unknown = call();
    expect((await worker('', unknown)).status).toBe(201);
    const reasonSha256 = 'd'.repeat(64);
    const held = await worker(`/${unknown.callId}/uncertain`, { reasonSha256 });
    expect(held.body['state']).toBe('uncertain');

    // While the run is active the full cap stays reserved.
    expect(await reservation(runId)).toEqual({ reserved: '3.250000000000', settled: null });

    const failed = await stack.post(
      `/v1/worker/attempts/${claim.attemptId}/fail`,
      { generation: claim.generation },
      stack.workerAttempt(claim.token, key()),
    );
    expect(failed.status, JSON.stringify(failed.body)).toBe(200);
    const run = await stack.ownerQuery(
      'SELECT lifecycle, version FROM core.runs WHERE tenant_id=$1 AND run_id=$2',
      [stack.ids.tenantA, runId],
    );
    if (!['succeeded', 'failed', 'cancelled'].includes(run.rows[0].lifecycle)) {
      const cancelled = await stack.post(
        `/v1/runs/${runId}/cancel`,
        { expectedVersion: Number(run.rows[0].version) },
        stack.ada(key()),
      );
      expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    }
    expect(
      (
        await stack.ownerQuery('SELECT lifecycle FROM core.runs WHERE tenant_id=$1 AND run_id=$2', [
          stack.ids.tenantA,
          runId,
        ])
      ).rows[0].lifecycle,
    ).toMatch(/^(failed|cancelled)$/);

    // Settled at the run's end: 0.375 charged plus the 1.875 still uncertain; 1.0 released.
    expect(await reservation(runId)).toEqual({
      reserved: '3.250000000000',
      settled: '2.250000000000',
    });
    // Settling again changes nothing.
    await stack.ownerQuery('SELECT core.settle_message_spend($1::uuid,$2::uuid)', [
      stack.ids.tenantA,
      runId,
    ]);
    expect((await reservation(runId)).settled).toBe('2.250000000000');
    // The held uncertain spend blocks another full run: 2.25 + 3.25 > 4.625.
    const blocked = String((await admit())['runId']);
    expect(await reserve(blocked)).toMatchObject({ outcome: 'budget_exhausted' });

    // Reconciliation resolves the uncertain call as not charged and releases it.
    const evidence = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ provider: 'test', callId: unknown.callId, outcome: 'not_charged' }),
      `message-spend-reconcile-${key()}`,
    );
    const resolved = await stack.post(
      `/v1/runs/${runId}/model-spend/reservations/${unknown.callId}/reconcile`,
      {
        attemptId: claim.attemptId,
        generation: claim.generation,
        expectedReasonSha256: reasonSha256,
        outcome: 'not_charged',
        actualInputTokens: 0,
        actualOutputTokens: 0,
        evidenceArtifactId: evidence.artifactId,
        evidenceSha256: evidence.sha256,
      },
      stack.mailboxAdmin(key()),
    );
    expect(resolved.status, JSON.stringify(resolved.body)).toBe(200);
    expect(resolved.body['balance']).toMatchObject({
      spent: '0.375000000000',
      outstanding: '0.000000000000',
    });
    expect((await reservation(runId)).settled).toBe('0.375000000000');
    // The released headroom now admits a full run: 0.375 + 3.25 <= 4.625.
    const admittedNext = String((await admit())['runId']);
    expect(await reserve(admittedNext)).toMatchObject({ outcome: 'reserved' });
  }, 180000);

  it('plans the backlog check and the metrics query on the pending index with history', async () => {
    const principals = [stack.ids.ada, stack.ids.cam, stack.ids['a2-mailbox-admin']];
    // 30,000 settled obligations over 90 days and 60 pending ones, across three senders.
    // Rows are visible only to their sender under forced row-level security, so each
    // sender's history is written inside its own request context.
    for (const [index, principal] of principals.entries()) {
      const client = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
      await client.connect();
      try {
        await client.query('SET ROLE agentdb_owner');
        await client.query('BEGIN');
        await client.query('SELECT core.begin_request($1,$2,$3,$4,$5,NULL)', [
          'tenant',
          stack.ids.tenantA,
          principal,
          key(),
          key(),
        ]);
        await client.query(
          `INSERT INTO core.message_outbound(tenant_id,principal_id,delivery_id,recipient_id,message_id,
             intent,intent_sha256,queue_name,job_id,expires_at,retain_until,outcome,attempted,created_at)
           SELECT $1::uuid, $2::uuid, gen_random_uuid(), 'history', 'history-' || $3::int || '-' || n,
             '{}'::jsonb, sha256(convert_to(n::text,'UTF8')), 'history-queue', gen_random_uuid(),
             clock_timestamp() + interval '1 day', clock_timestamp() + interval '2 days',
             CASE WHEN n <= 20 THEN 'pending' WHEN n % 7 = 0 THEN 'rejected' ELSE 'accepted' END,
             n > 20, clock_timestamp() - (n % 90) * interval '1 day'
           FROM generate_series(1, 10020) AS n`,
          [stack.ids.tenantA, principal, index],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        await client.end();
      }
    }
    await stack.ownerQuery('ANALYZE core.message_outbound');
    const plans = await asRequest(
      'tenant',
      stack.ids.ada!,
      null,
      async (client) => {
        const explain = async (sql: string) =>
          (await client.query(`EXPLAIN (COSTS OFF) ${sql}`)).rows
            .map((row: Record<string, unknown>) => row['QUERY PLAN'])
            .join(' | ');
        return {
          backlog: await explain(
            "SELECT count(*)::text AS count FROM core.message_outbound WHERE outcome='pending'",
          ),
          oldest: await explain(
            "SELECT extract(epoch FROM clock_timestamp()-min(created_at))::text AS age FROM core.message_outbound WHERE outcome='pending'",
          ),
          outcomes: await explain(
            'SELECT outcome, count(*)::text AS count FROM core.message_outbound GROUP BY outcome',
          ),
        };
      },
      'agentdb_queue_api',
    );
    // The outcome counts read every row of the delivery principal, so a sequential scan is
    // expected there; the backlog check and the pending age must use the partial index.
    process.stdout.write(`${JSON.stringify({ messageOutboundPlans: plans, rows: 30060 })}\n`);
    expect(plans.backlog).toContain('message_outbound_pending_idx');
    expect(plans.oldest).toContain('message_outbound_pending_idx');
  }, 120000);
});
