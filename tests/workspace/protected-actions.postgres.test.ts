import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/claim-resource-parse.ts';
import { applyModule } from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import { startActionArtifactStack } from './action-artifact-stack.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { createUniversalPolicyFixture } from './universal-policy-postgres.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

it('rechecks installed policy, exact action ownership and complete binding coverage', async () => {
  const stack = await startActionArtifactStack({
    project: 'policy-' + randomUUID(),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
  });
  try {
    const { tenantA, installationA: installationId } = stack.ids;
    const bundlePath = fileURLToPath(
      new URL('../../modules/cogit-universal-policy/', import.meta.url),
    );
    const manifest = parseModuleManifest(
      JSON.parse(readFileSync(bundlePath + 'manifest.json', 'utf8')),
    );
    const digest = manifestDigest(manifest);
    const { moduleKey } = manifest;
    const workerExports = manifest.exports.filter((e) => e.callerKinds.includes('fenced_worker'));
    const requirements = [
      {
        module_key: moduleKey,
        version: manifest.version,
        artifact_sha256: digest,
        exports: workerExports.map((e) => ({
          kind: e.kind,
          key: e.key,
          export_version: e.version,
          contract_id: e.contractId,
        })),
      },
    ];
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
        requirements,
      },
      [{ moduleKey, artifactSha256: digest }],
      { principalId: admin.rows[0].principal_id },
    );
    const ex = workerExports.find((e) => e.key === 'action.evaluate')!;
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
      // No governance snapshot can be bound to a run on the timestamp baseline: a governed
      // preparation is refused after the live execution check.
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
      const evaluate = (
        actionId: unknown,
        workerRequestId: string = randomUUID(),
        artifactSha256 = digest,
      ) =>
        post('attempts/' + attemptId + '/modules/' + moduleKey + '/commands/' + ex.key, {
          executionId,
          moduleVersion: manifest.version,
          artifactSha256,
          exportVersion: ex.version,
          contractId: ex.contractId,
          workerRequestId,
          input: { contractVersion: 'universal-policy.v1', actionId },
        });
      // GET /v1/worker/attempts/{id}/actions/{actionId} and the lookup route read only the
      // actions prepared by this attempt's work item.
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
      return { action: prepared.body, evaluate, read, lookup };
    }
    const a = await prepare();
    const b = await prepare();
    const id = a.action['actionId'];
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
    const policy = createUniversalPolicyFixture(() => stack);
    const target = await policy.target(a.action);
    const key = randomUUID();
    const first = await a.evaluate(id, key);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body).toMatchObject({
      outcome: 'allow',
      applicability: 'no_applicable_policy',
      subject: {
        actionId: id,
        operationKey: target['operationKey'],
        tenantId: tenantA,
        installationId,
      },
      policySet: { requirements: [] },
      evaluations: [],
    });
    expect((await a.evaluate(id, key)).body).toEqual(first.body);
    expect((await a.evaluate(id, key, '0'.repeat(64))).body['code']).toBe('version_conflict');
    const foreign = await b.evaluate(id, key);
    expect(foreign.status).toBe(403);
    expect(foreign.body['code']).toBe('permission_denied');
    const deniedPublish = await stack.post(
      '/v1/universal-policy/versions',
      {
        contractVersion: 'universal-policy.v1',
        policyKey: 'unauthorized',
        scope: 'organization',
        evaluatorKey: 'deny.v1',
        parameters: {},
      },
      stack.approver(randomUUID()),
    );
    expect(deniedPublish.status).toBe(403);
    const version = await policy.publish('organization', 'deny.v1');
    const binding = await policy.bind(version, 'organization');
    const denied = await a.evaluate(id);
    expect(denied.status, JSON.stringify(denied.body)).toBe(200);
    const pair = { bindingId: binding['bindingId'], policyVersionId: version['policyVersionId'] };
    expect(denied.body).toMatchObject({
      outcome: 'deny',
      applicability: 'policies',
      policySet: { requirements: [{ ...pair, policyId: version['policyId'] }] },
      evaluations: [{ ...pair, outcome: 'deny' }],
    });
    expect(denied.body['decisionId']).not.toBe(first.body['decisionId']);
    expect((denied.body['policySet'] as Record<string, unknown>)['revision']).not.toBe(
      (first.body['policySet'] as Record<string, unknown>)['revision'],
    );
    expect((await b.evaluate(b.action['actionId'])).body['code']).toBe('policy_denied');
    await policy.bind(version, 'organization', {
      expectedVersion: binding['version'],
      active: false,
    });
    expect((await a.evaluate(id)).body['outcome']).toBe('allow');
    expect((await stack.get('/v1/actions/' + String(id), stack.cam(randomUUID()))).status).toBe(
      404,
    );
    expect(stack.provider.calls).toHaveLength(0);
  } finally {
    await stack.stop();
  }
}, 120000);
