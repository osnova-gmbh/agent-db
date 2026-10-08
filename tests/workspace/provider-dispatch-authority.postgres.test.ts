import './existing-postgres.setup.ts';
import { createHash, randomUUID } from 'node:crypto';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import pg from 'pg';
import type { CoordinatorActionClaim } from '../../packages/application/src/index.ts';
import { processingFixture } from './durable-processing.helpers.ts';
import {
  startClaimMaterializationStack,
  acceptQueryWithFinalizedInput,
  claimAndParse,
  finalizeArtifactViaApi,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
type Dispatch = CoordinatorActionClaim;
describe('provider dispatch authority', () => {
  let stack: ClaimMaterializationStack;
  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-provider-authority',
      port: 55524,
      adminPort: 18174,
    });
    await stack.ownerQuery(
      "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1,gen_random_uuid(),$2,'action.execute','{}')",
      [stack.ids.tenantA, stack.ids.worker1],
    );
  }, 240000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);
  async function configure(account: string, resource = account) {
    await stack.coordinatorQuery('SELECT core.cmd_configure_provider_resource($1,$2,$3,$4)', [
      stack.ids.tenantA,
      'test',
      account,
      resource,
    ]);
  }
  async function prepare(key: string, account = key, operation = 'succeed') {
    await configure(account);
    const input = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ key, plan: 'fixture' }),
      'provider-' + key,
      { mediaType: 'application/json' },
    );
    const body = {
      provider: 'test',
      credentialAccount: account,
      operation,
      idempotencyKey: key,
      inputSha256: input.sha256,
      inputArtifactId: input.artifactId,
      inputAttachments: [],
    };
    const response = await stack.post('/v1/actions', body, stack.ada('prepare-' + key));
    expect(response.status, JSON.stringify(response.body)).toBe(201);
    return { action: response.body, input, body };
  }
  async function claims() {
    const claim = await stack.actionQueue!.claim('dispatch');
    return claim ? [claim] : [];
  }
  async function call(d: Dispatch, suffix: string, body?: unknown) {
    const r = await fetch(stack.apiBaseUrl() + '/v1/provider-dispatches/' + d.attemptId + suffix, {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: 'Bearer ' + d.dispatchToken,
        'content-type': 'application/json',
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return {
      status: r.status,
      body: (await r.json()) as Record<string, unknown>,
    };
  }
  async function consume(d: Dispatch) {
    return call(d, '/consume', {
      generation: d.generation,
      inputSha256: d.inputSha256,
    });
  }
  async function evidence(d: Dispatch, label: string) {
    const content = JSON.stringify({
      schema_version: 'invoice.provider-result.v1',
      status: label,
    });
    const r = await call(d, '/evidence', {
      generation: d.generation,
      mediaType: 'application/json',
      sha256: sha(content),
      content,
    });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    return r.body;
  }
  async function record(d: Dispatch, lifecycle: string) {
    await stack.actionQueue!.settle(d, 'dispatch', lifecycle);
    return (
      await stack.ownerQuery(
        'SELECT core.action_json(a) AS result FROM core.actions a WHERE a.action_id=$1::uuid',
        [d.actionId],
      )
    ).rows[0].result as Record<string, unknown>;
  }
  it('serializes provider consumption with recovery freeze', async () => {
    const prepared = await prepare('freeze-consume-authority');
    const delivery = (await claims()).find((claim) => claim.actionId === prepared.action.actionId);
    expect(delivery).toBeDefined();
    const d = delivery!;
    const connection = {
      ...stack.apiConnection,
      user: 'agentdb_api',
    };
    const consumer = new pg.Client(connection);
    const freezer = new pg.Client(connection);
    await consumer.connect();
    await freezer.connect();
    let consumerOpen = false;
    try {
      const alias = await stack.ownerQuery(
        `SELECT has_function_privilege('agentdb_api',
          'core.cmd_validate_provider_dispatch_before_freeze_guard(uuid,integer,text,text,boolean)',
          'EXECUTE') AS allowed`,
      );
      expect(alias.rows[0]?.['allowed']).toBe(false);
      await consumer.query('BEGIN');
      consumerOpen = true;
      const authority = await consumer.query(
        'SELECT core.cmd_get_provider_dispatch($1::uuid,$2) AS result',
        [d.attemptId, d.dispatchToken],
      );
      const identity = authority.rows[0]?.['result'] as Record<string, unknown>;
      await consumer.query(
        'SELECT core.begin_request($1,$2::uuid,$3::uuid,$4::uuid,$5::uuid,NULL)',
        [
          identity['requestScope'],
          identity['requestScope'] === 'tenant' ? identity['tenantId'] : null,
          identity['principalId'],
          randomUUID(),
          randomUUID(),
        ],
      );
      const committed = await consumer.query(
        'SELECT core.cmd_validate_provider_dispatch($1::uuid,$2,$3,$4,true) AS result',
        [d.attemptId, d.generation, d.inputSha256, d.dispatchToken],
      );
      expect(committed.rows[0]?.['result']).toMatchObject({ consumed: true });
      await freezer.query("SET lock_timeout='250ms'");
      await expect(freezer.query('SELECT core.enter_recovery_freeze()')).rejects.toMatchObject({
        code: '55P03',
      });
      await consumer.query('COMMIT');
      consumerOpen = false;
      await freezer.query('SELECT core.enter_recovery_freeze()');
      const frozen = await consume(d);
      expect([403, 503]).toContain(frozen.status);
      const direct = freezer.query(
        'SELECT core.cmd_validate_provider_dispatch($1::uuid,$2,$3,$4,true)',
        [d.attemptId, d.generation, d.inputSha256, d.dispatchToken],
      );
      await expect(direct).rejects.toMatchObject({
        message: 'permission_denied',
        detail: 'recovery freeze',
      });
      await expect(
        freezer.query(
          'SELECT core.cmd_validate_provider_dispatch($1::uuid,$2,$3,$4,NULL::boolean)',
          [d.attemptId, d.generation, d.inputSha256, d.dispatchToken],
        ),
      ).rejects.toMatchObject({
        message: 'validation_failed',
        detail: 'provider consume mode',
      });
      const events = await stack.ownerQuery(
        `SELECT count(*)::integer AS n FROM core.events
          WHERE type_key='action.dispatch_consumed' AND payload->>'attemptId'=$1`,
        [d.attemptId],
      );
      expect(events.rows[0]?.['n']).toBe(1);
    } finally {
      if (consumerOpen) await consumer.query('ROLLBACK').catch(() => undefined);
      await stack.ownerQuery(
        "UPDATE core.recovery_state SET mode='active' WHERE state_key='singleton'",
      );
      await consumer.end();
      await freezer.end();
    }
    expect((await consume(d)).body.consumed).toBe(false);
  }, 120_000);

  it('requires approval, validates exact refs, and consumes only once across concurrent callers', async () => {
    const p = await prepare('approved-authority', 'approved-authority', 'approve_me');
    expect((await claims()).some((d) => d.actionId === p.action.actionId)).toBe(false);
    const approved = await stack.post(
      '/v1/actions/' + p.action.actionId + '/approve',
      { expectedVersion: p.action.version },
      stack.approver('approval'),
    );
    expect(approved.status).toBe(200);
    const d = (await claims()).find((x) => x.actionId === p.action.actionId)!;
    expect(Boolean(d)).toBe(true);
    const context = await call(d, '');
    expect(context.status).toBe(200);
    expect(context.body.inputArtifact).toMatchObject({
      artifactId: p.input.artifactId,
      sha256: p.input.sha256,
    });
    expect(
      (
        await call(d, '/validate', {
          generation: d.generation,
          inputSha256: '0'.repeat(64),
        })
      ).status,
    ).toBe(409);
    const unrelated = await finalizeArtifactViaApi(stack, 'unrelated', 'unrelated-provider');
    expect((await call(d, '/artifacts/' + unrelated.artifactId + '/bytes')).status).toBe(404);
    const consumed = await Promise.all([consume(d), consume(d)]);
    expect(consumed.map((x) => x.body.consumed).sort()).toEqual([false, true]);
    const ref = await evidence(d, 'succeeded');
    const writes = vi.spyOn(stack.store, 'write');
    expect(await evidence(d, 'succeeded')).toEqual(ref);
    expect(writes).not.toHaveBeenCalled();
    writes.mockRestore();
    const done = await record(d, 'succeeded');
    expect(done.lifecycle).toBe('succeeded');
    expect(done.evidenceArtifacts).toEqual([ref]);
    expect([401, 409]).toContain((await consume(d)).status);
    const replay = await stack.post('/v1/actions', p.body, stack.ada('prepare-approved-authority'));
    expect(replay.body.actionId).toBe(d.actionId);
    expect(
      (
        await stack.post(
          '/v1/actions',
          {
            ...p.body,
            inputAttachments: [
              {
                artifactId: unrelated.artifactId,
                sha256: unrelated.sha256,
                byteLength: unrelated.byteLength,
                mediaType: unrelated.mediaType,
              },
            ],
          },
          stack.ada('prepare-approved-authority'),
        )
      ).status,
    ).toBe(409);
  }, 60000);
  it('retains uncertain resource ownership across aliases and rejects unfounded success', async () => {
    const p = await prepare('quarantine-a');
    await configure('quarantine-b', 'quarantine-a');
    const input = await finalizeArtifactViaApi(stack, '{"plan":"second"}', 'quarantine-second', {
      mediaType: 'application/json',
    });
    const b = await stack.post(
      '/v1/actions',
      {
        provider: 'test',
        credentialAccount: 'quarantine-b',
        operation: 'succeed',
        idempotencyKey: 'quarantine-b',
        inputSha256: input.sha256,
        inputArtifactId: input.artifactId,
      },
      stack.ada('quarantine-b'),
    );
    expect(b.status).toBe(201);
    const d = (await claims()).find((x) => x.actionId === p.action.actionId)!;
    expect(Boolean(d)).toBe(true);
    expect((await consume(d)).body.consumed).toBe(true);
    // No evidence: a provider success assertion must remain unknown.
    const unknown = await record(d, 'succeeded');
    expect(unknown.lifecycle).toBe('reconciliation_required');
    expect((await claims()).some((x) => x.actionId === b.body.actionId)).toBe(false);
    expect(
      (
        await stack.ownerQuery(
          'SELECT quarantined FROM core.provider_resource_ownership WHERE resource_key=$1',
          ['quarantine-a'],
        )
      ).rows[0].quarantined,
    ).toBe(true);
    const eligible = await prepare('eligible-after-blocked');
    const limited = await claims();
    expect(limited.map((x) => x.actionId)).toEqual([eligible.action.actionId]);
    const r = await stack.actionQueue!.claim('reconcile');
    expect(r?.actionId).toBe(d.actionId);
    if (!r) throw new Error('reconciliation delivery was not fetched');
    expect((await consume(r)).status).toBe(403);
    await evidence(r, 'not_applied');
    await stack.actionQueue!.settle(r, 'reconcile', 'not_applied');
    const unresolved = (
      await stack.ownerQuery(
        'SELECT core.action_json(a) AS result FROM core.actions a WHERE a.action_id=$1::uuid',
        [r.actionId],
      )
    ).rows[0].result;
    expect(unresolved.lifecycle).toBe('reconciliation_required');
    expect((await claims()).some((x) => x.actionId === b.body.actionId)).toBe(false);
  }, 60000);
  it('binds worker lookup and evidence reads to the active work identity', async () => {
    await configure('worker-bound');
    const admitted = await acceptQueryWithFinalizedInput(stack, 'worker-bound', '{"work":"bound"}');
    const { resource: c } = await claimAndParse(
      stack,
      String(admitted.query.body.dispatchId),
      'worker-bound-claim',
    );
    const started = await stack.post(
      '/v1/worker/attempts/' + c.attemptId + '/executions',
      { generation: c.generation },
      stack.workerAttempt(c.token, 'worker-bound-exec'),
    );
    expect(started.status).toBe(201);
    const stored = await stack.post(
      '/v1/worker/executions/' + started.body.executionId + '/artifacts',
      {
        generation: c.generation,
        mediaType: 'application/json',
        content: '{"plan":"worker"}',
      },
      stack.workerAttempt(c.token, 'worker-bound-plan'),
    );
    expect(stored.status).toBe(201);
    const body = {
      provider: 'test',
      credentialAccount: 'worker-bound',
      operation: 'succeed',
      idempotencyKey: 'worker-bound',
      inputSha256: stored.body.sha256,
      inputArtifactId: stored.body.artifactId,
      generation: c.generation,
    };
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.execute'",
      [stack.ids.tenantA, stack.ids.worker1],
    );
    const withoutManifest = { ...body, inputArtifactId: undefined };
    expect(
      (
        await stack.post(
          '/v1/worker/executions/' + started.body.executionId + '/actions',
          withoutManifest,
          stack.workerAttempt(c.token, 'worker-no-grant'),
        )
      ).status,
    ).toBe(403);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=NULL WHERE tenant_id=$1 AND principal_id=$2 AND capability='action.execute'",
      [stack.ids.tenantA, stack.ids.worker1],
    );
    const action = await stack.post(
      '/v1/worker/executions/' + started.body.executionId + '/actions',
      body,
      stack.workerAttempt(c.token, 'worker-bound-prepare'),
    );
    expect(action.status, JSON.stringify(action.body)).toBe(201);
    const key = {
      provider: 'test',
      credentialAccount: 'worker-bound',
      operation: 'succeed',
      idempotencyKey: 'worker-bound',
    };
    const lookup = await stack.post(
      '/v1/worker/attempts/' + c.attemptId + '/actions/lookup',
      key,
      stack.workerAttempt(c.token, 'lookup'),
    );
    expect(lookup.body.actionId).toBe(action.body.actionId);
    const d = (await claims()).find((x) => x.actionId === action.body.actionId)!;
    expect((await consume(d)).body.consumed).toBe(true);
    const ref = await evidence(d, 'succeeded');
    await record(d, 'succeeded');
    const response = await fetch(
      stack.apiBaseUrl() +
        '/v1/worker/attempts/' +
        c.attemptId +
        '/artifacts/' +
        ref.artifactId +
        '/bytes',
      { headers: stack.workerAttempt(c.token, 'worker-evidence') },
    );
    expect(response.status).toBe(200);
    expect(sha(await response.text())).toBe(ref.sha256);
    const other = await acceptQueryWithFinalizedInput(stack, 'unrelated-work', '{"work":"other"}');
    const { resource: o } = await claimAndParse(
      stack,
      String(other.query.body.dispatchId),
      'unrelated-claim',
    );
    expect(
      (
        await stack.get(
          '/v1/worker/attempts/' + o.attemptId + '/actions/' + action.body.actionId,
          stack.workerAttempt(o.token, 'unrelated-action'),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await stack.get(
          '/v1/worker/attempts/' + o.attemptId + '/artifacts/' + ref.artifactId,
          stack.workerAttempt(o.token, 'unrelated-ref'),
        )
      ).status,
    ).toBe(404);
    await stack.expireFixtureAttempt(c.attemptId);
    expect([401, 409]).toContain(
      (
        await stack.get(
          '/v1/worker/attempts/' + c.attemptId + '/actions/' + action.body.actionId,
          stack.workerAttempt(c.token, 'stale-action'),
        )
      ).status,
    );
  }, 60000);

  it('wakes only the exact awaited action once, including the terminal-before-pause race', async () => {
    const fixture = processingFixture(stack);
    async function managed(key: string) {
      await configure(key);
      const { item } = await fixture.admit(key);
      const c = await fixture.claim(item, key + '-claim');
      const execution = await stack.post(
        '/v1/worker/attempts/' + c.attemptId + '/executions',
        { generation: c.generation },
        stack.workerAttempt(c.token, key + '-exec'),
      );
      expect(execution.status).toBe(201);
      const stored = await stack.post(
        '/v1/worker/executions/' + execution.body.executionId + '/artifacts',
        {
          generation: c.generation,
          mediaType: 'application/json',
          content: JSON.stringify({ key }),
        },
        stack.workerAttempt(c.token, key + '-manifest'),
      );
      expect(stored.status).toBe(201);
      async function action(suffix: string) {
        const response = await stack.post(
          '/v1/worker/executions/' + execution.body.executionId + '/actions',
          {
            generation: c.generation,
            provider: 'test',
            credentialAccount: key,
            operation: 'succeed',
            idempotencyKey: key + suffix,
            inputSha256: stored.body.sha256,
            inputArtifactId: stored.body.artifactId,
          },
          stack.workerAttempt(c.token, key + suffix),
        );
        expect(response.status, JSON.stringify(response.body)).toBe(201);
        return response.body;
      }
      async function checkpoint() {
        const response = await stack.post(
          '/v1/worker/executions/' + execution.body.executionId + '/checkpoints',
          {
            generation: c.generation,
            payload: {
              format: 'agentdb.checkpoint.v2',
              cursor: { kind: 'deterministic', value: key },
              completedActions: [],
              pendingWaits: [],
              pendingActions: [],
              resumeFormat: 'agentdb.checkpoint.v2',
            },
          },
          stack.workerAttempt(c.token, key + '-checkpoint'),
        );
        expect(response.status, JSON.stringify(response.body)).toBe(201);
        return response.body;
      }
      async function settle(
        awaited: Record<string, unknown>,
        reasonCode = 'awaiting_action',
        checkpointId?: string,
      ) {
        return stack.post(
          '/v1/worker/attempts/' + c.attemptId + '/processing-outcome',
          {
            generation: c.generation,
            outcome: 'paused',
            reasonCode,
            resultArtifactId: stored.body.artifactId,
            awaitedActionId: awaited.actionId,
            ...(checkpointId ? { checkpointId } : {}),
          },
          stack.workerAttempt(c.token, key + '-pause'),
        );
      }
      async function read() {
        return (
          await stack.get('/v1/processing-items/' + item.processingId, stack.ada(key + '-read'))
        ).body;
      }
      return {
        item,
        active: c,
        executionId: execution.body.executionId,
        action,
        checkpoint,
        settle,
        read,
      };
    }
    async function succeed(action: Record<string, unknown>) {
      const d = (await claims()).find((x) => x.actionId === action.actionId)!;
      expect(Boolean(d)).toBe(true);
      expect((await consume(d)).body.consumed).toBe(true);
      await evidence(d, 'succeeded');
      expect((await record(d, 'succeeded')).lifecycle).toBe('succeeded');
    }
    const normal = await managed('managed-wake');
    const prior = await normal.action('-ingest');
    await succeed(prior);
    const awaited = await normal.action('-assign');
    const resumeCheckpoint = await normal.checkpoint();
    const paused = await normal.settle(
      awaited,
      'awaiting_action',
      String(resumeCheckpoint.checkpointId),
    );
    expect(paused.status, JSON.stringify(paused.body)).toBe(200);
    expect((await normal.read()).state).toBe('paused');
    await stack.ownerQuery('SELECT core.wake_processing_for_action($1)', [prior.actionId]);
    expect((await normal.read()).state).toBe('paused');
    await succeed(awaited);
    const resumed = await normal.read();
    expect(resumed.state).toBe('queued');
    expect(resumed.attempts).toBe(0);
    expect(resumed.dispatchId).not.toBe(normal.item.dispatchId);
    const replacement = await fixture.claim(resumed, 'managed-wake-replacement');
    expect(replacement.runId).toBe(normal.active.runId);
    expect(replacement.workItemId).toBe(normal.active.workItemId);
    expect(replacement.processing?.processingId).toBe(normal.item.processingId);
    expect(replacement.resume).toMatchObject({
      artifactId: resumeCheckpoint.checkpointId,
      checkpointId: resumeCheckpoint.checkpointId,
      checkpointFormat: 'agentdb.checkpoint.v2',
      priorExecutionId: normal.executionId,
    });
    await stack.ownerQuery('SELECT core.wake_processing_for_action($1)', [awaited.actionId]);
    expect((await normal.read()).dispatchId).toBe(resumed.dispatchId);
    expect(
      (
        await stack.ownerQuery(
          "SELECT count(*)::int n FROM core.events WHERE type_key='processing.action_resumed' AND payload->'current'->>'processingId'=$1",
          [normal.item.processingId],
        )
      ).rows[0].n,
    ).toBe(1);
    const nextExecution = await stack.post(
      `/v1/worker/attempts/${replacement.attemptId}/executions`,
      { generation: replacement.generation },
      stack.workerAttempt(replacement.token, 'managed-wake-next-exec'),
    );
    expect(nextExecution.status).toBe(201);
    const nextEvidence = await stack.post(
      `/v1/worker/executions/${String(nextExecution.body.executionId)}/artifacts`,
      {
        generation: replacement.generation,
        mediaType: 'application/json',
        content: JSON.stringify({ key: 'managed-wake-next' }),
      },
      stack.workerAttempt(replacement.token, 'managed-wake-next-evidence'),
    );
    expect(nextEvidence.status).toBe(201);
    const nextAction = await stack.post(
      `/v1/worker/executions/${String(nextExecution.body.executionId)}/actions`,
      {
        generation: replacement.generation,
        provider: 'test',
        credentialAccount: 'managed-wake',
        operation: 'succeed',
        idempotencyKey: 'managed-wake-next-action',
        inputSha256: nextEvidence.body.sha256,
        inputArtifactId: nextEvidence.body.artifactId,
      },
      stack.workerAttempt(replacement.token, 'managed-wake-next-action'),
    );
    expect(nextAction.status).toBe(201);
    const legacyPause = await stack.post(
      `/v1/worker/attempts/${replacement.attemptId}/processing-outcome`,
      {
        generation: replacement.generation,
        outcome: 'paused',
        reasonCode: 'awaiting_action',
        resultArtifactId: nextEvidence.body.artifactId,
        awaitedActionId: nextAction.body.actionId,
      },
      stack.workerAttempt(replacement.token, 'managed-wake-next-pause'),
    );
    expect(legacyPause.status, JSON.stringify(legacyPause.body)).toBe(200);
    await succeed(nextAction.body);
    const legacyQueued = await normal.read();
    expect(legacyQueued.state).toBe('queued');
    const legacyReplacement = await fixture.claim(legacyQueued, 'managed-wake-legacy-replacement');
    expect(legacyReplacement.resume).toBeUndefined();
    const raced = await managed('managed-race');
    const terminal = await raced.action('-terminal');
    await succeed(terminal);
    const racedCheckpoint = await raced.checkpoint();
    expect(
      (await raced.settle(terminal, 'awaiting_action', String(racedCheckpoint.checkpointId)))
        .status,
    ).toBe(200);
    const racedQueued = await raced.read();
    expect(racedQueued.state).toBe('queued');
    const racedReplacement = await fixture.claim(racedQueued, 'managed-race-replacement');
    expect(racedReplacement.resume).toMatchObject({
      checkpointId: racedCheckpoint.checkpointId,
      priorExecutionId: raced.executionId,
    });
    const unrelated = await managed('managed-other-reason');
    const ignored = await unrelated.action('-terminal');
    expect((await unrelated.settle(ignored, 'credentials_unavailable')).status).toBe(200);
    await succeed(ignored);
    expect((await unrelated.read()).state).toBe('paused');
  }, 60000);
});
