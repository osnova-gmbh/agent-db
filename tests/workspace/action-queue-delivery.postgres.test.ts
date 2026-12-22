import { createHash, randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createCoordinatorCommandPort } from '../../packages/database/src/commands/coordinator.ts';
import { configureActionProviders } from '../../services/agentdb/src/wiring/action-providers.ts';
import {
  dispatchPendingActions,
  reconcilePendingActions,
} from '../../services/coordinator/src/actions.ts';
import type {
  ActionProviderAdapter,
  ProviderDispatchRequest,
} from '../../services/coordinator/src/provider.ts';
import { createProviderRegistry } from '../../services/coordinator/src/provider-registry.ts';
import { startActionArtifactStack } from './action-artifact-stack.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

it('delivers actions through the coordinator action queue and the provider dispatch routes', async () => {
  const stack = await startActionArtifactStack({
    project: 'action-queue-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const tenantA = stack.ids.tenantA!;
    const queue = stack.actionQueue!;
    const commands = createCoordinatorCommandPort({
      query: (text, values) => stack.coordinatorQuery(text, values),
    });
    const op = (operation: string, requiresApproval = false) => ({
      operation,
      idempotent: true,
      hasStatusLookup: true,
      requiresApproval,
      riskClass: 'low',
    });
    // The fake 'test' provider has no configured resource: its actions carry no manifest.
    for (const operation of [op('charge'), op('approve_me', true), op('compensate')])
      await commands.execute({
        name: 'coordinator.providers.operation',
        input: { provider: 'test', ...operation },
        fence: 'host-configuration',
      });
    await configureActionProviders(
      commands,
      createProviderRegistry({}),
      JSON.stringify([
        {
          tenantId: tenantA,
          provider: 'acme',
          credentialAccount: 'ledger',
          resourceKey: 'acme-ledger',
          endpoint: 'http://127.0.0.1:9/acme',
          agentDbBaseUrl: stack.apiBaseUrl(),
          operations: [op('post')],
        },
      ]),
      true,
    );

    // A manifest-bound provider uses its single-use dispatch token against the real routes.
    const seen: Record<string, { status: number; body: unknown }> = {};
    const acme: ActionProviderAdapter = {
      async dispatch(request: ProviderDispatchRequest) {
        const auth = {
          authorization: 'Bearer ' + String(request.dispatchToken),
          'x-agentdb-correlation-id': randomUUID(),
          'idempotency-key': randomUUID(),
        };
        const base = '/v1/provider-dispatches/' + String(request.attemptId);
        seen['get'] = await stack.get(base, auth);
        const dispatch = seen['get'].body as Record<string, unknown>;
        const inputArtifact = dispatch['inputArtifact'] as Record<string, unknown>;
        const bytes = await fetch(
          stack.apiBaseUrl() +
            base +
            '/artifacts/' +
            String(inputArtifact['artifactId']) +
            '/bytes',
          { headers: auth },
        );
        seen['bytes'] = { status: bytes.status, body: await bytes.text() };
        const commitment = { generation: dispatch['generation'], inputSha256: request.inputSha256 };
        seen['validate'] = await stack.post(base + '/validate', commitment, auth);
        seen['consume'] = await stack.post(base + '/consume', commitment, auth);
        const evidence = '{"posted":true}';
        seen['evidence'] = await stack.post(
          base + '/evidence',
          {
            generation: dispatch['generation'],
            mediaType: 'application/json',
            content: evidence,
            sha256: sha256(evidence),
          },
          auth,
        );
        seen['token'] = { status: 0, body: request.dispatchToken };
        return { status: 'succeeded' };
      },
      async lookupStatus() {
        return 'unknown';
      },
    };
    const providers = createProviderRegistry({ test: stack.provider, acme });

    const prepare = async (body: Record<string, unknown>) => {
      const prepared = await stack.post(
        '/v1/actions',
        { credentialAccount: 'ledger', idempotencyKey: randomUUID(), ...body },
        stack.ada(randomUUID()),
      );
      expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
      return prepared.body;
    };
    const state = async (actionId: unknown) =>
      (
        await stack.ownerQuery(
          `SELECT lifecycle, version::int, review_reason FROM core.actions
            WHERE tenant_id=$1 AND action_id=$2`,
          [tenantA, actionId],
        )
      ).rows[0];
    const jobs = async (actionId: unknown) =>
      (
        await stack.ownerQuery(
          `SELECT kind, transition_version::int AS version, queue_name,
              pgboss_job_id IS NOT NULL AS bound
             FROM core.action_queue_jobs WHERE tenant_id=$1 AND action_id=$2
            ORDER BY transition_version, kind`,
          [tenantA, actionId],
        )
      ).rows;

    // 1. Manifest-bound dispatch: token, artifact read, validate, consume, evidence, success.
    const manifest = JSON.stringify({ entries: [{ amount: '12.00' }] });
    const artifact = await finalizeArtifactViaApi(stack, manifest, randomUUID(), {
      mediaType: 'application/json',
    });
    const bound = await prepare({
      provider: 'acme',
      operation: 'post',
      inputArtifactId: artifact.artifactId,
      inputSha256: artifact.sha256,
    });
    expect(bound).toMatchObject({
      lifecycle: 'prepared',
      inputArtifact: { sha256: artifact.sha256 },
    });
    expect(await jobs(bound['actionId'])).toEqual([
      { kind: 'dispatch', version: 1, queue_name: 'agentdb.action.dispatch', bound: true },
    ]);
    expect(await dispatchPendingActions(queue, providers)).toBe(1);
    expect(seen['get']?.status, JSON.stringify(seen['get'])).toBe(200);
    expect(seen['get']?.body).toMatchObject({
      actionId: bound['actionId'],
      lifecycle: 'dispatching',
      tenantId: tenantA,
      generation: 1,
      kind: 'dispatch',
      resourceKey: 'acme-ledger',
      consumed: false,
      requestScope: 'tenant',
    });
    expect(seen['bytes']).toEqual({ status: 200, body: manifest });
    expect(seen['validate']?.body).toMatchObject({ valid: true, consumed: false });
    expect(seen['consume']?.body).toMatchObject({ consumed: true });
    expect(seen['evidence']?.status, JSON.stringify(seen['evidence'])).toBe(201);
    expect(await state(bound['actionId'])).toMatchObject({ lifecycle: 'succeeded' });
    // The token died with its delivery.
    const replay = await stack.get(
      '/v1/provider-dispatches/' +
        String(seen['get']?.body && (seen['get'].body as Record<string, unknown>)['attemptId']),
      {
        authorization: 'Bearer ' + String(seen['token']?.body),
        'x-agentdb-correlation-id': randomUUID(),
      },
    );
    expect(replay.status, JSON.stringify(replay.body)).toBe(409);
    expect(replay.body['code']).toBe('stale_attempt');
    const proof = await stack.ownerQuery(
      `SELECT (SELECT count(*)::int FROM core.action_evidence_artifacts WHERE tenant_id=$1 AND action_id=$2) AS evidence,
         (SELECT count(*)::int FROM core.provider_resource_ownership WHERE tenant_id=$1) AS locks,
         (SELECT array_agg(status || ':' || coalesce(outcome, '-')) FROM core.action_attempts
           WHERE tenant_id=$1 AND action_id=$2) AS attempts`,
      [tenantA, bound['actionId']],
    );
    expect(proof.rows[0]).toEqual({ evidence: 1, locks: 0, attempts: ['succeeded:applied'] });

    // 2. An unconfirmed dispatch is reconciled through the reconcile queue, then compensated.
    const charge = await prepare({
      provider: 'test',
      operation: 'charge',
      inputSha256: sha256('c'),
    });
    stack.provider.nextDispatch.set('charge:' + String(charge['idempotencyKey']), 'timeout');
    expect(await dispatchPendingActions(queue, providers)).toBe(1);
    expect(await state(charge['actionId'])).toMatchObject({ lifecycle: 'reconciliation_required' });
    expect((await jobs(charge['actionId'])).map((j) => [j.kind, j.bound])).toEqual([
      ['dispatch', true],
      ['reconcile', true],
    ]);
    stack.provider.nextStatus.set('charge:' + String(charge['idempotencyKey']), 'applied');
    expect(await reconcilePendingActions(queue, providers)).toBe(1);
    const settled = await state(charge['actionId']);
    expect(settled).toMatchObject({ lifecycle: 'succeeded' });
    const compensation = await stack.post(
      `/v1/actions/${String(charge['actionId'])}/compensate`,
      { expectedVersion: settled.version, inputSha256: sha256('undo') },
      stack.ada(randomUUID()),
    );
    expect(compensation.status, JSON.stringify(compensation.body)).toBe(201);
    expect(compensation.body).toMatchObject({
      lifecycle: 'prepared',
      operation: 'compensate',
      compensatesActionId: charge['actionId'],
    });
    expect(await jobs(compensation.body['actionId'])).toEqual([
      { kind: 'dispatch', version: 1, queue_name: 'agentdb.action.dispatch', bound: true },
    ]);
    expect(await dispatchPendingActions(queue, providers)).toBe(1);
    expect(await state(compensation.body['actionId'])).toMatchObject({ lifecycle: 'succeeded' });

    // 3. Approval: the review job is bound on prepare, the dispatch job on approval.
    const approval = await prepare({
      provider: 'test',
      operation: 'approve_me',
      inputSha256: sha256('a'),
    });
    expect(approval).toMatchObject({ lifecycle: 'awaiting_approval' });
    expect(await jobs(approval['actionId'])).toEqual([
      {
        kind: 'review',
        version: 1,
        queue_name: 'agentdb.action.review.' + tenantA,
        bound: true,
      },
    ]);
    expect(await dispatchPendingActions(queue, providers)).toBe(0);
    const approved = await stack.post(
      `/v1/actions/${String(approval['actionId'])}/approve`,
      { expectedVersion: 1 },
      stack.approver(randomUUID()),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect((await jobs(approval['actionId'])).map((j) => [j.kind, j.version, j.bound])).toEqual([
      ['review', 1, true],
      ['dispatch', 2, true],
    ]);

    // 4. A live claim: heartbeat, a refused dead release, then settlement.
    const claim = await queue.claim('dispatch');
    expect(claim).toMatchObject({
      actionId: approval['actionId'],
      generation: 1,
      provider: 'test',
    });
    await queue.heartbeat(claim!);
    await queue.releaseIfDead(claim!);
    expect(await state(approval['actionId'])).toMatchObject({ lifecycle: 'dispatched' });
    await queue.settle(claim!, 'dispatch', 'succeeded');
    expect(await state(approval['actionId'])).toMatchObject({ lifecycle: 'succeeded' });
    await expect(queue.settle(claim!, 'dispatch', 'succeeded')).rejects.toThrow(/stale_attempt/);
    expect(
      await commands.execute({
        name: 'coordinator.actions.release_dead',
        input: { limit: 20 },
        fence: 'maintenance',
      }),
    ).toEqual([]);

    // 5. Another tenant's credential sees none of these actions.
    const foreign = await stack.post(
      `/v1/actions/${String(charge['actionId'])}/compensate`,
      { expectedVersion: settled.version, inputSha256: sha256('undo') },
      stack.bev(randomUUID()),
    );
    expect(foreign.status).toBe(404);
    const events = await stack.ownerQuery(
      `SELECT event_type, count(*)::int AS n FROM core.events WHERE tenant_id=$1
        AND event_type IN ('action.dispatching','action.dispatch_consumed','action.succeeded',
          'action.unknown','action.reconciliation_required') GROUP BY event_type ORDER BY 1`,
      [tenantA],
    );
    expect(Object.fromEntries(events.rows.map((r) => [r.event_type, r.n]))).toEqual({
      'action.dispatch_consumed': 1,
      'action.dispatching': 4,
      'action.reconciliation_required': 1,
      'action.succeeded': 4,
      'action.unknown': 1,
    });
  } finally {
    await stack.stop();
  }
}, 180000);
