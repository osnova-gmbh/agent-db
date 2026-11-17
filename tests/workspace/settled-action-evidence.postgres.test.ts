import { createHash, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoordinatorActionClaim } from '../../packages/application/src/index.ts';
import { RELEASE_MANIFEST } from '../../packages/platform-runtime/src/release-manifest.ts';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  finalizeArtifactViaApi,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

const BASE = 'http://127.0.0.1:18177';
const sha = (content: string) => createHash('sha256').update(content).digest('hex');

describe('settled action evidence projection', () => {
  let stack: ClaimMaterializationStack;

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-settled-action-evidence',
      port: 55531,
      adminPort: 18177,
    });
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
       VALUES($1,gen_random_uuid(),$2,'action.execute','{}')`,
      [stack.ids.tenantA, stack.ids.worker1],
    );
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function configure(key: string) {
    await stack.coordinatorQuery('SELECT core.cmd_configure_provider_resource($1,$2,$3,$4)', [
      stack.ids.tenantA,
      'test',
      key,
      key,
    ]);
  }

  async function prepare(key: string) {
    await configure(key);
    const input = await finalizeArtifactViaApi(stack, JSON.stringify({ key }), key, {
      mediaType: 'application/json',
    });
    const response = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: key,
        operation: 'succeed',
        idempotencyKey: key,
        inputSha256: input.sha256,
        inputArtifactId: input.artifactId,
      },
      stack.ada('prepare-' + key),
    );
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return String(response.body['actionId']);
  }

  async function claim(kind: 'dispatch' | 'reconcile', actionId: string) {
    const delivery = await stack.actionQueue!.claim(kind);
    expect(delivery?.actionId).toBe(actionId);
    if (!delivery) throw new Error('Expected exact fixture delivery');
    return delivery;
  }

  async function providerCall(delivery: CoordinatorActionClaim, suffix: string, body: unknown) {
    const response = await fetch(BASE + '/v1/provider-dispatches/' + delivery.attemptId + suffix, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + delivery.dispatchToken,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: (await response.json()) as Record<string, unknown> };
  }

  async function consume(delivery: CoordinatorActionClaim) {
    const response = await providerCall(delivery, '/consume', {
      generation: delivery.generation,
      inputSha256: delivery.inputSha256,
    });
    expect(response.status).toBe(200);
    expect(response.body['consumed']).toBe(true);
  }

  async function evidence(delivery: CoordinatorActionClaim, label: string) {
    const content = JSON.stringify({ schema: 'fixture.provider-result.v1', label });
    const response = await providerCall(delivery, '/evidence', {
      generation: delivery.generation,
      mediaType: 'application/json',
      sha256: sha(content),
      content,
    });
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return { ref: response.body, content };
  }

  async function projection(actionId: string) {
    const response = await stack.get('/v1/actions/' + actionId, stack.ada('read-' + randomUUID()));
    expect(response.status).toBe(200);
    return response.body;
  }

  async function reconciled(actionId: string) {
    const dispatch = await claim('dispatch', actionId);
    await consume(dispatch);
    const original = await evidence(dispatch, 'unknown-original-dispatch');
    await stack.actionQueue!.settle(dispatch, 'dispatch', 'unknown');
    const reconciliation = await claim('reconcile', actionId);
    const applied = await evidence(reconciliation, 'applied-reconciliation');
    await stack.actionQueue!.settle(reconciliation, 'reconcile', 'applied');
    return { dispatch, reconciliation, original, applied };
  }

  it('publishes wire surface 211 with physical head 216 and settled guards', async () => {
    expect(RELEASE_MANIFEST.components.schema).toBe('000217__operator_bootstrap');
  it('publishes wire surface 211 with physical head 276 and settled guards', async () => {
    expect(RELEASE_MANIFEST.components.schema).toBe('000211__universal_policy_release');
    expect(RELEASE_MANIFEST.core.migrations).toContain(
      '000198__settled_action_evidence_projection',
    );
    expect(RELEASE_MANIFEST.core.migrations).toContain('000199__settled_dispatch_queue_guard');
    expect(RELEASE_MANIFEST.core.migrations.at(-1)).toBe('000350__tenant_purge_domain_schemas');
    const rows = await stack.ownerQuery(
      `SELECT version FROM core.component_versions WHERE component='schema'`,
    );
    expect(rows.rows[0]?.['version']).toBe(RELEASE_MANIFEST.components.schema);
  });

  it('returns only the settled applied proof through public and work-bound reads', async () => {
    const key = 'settled-worker-evidence';
    await configure(key);
    const admitted = await acceptQueryWithFinalizedInput(stack, key, '{"work":"fixture"}');
    const { resource: worker } = await claimAndParse(
      stack,
      String(admitted.query.body['dispatchId']),
      key,
    );
    const execution = await stack.post(
      '/v1/worker/attempts/' + worker.attemptId + '/executions',
      { generation: worker.generation },
      stack.workerAttempt(worker.token, key + '-execution'),
    );
    expect(execution.status).toBe(201);
    const input = await stack.post(
      '/v1/worker/executions/' + execution.body['executionId'] + '/artifacts',
      {
        generation: worker.generation,
        mediaType: 'application/json',
        content: '{"plan":"fixture"}',
      },
      stack.workerAttempt(worker.token, key + '-input'),
    );
    expect(input.status).toBe(201);
    const actionKey = {
      provider: 'test',
      credentialAccount: key,
      operation: 'succeed',
      idempotencyKey: key,
    };
    const prepared = await stack.post(
      '/v1/worker/executions/' + execution.body['executionId'] + '/actions',
      {
        ...actionKey,
        generation: worker.generation,
        inputSha256: input.body['sha256'],
        inputArtifactId: input.body['artifactId'],
      },
      stack.workerAttempt(worker.token, key + '-prepare'),
    );
    expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
    const actionId = String(prepared.body['actionId']);
    const saved = await reconciled(actionId);
    const before = await stack.ownerQuery(
      'SELECT to_jsonb(a) AS row FROM core.actions a WHERE action_id=$1',
      [actionId],
    );
    expect(before.rows[0]?.['row']['current_attempt_id']).toBeNull();
    const publicAction = await projection(actionId);
    expect(publicAction['lifecycle']).toBe('succeeded');
    expect(publicAction['evidenceArtifacts']).toEqual([saved.applied.ref]);
    expect(publicAction['evidenceArtifacts']).not.toContainEqual(saved.original.ref);
    const lookup = await stack.post(
      '/v1/worker/attempts/' + worker.attemptId + '/actions/lookup',
      actionKey,
      stack.workerAttempt(worker.token, key + '-lookup'),
    );
    expect(lookup.status).toBe(200);
    expect(lookup.body['evidenceArtifacts']).toEqual([saved.applied.ref]);
    const bytes = await fetch(
      BASE +
        '/v1/worker/attempts/' +
        worker.attemptId +
        '/artifacts/' +
        saved.applied.ref['artifactId'] +
        '/bytes',
      {
        headers: stack.workerAttempt(worker.token, key + '-proof'),
      },
    );
    expect(bytes.status).toBe(200);
    expect(await bytes.text()).toBe(saved.applied.content);
    const denied = await stack.get('/v1/actions/' + actionId, stack.bev(key + '-other-tenant'));
    expect(denied.status).toBe(404);
    expect(
      (
        await stack.ownerQuery('SELECT to_jsonb(a) AS row FROM core.actions a WHERE action_id=$1', [
          actionId,
        ])
      ).rows,
    ).toEqual(before.rows);
  }, 120_000);

  it('preserves current dispatch evidence and never falls back to historical dispatch', async () => {
    const actionId = await prepare('settled-current-dispatch');
    const dispatch = await claim('dispatch', actionId);
    await consume(dispatch);
    const saved = await evidence(dispatch, 'immediate-success');
    await stack.actionQueue!.settle(dispatch, 'dispatch', 'succeeded');
    expect((await projection(actionId))['evidenceArtifacts']).toEqual([saved.ref]);
    await stack.ownerQuery('UPDATE core.actions SET current_attempt_id=NULL WHERE action_id=$1', [
      actionId,
    ]);
    expect((await projection(actionId))['evidenceArtifacts']).toEqual([]);
  }, 60_000);

  it('fails closed for incomplete, nonapplied, or missing settled reconciliation evidence', async () => {
    const actionId = await prepare('settled-proof-boundaries');
    const saved = await reconciled(actionId);
    for (const [state, outcome, completed] of [
      ['succeeded', 'unknown', true],
      ['succeeded', 'not_applied', true],
      ['failed', 'applied', true],
      ['active', 'applied', true],
      ['succeeded', 'applied', false],
    ] as const) {
      await stack.ownerQuery(
        `UPDATE core.action_attempts SET lifecycle=$2,outcome=$3,
         completed_at=CASE WHEN $4::boolean THEN clock_timestamp() ELSE NULL END WHERE attempt_id=$1`,
        [saved.reconciliation.attemptId, state, outcome, completed],
      );
      expect((await projection(actionId))['evidenceArtifacts']).toEqual([]);
    }
    await stack.ownerQuery(
      `UPDATE core.action_attempts SET lifecycle='succeeded',outcome='applied',completed_at=clock_timestamp() WHERE attempt_id=$1`,
      [saved.reconciliation.attemptId],
    );
    expect((await projection(actionId))['evidenceArtifacts']).toEqual([saved.applied.ref]);
    await stack.ownerQuery('DELETE FROM core.action_evidence_artifacts WHERE attempt_id=$1', [
      saved.reconciliation.attemptId,
    ]);
    expect((await projection(actionId))['evidenceArtifacts']).toEqual([]);
  }, 60_000);

  it('never exposes an older applied proof behind a newer unknown reconciliation', async () => {
    const actionId = await prepare('settled-latest-only');
    const saved = await reconciled(actionId);
    await stack.ownerQuery(
      `INSERT INTO core.action_attempts(tenant_id,attempt_id,action_id,kind,generation,lifecycle,outcome,completed_at)
       VALUES($1,$2,$3,'reconciliation',$4,'succeeded','unknown',clock_timestamp())`,
      [stack.ids.tenantA, randomUUID(), actionId, saved.reconciliation.generation + 1],
    );
    expect((await projection(actionId))['evidenceArtifacts']).toEqual([]);
    // Explicit current-attempt selection remains authoritative even with history.
    await stack.ownerQuery('UPDATE core.actions SET current_attempt_id=$2 WHERE action_id=$1', [
      actionId,
      saved.dispatch.attemptId,
    ]);
    expect((await projection(actionId))['evidenceArtifacts']).toEqual([saved.original.ref]);
  }, 60_000);

  it('does not project settled historical evidence for unknown, review, retry or failed states', async () => {
    const actionId = await prepare('settled-nonterminal-history');
    await reconciled(actionId);
    for (const lifecycle of [
      'reconciliation_required',
      'review_required',
      'retry_authorized',
      'failed',
    ]) {
      await stack.ownerQuery('UPDATE core.actions SET lifecycle=$2 WHERE action_id=$1', [
        actionId,
        lifecycle,
      ]);
      expect((await projection(actionId))['evidenceArtifacts']).toEqual([]);
    }
  }, 60_000);
});
