import { EXEC_SHA, MANIFEST_SHA, platformHeaders } from './publication-stack.helpers.ts';

export async function seedPublication(
  post: (
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ) => Promise<{ status: number; body: Record<string, unknown> }>,
  ids: Record<string, string>,
): Promise<void> {
  const tenantA = await post(
    '/v1/admin/tenants',
    { slug: 'query-wait-acme', displayName: 'Query Wait Acme' },
    platformHeaders('m3-create-a'),
  );
  ids.tenantA = String(tenantA.body['tenantId']);
  await post(
    `/v1/admin/tenants/${ids.tenantA}/activate`,
    { expectedVersion: tenantA.body['version'] },
    platformHeaders('m3-act-a'),
  );
  for (const [key, subject, kind, name] of [
    ['ada', 'ada', 'user', 'Ada'],
    ['bev', 'bev', 'user', 'Bev'],
    ['agent', 'agent-one', 'agent', 'Agent'],
    ['worker1', 'worker-1', 'service', 'W1'],
    ['worker2', 'worker-2', 'service', 'W2'],
  ] as const) {
    const issuer = kind === 'service' ? 'agentdb.local' : 'https://idp.example';
    const row = await post(
      '/v1/admin/principals/resolve',
      { issuer, subject, kind, displayName: name },
      platformHeaders(`m3-${key}`),
    );
    ids[key] = String(row.body['principalId']);
  }
  await post(
    '/v1/admin/memberships',
    { tenantId: ids.tenantA, principalId: ids.ada, role: 'member' },
    platformHeaders('m3-mem-a'),
  );
  const pub = await post(
    '/v1/admin/publishers',
    { slug: 'osnova', displayName: 'Osnova' },
    platformHeaders('m3-pub'),
  );
  if (pub.status !== 201) {
    throw new Error(
      `Fixture publisher creation failed (${pub.status}): ${JSON.stringify(pub.body)}`,
    );
  }
  ids.publisher = String(pub.body['publisherId']);
  // The legacy publisher API can infer tenancy only while A is the sole active tenant.
  // Keep B active for all subsequent publication ancestry and tenant-isolation checks.
  const tenantB = await post(
    '/v1/admin/tenants',
    { slug: 'query-wait-beta', displayName: 'Query Wait Beta' },
    platformHeaders('m3-create-b'),
  );
  ids.tenantB = String(tenantB.body['tenantId']);
  await post(
    `/v1/admin/tenants/${ids.tenantB}/activate`,
    { expectedVersion: tenantB.body['version'] },
    platformHeaders('m3-act-b'),
  );
  await post(
    '/v1/admin/memberships',
    { tenantId: ids.tenantB, principalId: ids.bev, role: 'member' },
    platformHeaders('m3-mem-b'),
  );
  const def = await post(
    '/v1/admin/agent-definitions',
    {
      publisherId: pub.body['publisherId'],
      stableKey: 'researcher',
      displayName: 'Researcher',
    },
    platformHeaders('m3-def'),
  );
  const ver = await post(
    `/v1/admin/agent-definitions/${String(def.body['definitionId'])}/versions`,
    { versionLabel: '1.0.0', executableSha256: EXEC_SHA, manifestSha256: MANIFEST_SHA },
    platformHeaders('m3-ver'),
  );
  const createdPool = await post(
    '/v1/admin/pools',
    {
      definitionId: def.body['definitionId'],
      versionId: ver.body['versionId'],
      name: 'default',
    },
    platformHeaders('m3-pool'),
  );
  ids.pool = String(createdPool.body['poolId']);
  await post(
    `/v1/admin/pools/${String(createdPool.body['poolId'])}/workers`,
    { principalId: ids.worker1 },
    platformHeaders('m3-pw1'),
  );
  await post(
    `/v1/admin/pools/${String(createdPool.body['poolId'])}/workers`,
    { principalId: ids.worker2 },
    platformHeaders('m3-pw2'),
  );
  const inst = await post(
    '/v1/admin/installations',
    {
      tenantId: ids.tenantA,
      definitionId: def.body['definitionId'],
      versionId: ver.body['versionId'],
      agentPrincipalId: ids.agent,
    },
    platformHeaders('m3-inst'),
  );
  await post(
    '/v1/admin/deployments',
    {
      tenantId: ids.tenantA,
      installationId: inst.body['installationId'],
      poolId: createdPool.body['poolId'],
    },
    platformHeaders('m3-dep'),
  );
  ids.installationA = String(inst.body['installationId']);
}
