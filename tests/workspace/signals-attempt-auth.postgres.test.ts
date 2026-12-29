import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { startQueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

type Body = Record<string, unknown>;

const SIGNALS = '/v1/signals';
const TYPE_KEY = 'agent.signal_attempt_fixture';

it('lets a worker ingest a signal with its attempt credential, for its own run only', async () => {
  const stack = await startQueryWaitStack({
    project: 'sigauth-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, tenantB, installationA: installationId, worker1 } = stack.ids;
    await stack.ownerQuery(
      `INSERT INTO core.signal_types (type_key, display_name) VALUES ($1, 'Attempt fixture signal')`,
      [TYPE_KEY],
    );
    await stack.ownerQuery(
      `INSERT INTO core.signal_type_versions (type_key, type_version, contract)
       VALUES ($1, 2, '{"contractVersion":"agentdb.signal-type.v2"}'::jsonb)`,
      [TYPE_KEY],
    );
    const admit = async (text: string): Promise<string> => {
      const admitted = await stack.post(
        '/v1/queries',
        { installationId, input: { text } },
        stack.ada(randomUUID()),
      );
      expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
      return String(admitted.body['itemId']);
    };
    type Attempt = Awaited<ReturnType<typeof start>>;
    const start = async (itemId: string, subject = 'worker-1') => {
      const claimed = await stack.withOnlyFixtureDispatch(itemId, () =>
        stack.post(
          '/v1/worker/claims',
          { poolId: stack.ids.pool },
          stack.worker(subject, randomUUID()),
        ),
      );
      expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
      const work = parseClaimResource(claimed.body);
      const started = await stack.post(
        `/v1/worker/attempts/${work.attemptId}/executions`,
        { generation: work.generation },
        stack.workerAttempt(work.token, randomUUID(), subject),
      );
      expect(started.status, JSON.stringify(started.body)).toBe(201);
      const run = await stack.ownerQuery(
        'SELECT run_id::text AS run_id FROM core.work_attempts WHERE attempt_id = $1::uuid',
        [work.attemptId],
      );
      return {
        itemId,
        subject,
        attemptId: work.attemptId,
        token: work.token,
        executionId: String(started.body['executionId']),
        runId: String(run.rows[0]!['run_id']),
      };
    };
    const asAttempt = (
      a: Attempt,
      body: Body,
      key = randomUUID(),
      extra: Record<string, string> = {},
    ) => stack.post(SIGNALS, body, { ...stack.workerAttempt(a.token, key, a.subject), ...extra });
    const signal = (a: Attempt, name: string, extra: Body = {}): Body => ({
      sourceIdentity: `run:${a.runId}:signal:${name}`,
      signalTypeKey: TYPE_KEY,
      typeVersion: 2,
      severity: 'medium',
      recoverability: 'agent_replan',
      normalizedCode: 'AGENT_SIGNAL',
      details: { name, count: 1 },
      scopeRefs: { runId: a.runId },
      ...extra,
    });
    const rows = (source: string) =>
      stack.ownerQuery(
        `SELECT tenant_id::text AS tenant, signal_type_key AS type, type_version AS version,
                scope_refs->>'runId' AS run, status
           FROM core.signals WHERE source_identity = $1 ORDER BY recorded_at`,
        [source],
      );

    // ---- The attempt credential is accepted; tenant and run come from the attempt. ----
    const a1 = await start(await admit('signalling run'));
    const first = signal(a1, 'first');
    const key = randomUUID();
    const created = await asAttempt(a1, first, key, { 'x-agentdb-tenant-id': tenantB! });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect(created.body).toMatchObject({ deduplicated: false });
    expect((await rows(String(first['sourceIdentity']))).rows).toEqual([
      { tenant: tenantA, type: TYPE_KEY, version: 2, run: a1.runId, status: 'active' },
    ]);
    const event = await stack.ownerQuery(
      `SELECT actor_principal_id::text AS actor, run_id::text AS run FROM core.events
        WHERE event_type = 'signal.recorded' AND payload->>'sourceIdentity' = $1`,
      [first['sourceIdentity']],
    );
    expect(event.rows).toEqual([{ actor: worker1, run: a1.runId }]);

    // ---- A replay with the same key, and the same body under a new key, emit nothing new. ----
    const replay = await asAttempt(a1, first, key);
    expect(replay.status, JSON.stringify(replay.body)).toBe(201);
    const again = await asAttempt(a1, first);
    expect(again.status, JSON.stringify(again.body)).toBe(201);
    expect(again.body).toMatchObject({ deduplicated: true });
    expect((await rows(String(first['sourceIdentity']))).rows).toHaveLength(1);

    // ---- A later attempt of the same run (a replayed step) deduplicates too. ----
    await stack.expireFixtureAttempt(a1.attemptId);
    const a2 = await start(a1.itemId, 'worker-2');
    expect(a2.runId).toBe(a1.runId);
    expect(a2.attemptId).not.toBe(a1.attemptId);
    const previousExecution = signal(a2, 'previous-execution', {
      scopeRefs: { executionId: a1.executionId },
    });
    const previousExecutionResult = await asAttempt(a2, previousExecution);
    expect(previousExecutionResult.status, JSON.stringify(previousExecutionResult.body)).toBe(403);
    expect((await rows(String(previousExecution['sourceIdentity']))).rows).toHaveLength(0);
    const second = await asAttempt(a2, first);
    expect(second.status, JSON.stringify(second.body)).toBe(201);
    expect(second.body).toMatchObject({ deduplicated: true });
    expect((await rows(String(first['sourceIdentity']))).rows).toHaveLength(1);

    // ---- An unregistered type version is a typed 404, not a server error. ----
    const a3 = await start(await admit('second run'));
    const unknown = await asAttempt(a3, signal(a3, 'unknown', { typeVersion: 3 }));
    expect(unknown.status, JSON.stringify(unknown.body)).toBe(404);
    expect(unknown.body['code']).toBe('not_found');
    const clientUnknown = await stack.post(
      SIGNALS,
      { ...signal(a3, 'client-unknown', { typeVersion: 3 }), scopeRefs: {} },
      stack.ada(randomUUID()),
    );
    expect(clientUnknown.status, JSON.stringify(clientUnknown.body)).toBe(404);

    // ---- Only the attempt's own run. ----
    const other = await start(await admit('other run'), 'worker-2');
    const foreignSource = await asAttempt(a3, {
      ...signal(a3, 'x'),
      sourceIdentity: `run:${other.runId}:signal:x`,
    });
    expect(foreignSource.status, JSON.stringify(foreignSource.body)).toBe(403);
    const noPrefix = await asAttempt(a3, { ...signal(a3, 'x'), sourceIdentity: 'signal:x' });
    expect(noPrefix.status).toBe(403);
    const foreignRun = await asAttempt(a3, signal(a3, 'x', { scopeRefs: { runId: other.runId } }));
    expect(foreignRun.status).toBe(403);
    const foreignExecution = await asAttempt(
      a3,
      signal(a3, 'x', { scopeRefs: { executionId: other.executionId } }),
    );
    expect(foreignExecution.status).toBe(403);
    for (const executionId of [a3.runId, a3.runId.toUpperCase(), randomUUID()]) {
      const invalidExecution = signal(a3, `invalid-execution:${executionId}`, {
        scopeRefs: { executionId },
      });
      const refused = await asAttempt(a3, invalidExecution);
      expect(refused.status, JSON.stringify(refused.body)).toBe(403);
      expect(refused.body['code']).toBe('permission_denied');
      expect((await rows(String(invalidExecution['sourceIdentity']))).rows).toHaveLength(0);
      const invalidExecutionEvents = await stack.ownerQuery(
        `SELECT event_type FROM core.events WHERE payload->>'sourceIdentity' = $1`,
        [invalidExecution['sourceIdentity']],
      );
      expect(invalidExecutionEvents.rows).toHaveLength(0);
    }
    const ownExecution = await asAttempt(
      a3,
      signal(a3, 'own-execution', { scopeRefs: { executionId: a3.executionId } }),
    );
    expect(ownExecution.status, JSON.stringify(ownExecution.body)).toBe(201);
    const ownExecutionScope = await stack.ownerQuery(
      `SELECT scope_refs->>'executionId' AS execution FROM core.signals WHERE source_identity = $1`,
      [`run:${a3.runId}:signal:own-execution`],
    );
    expect(ownExecutionScope.rows).toEqual([{ execution: a3.executionId }]);
    for (const scopeRefs of [
      { actionId: randomUUID() },
      { workItemId: randomUUID() },
      { attemptId: a3.attemptId },
    ]) {
      const refused = await asAttempt(a3, signal(a3, 'x', { scopeRefs }));
      expect(refused.status, JSON.stringify(scopeRefs)).toBe(403);
    }
    const otherSignal = await asAttempt(other, signal(other, 'theirs'));
    expect(otherSignal.status, JSON.stringify(otherSignal.body)).toBe(201);
    const supersede = await asAttempt(
      a3,
      signal(a3, 'x', { supersededSignalId: (otherSignal.body['signal'] as Body)['signalId'] }),
    );
    expect(supersede.status).toBe(403);
    const related = await asAttempt(
      a3,
      signal(a3, 'x', { relatedObjects: [{ objectId: other.runId, roleName: 'peer' }] }),
    );
    expect(related.status).toBe(403);
    expect((await rows(`run:${other.runId}:signal:theirs`)).rows).toMatchObject([
      { status: 'active' },
    ]);
    // A body tenantId is not an input: the parser drops it and the tenant stays the attempt's.
    const bodyTenant = await asAttempt(a3, signal(a3, 'body-tenant', { tenantId: tenantB }));
    expect(bodyTenant.status, JSON.stringify(bodyTenant.body)).toBe(201);
    expect((await rows(`run:${a3.runId}:signal:body-tenant`)).rows).toMatchObject([
      { tenant: tenantA, run: a3.runId },
    ]);

    // ---- Fail closed: no attempt token, a wrong token, another worker's bearer, a stale generation. ----
    const body = signal(a3, 'closed');
    expect((await stack.post(SIGNALS, body, stack.worker('worker-1', randomUUID()))).status).toBe(
      401,
    );
    expect(
      (
        await stack.post(
          SIGNALS,
          body,
          stack.workerAttempt('f'.repeat(64), randomUUID(), 'worker-1'),
        )
      ).status,
    ).toBe(401);
    expect(
      (await stack.post(SIGNALS, body, stack.workerAttempt(a3.token, randomUUID(), 'worker-2')))
        .status,
    ).toBe(401);
    await stack.ownerQuery(
      'UPDATE core.queue SET generation = generation + 1 WHERE item_id = $1::uuid',
      [a3.itemId],
    );
    const stale = await asAttempt(a3, body);
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    expect(stale.body['code']).toBe('stale_attempt');
    await stack.ownerQuery(
      'UPDATE core.queue SET generation = generation - 1 WHERE item_id = $1::uuid',
      [a3.itemId],
    );
    expect((await rows(String(body['sourceIdentity']))).rows).toHaveLength(0);

    // ---- The client OIDC bearer keeps the unchanged client path. ----
    const client = await stack.post(
      SIGNALS,
      {
        ...signal(a3, 'client'),
        sourceIdentity: `client:${randomUUID()}`,
        scopeRefs: {},
      },
      stack.ada(randomUUID()),
    );
    expect(client.status, JSON.stringify(client.body)).toBe(201);
  } finally {
    await stack.stop();
  }
});
