import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  acceptQueryWithFinalizedInput,
  countAttempts,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { EXEC_SHA, MANIFEST_SHA, httpJson, platformHeaders } from './publication-stack.helpers.ts';

let stack: ClaimMaterializationStack;
let legacyDefaultPoolId: string | undefined;

beforeAll(async () => {
  stack = await startClaimMaterializationStack({
    project: 'agentdb-worker-pool-legacy',
    port: 55754,
    adminPort: 18194,
    legacyDefaultPoolId: () => legacyDefaultPoolId,
  });
}, 240_000);

afterAll(async () => {
  await stack?.stop();
}, 120_000);

async function createRoute(name: string): Promise<{ poolId: string; installationId: string }> {
  const publisher = await stack.ownerQuery('SELECT publisher_id FROM core.publishers LIMIT 1');
  const publisherId = String(publisher.rows[0]?.['publisher_id']);
  const post = (path: string, body: unknown) =>
    stack.post(path, body, platformHeaders(`legacy-${name}-${randomUUID()}`));
  const definition = await post('/v1/admin/agent-definitions', {
    publisherId,
    stableKey: `legacy-${name}`,
    displayName: `Legacy ${name}`,
  });
  expect(definition.status, JSON.stringify(definition.body)).toBe(201);
  const definitionId = String(definition.body['definitionId']);
  const version = await post(`/v1/admin/agent-definitions/${definitionId}/versions`, {
    versionLabel: '1.0.0',
    executableSha256: EXEC_SHA,
    manifestSha256: MANIFEST_SHA,
  });
  expect(version.status, JSON.stringify(version.body)).toBe(201);
  const versionId = String(version.body['versionId']);
  const pool = await post('/v1/admin/pools', {
    definitionId,
    versionId,
    name,
  });
  expect(pool.status, JSON.stringify(pool.body)).toBe(201);
  const poolId = String(pool.body['poolId']);
  const worker = await post(`/v1/admin/pools/${poolId}/workers`, {
    principalId: stack.ids.worker1,
  });
  expect(worker.status, JSON.stringify(worker.body)).toBe(201);
  const installation = await post('/v1/admin/installations', {
    tenantId: stack.ids.tenantA,
    definitionId,
    versionId,
    agentPrincipalId: stack.ids.agent,
  });
  expect(installation.status, JSON.stringify(installation.body)).toBe(201);
  const installationId = String(installation.body['installationId']);
  const deployment = await post('/v1/admin/deployments', {
    tenantId: stack.ids.tenantA,
    installationId,
    poolId,
  });
  expect(deployment.status, JSON.stringify(deployment.body)).toBe(201);
  return { poolId, installationId };
}

async function enqueue(installationId: string, name: string): Promise<string> {
  const input = await finalizeArtifactViaApi(stack, `legacy-${name}`, `legacy-${name}`);
  const accepted = await stack.post(
    '/v1/queries',
    { installationId, input: { sha256: input.sha256 } },
    stack.ada(`legacy-${name}-${randomUUID()}`),
  );
  expect(accepted.status, JSON.stringify(accepted.body)).toBe(202);
  const dispatchId = String(accepted.body['dispatchId']);
  await stack.admitFixtureDispatch(dispatchId);
  return dispatchId;
}

async function attemptsFor(dispatchId: string): Promise<number> {
  const result = await stack.ownerQuery(
    'SELECT count(*)::int AS n FROM core.work_attempts WHERE dispatch_id=$1::uuid',
    [dispatchId],
  );
  return Number(result.rows[0]?.['n'] ?? 0);
}

it('maps only empty legacy requests to the configured pool and keeps replay pool-bound', async () => {
  const missingDefault = await httpJson(
    stack.apiBaseUrl(),
    'POST',
    '/v1/worker/claims',
    {},
    stack.worker('worker-1', 'legacy-missing-default'),
  );
  expect(missingDefault.status).toBe(403);
  expect(await countAttempts(stack.ownerQuery)).toBe(0);

  const pool017 = await createRoute('pool017');
  const pool018 = await createRoute('pool018');
  const dispatch017 = await enqueue(pool017.installationId, 'pool017');
  const dispatch018 = await enqueue(pool018.installationId, 'pool018');
  legacyDefaultPoolId = stack.ids.pool;

  const empty = await httpJson(
    stack.apiBaseUrl(),
    'POST',
    '/v1/worker/claims',
    {},
    stack.worker('worker-1', 'legacy-empty-016'),
  );
  expect(empty.status, JSON.stringify(empty.body)).toBe(204);
  expect(await attemptsFor(dispatch017)).toBe(0);
  expect(await attemptsFor(dispatch018)).toBe(0);

  const query016 = await acceptQueryWithFinalizedInput(stack, 'legacy-016', 'legacy-016');
  const dispatch016 = String(query016.query.body['dispatchId']);
  await stack.admitFixtureDispatch(dispatch016);
  const headers = stack.worker('worker-1', 'legacy-shared-key');
  const claim016 = await httpJson(stack.apiBaseUrl(), 'POST', '/v1/worker/claims', {}, headers);
  expect(claim016.status, JSON.stringify(claim016.body)).toBe(201);
  expect(claim016.body['dispatchId']).toBe(dispatch016);
  expect(await attemptsFor(dispatch017)).toBe(0);
  expect(await attemptsFor(dispatch018)).toBe(0);

  const claim018 = await stack.post('/v1/worker/claims', { poolId: pool018.poolId }, headers);
  expect(claim018.status, JSON.stringify(claim018.body)).toBe(201);
  expect(claim018.body['dispatchId']).toBe(dispatch018);
  expect(claim018.body['attemptId']).not.toBe(claim016.body['attemptId']);
  const replay016 = await httpJson(stack.apiBaseUrl(), 'POST', '/v1/worker/claims', {}, headers);
  expect(replay016.status).toBe(201);
  expect(replay016.body['attemptId']).toBe(claim016.body['attemptId']);
  const replay018 = await stack.post('/v1/worker/claims', { poolId: pool018.poolId }, headers);
  expect(replay018.status).toBe(201);
  expect(replay018.body['attemptId']).toBe(claim018.body['attemptId']);
  expect(await countAttempts(stack.ownerQuery)).toBe(2);

  await stack.ownerQuery(
    "UPDATE core.deployment_pools SET status='disabled' WHERE pool_id=$1::uuid",
    [pool017.poolId],
  );
  const disabled = await stack.post(
    '/v1/worker/claims',
    { poolId: pool017.poolId },
    stack.worker('worker-1', 'legacy-disabled'),
  );
  expect(disabled.status).toBe(403);
  const foreign = await stack.post(
    '/v1/worker/claims',
    { poolId: randomUUID() },
    stack.worker('worker-1', 'legacy-foreign'),
  );
  expect(foreign.status).toBe(403);
  const selector = await stack.post(
    '/v1/worker/claims',
    { dispatchId: dispatch017 },
    stack.worker('worker-1', 'legacy-selector'),
  );
  expect(selector.status).toBe(400);
  expect(await attemptsFor(dispatch017)).toBe(0);
});
