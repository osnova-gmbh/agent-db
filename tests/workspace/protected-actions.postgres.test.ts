import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { applyModule } from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import { startActionArtifactStack } from './action-artifact-stack.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

it('keeps worker actions to their own attempt and refuses self-approval and held release', async () => {
  const stack = await startActionArtifactStack({
    project: 'protected-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, installationA: installationId } = stack.ids;
    // Setup only: the worker action route (packages/database protected-actions) still admits a
    // worker action only for an installation bound to the first-party policy module.
    const bundlePath = fileURLToPath(
      new URL('../../modules/cogit-universal-policy/', import.meta.url),
    );
    const manifest = parseModuleManifest(
      JSON.parse(readFileSync(bundlePath + 'manifest.json', 'utf8')),
    );
    const digest = manifestDigest(manifest);
    const workerExports = manifest.exports.filter((e) => e.callerKinds.includes('fenced_worker'));
    const admin = await stack.ownerQuery(
      "SELECT principal_id FROM core.principals WHERE kind='platform_admin' AND status='active'",
    );
    await applyModule(
      { ...stack.apiConnection, user: 'agentdb_migrator' },
      {
        tenantId: tenantA!,
        installationId: installationId!,
        bundlePath,
        approvedArtifactSha256: digest,
        requirements: [
          {
            module_key: manifest.moduleKey,
            version: manifest.version,
            artifact_sha256: digest,
            exports: workerExports.map((e) => ({
              kind: e.kind,
              key: e.key,
              export_version: e.version,
              contract_id: e.contractId,
            })),
          },
        ],
      },
      [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
      { principalId: admin.rows[0].principal_id },
    );
    async function prepare() {
      const artifact = await finalizeArtifactViaApi(
        stack,
        JSON.stringify({ id: randomUUID() }),
        randomUUID(),
        { mediaType: 'application/json' },
      );
      const admitted = await stack.post(
        '/v1/queries',
        { installationId, input: { sha256: artifact.sha256 } },
        stack.ada(randomUUID()),
      );
      expect(admitted.status, JSON.stringify(admitted.body)).toBe(202);
      const claimed = await stack.post(
        '/v1/worker/claims',
        { poolId: stack.ids.pool },
        stack.worker('worker-1', randomUUID()),
      );
      expect(claimed.status, JSON.stringify(claimed.body)).toBe(201);
      const { generation, attemptId, token, workItemId } = parseClaimResource(claimed.body);
      expect(workItemId).toBe(admitted.body['workItemId']);
      const post = (path: string, body: object, key: string = randomUUID()) =>
        stack.post('/v1/worker/' + path, { generation, ...body }, stack.workerAttempt(token, key));
      const started = await post('attempts/' + attemptId + '/executions', {});
      expect(started.status).toBe(201);
      const executionId = started.body['executionId'];
      const path = 'executions/' + executionId + '/actions';
      const action = {
        provider: 'test',
        operation: 'approve_me',
        credentialAccount: 'proof',
        idempotencyKey: randomUUID(),
        inputArtifactId: artifact.artifactId,
        inputSha256: artifact.sha256,
      };
      expect((await post(path, { ...action, inputSha256: '0'.repeat(64) })).status).toBe(403);
      const prepared = await post(path, action);
      expect(prepared.status, JSON.stringify(prepared.body)).toBe(201);
      expect((await post(path, action)).body).toEqual(prepared.body);
      // A v1 governance snapshot cannot be bound: v2 governs actions through the pre-tool
      // hook, so a snapshot preparation is refused after the live execution check.
      const governed = {
        ...action,
        idempotencyKey: randomUUID(),
        governanceSnapshotId: randomUUID(),
        governanceFacts: {},
        evidenceArtifactId: artifact.artifactId,
        evidenceSha256: artifact.sha256,
      };
      const unbound = await post(path, governed);
      expect(unbound.status, JSON.stringify(unbound.body)).toBe(400);
      expect(unbound.body['code']).toBe('validation_failed');
      const staleGoverned = await stack.post(
        '/v1/worker/' + path,
        { ...governed, generation: generation + 1 },
        stack.workerAttempt(token, randomUUID()),
      );
      expect(staleGoverned.body['code']).toBe('stale_attempt');
      // GET /v1/worker/attempts/{id}/actions/{actionId} and the lookup route read only the
      // actions prepared by this attempt's queue item.
      const read = (actionId: unknown) =>
        stack.get(
          '/v1/worker/attempts/' + attemptId + '/actions/' + String(actionId),
          stack.workerAttempt(token, randomUUID()),
        );
      const lookup = () =>
        post('attempts/' + attemptId + '/actions/lookup', {
          provider: action.provider,
          credentialAccount: action.credentialAccount,
          operation: action.operation,
          idempotencyKey: action.idempotencyKey,
        });
      return { action: prepared.body, read, lookup };
    }
    const a = await prepare();
    const b = await prepare();
    const id = String(a.action['actionId']);
    const own = await a.read(id);
    expect(own.status, JSON.stringify(own.body)).toBe(200);
    expect(own.body).toMatchObject({
      actionId: id,
      lifecycle: 'awaiting_approval',
      provider: 'test',
      operation: 'approve_me',
      inputSha256: a.action['inputSha256'],
    });
    const looked = await a.lookup();
    expect(looked.status, JSON.stringify(looked.body)).toBe(200);
    expect(looked.body).toEqual(own.body);
    expect((await b.read(id)).status).toBe(404);
    expect((await stack.get('/v1/actions/' + id, stack.cam(randomUUID()))).status).toBe(404);

    // The actor recorded on the action (the worker principal) can never approve it, on any
    // path that moves the row: the approval trigger guards core.actions itself.
    const actor = await stack.ownerQuery(
      `SELECT intent->>'actorPrincipalId' AS actor FROM core.actions WHERE action_id = $1::uuid`,
      [id],
    );
    const actorId = String(actor.rows[0].actor);
    expect(actorId).toMatch(/^[0-9a-f-]{36}$/);
    await expect(
      stack.ownerQuery(
        `SELECT set_config('agentdb.principal_id', '${actorId}', true),
                set_config('agentdb.tenant_id', '${tenantA}', true);
         UPDATE core.actions SET lifecycle = 'approved', version = version + 1
          WHERE action_id = '${id}'::uuid`,
      ),
    ).rejects.toThrow(/permission_denied|actor cannot approve/);
    const lifecycleOf = (actionId: string) =>
      stack
        .ownerQuery(
          'SELECT lifecycle, version::int AS version FROM core.actions WHERE action_id = $1::uuid',
          [actionId],
        )
        .then((r) => r.rows);
    expect(await lifecycleOf(id)).toEqual([{ lifecycle: 'review_required', version: 1 }]);

    // A worker action held by the governance gate require_review is not released by an
    // approver the governance plane has not named (no release check, or one that refuses).
    const heldId = String(b.action['actionId']);
    await stack.ownerQuery(
      `UPDATE core.actions SET policy_decision = policy_decision || '{"gate":"require_review"}'
        WHERE action_id = $1::uuid`,
      [heldId],
    );
    const release = await stack.ownerQuery(
      `SELECT to_regprocedure('core.governance_may_release_action(uuid,uuid)') IS NULL AS missing`,
    );
    if (release.rows[0].missing === true) {
      const held = await stack.post(
        `/v1/actions/${heldId}/approve`,
        { expectedVersion: 1 },
        stack.approver(randomUUID()),
      );
      expect(held.body['code'], JSON.stringify(held.body)).toBe('policy_denied');
      expect(await lifecycleOf(heldId)).toEqual([{ lifecycle: 'review_required', version: 1 }]);
    }

    // An approver who is not the actor approves an unheld worker action.
    const approved = await stack.post(
      `/v1/actions/${id}/approve`,
      { expectedVersion: 1 },
      stack.approver(randomUUID()),
    );
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
    expect(approved.body).toMatchObject({ actionId: id, lifecycle: 'approved', version: 2 });
    expect(stack.provider.calls).toHaveLength(0);
  } finally {
    await stack.stop();
  }
}, 120000);
