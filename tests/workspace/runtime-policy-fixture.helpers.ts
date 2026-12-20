import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { applyModule, initializeApplication } from '../../packages/deployment/src/index.ts';
import { manifestDigest, parseModuleManifest } from '../../packages/module-kit/src/index.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import type { GovernanceStack } from './governance-postgres.helpers.ts';

export const bundlePath = resolve('modules/cogit-runtime-policy');
export const manifest = parseModuleManifest(
  JSON.parse(await readFile(join(bundlePath, 'manifest.json'), 'utf8')),
);
export const digest = manifestDigest(manifest);
export const requirement = {
  module_key: manifest.moduleKey,
  version: manifest.version,
  artifact_sha256: digest,
  exports: [
    {
      kind: 'command',
      key: 'checkpoint.evaluate',
      export_version: '1.0.0',
      contract_id: 'runtime.checkpoint.v1',
    },
  ],
};

export async function installPolicy(
  stack: GovernanceStack,
  installationId = stack.ids['installationA']!,
) {
  const config = { ...stack.apiConnection, user: 'agentdb_migrator' };
  await initializeApplication(
    config,
    {
      applicationKey: 'cogit.runtime-policy-proof',
      mode: 'attach',
      tenantId: stack.ids['tenantA'],
      operatorPrincipalId: stack.ids['ada'],
    },
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
  await applyModule(
    config,
    {
      tenantId: stack.ids['tenantA'],
      bundlePath,
      approvedArtifactSha256: digest,
      installationId,
      requirements: [requirement],
    },
    [{ moduleKey: manifest.moduleKey, artifactSha256: digest }],
    { principalId: '11111111-1111-1111-1111-111111111111' },
  );
}

export async function admit(stack: GovernanceStack, installationId: string, input: unknown) {
  const artifact = await finalizeArtifactViaApi(stack, JSON.stringify(input), randomUUID(), {
    mediaType: 'application/json',
  });
  const response = await stack.post(
    '/v1/queries',
    { installationId, input: { sha256: artifact.sha256 } },
    stack.ada(randomUUID()),
  );
  if (response.status !== 202)
    throw new Error(`Admission failed: ${JSON.stringify(response.body)}`);
  await stack.admitFixtureDispatch(String(response.body['dispatchId']));
  return response.body;
}

async function provision(stack: GovernanceStack, hashes: Record<string, unknown>) {
  for (const key of ['executableSha256', 'manifestSha256'])
    if (typeof hashes[key] !== 'string' || !/^[0-9a-f]{64}$/.test(String(hashes[key])))
      throw new Error('Cohort digest required');
  const active = (
    await stack.ownerQuery(
      'SELECT a.publisher_id FROM core.agent_deployments d JOIN core.agent_definitions a USING(definition_id) WHERE d.tenant_id=$1 AND d.installation_id=$2',
      [stack.ids['tenantA'], stack.ids['installationA']],
    )
  ).rows[0]!;
  const post = async (path: string, body: unknown) => {
    const result = await stack.post(path, body, platformHeaders(randomUUID()));
    if (result.status !== 201)
      throw new Error(`Provisioning failed: ${JSON.stringify(result.body)}`);
    return result.body;
  };
  const definition = await post('/v1/admin/agent-definitions', {
    publisherId: active['publisher_id'],
    stableKey: `runtime-proof-${randomUUID().slice(0, 8)}`,
    displayName: 'Isolated runtime policy proof',
  });
  const version = await post(`/v1/admin/agent-definitions/${definition['definitionId']}/versions`, {
    versionLabel: `proof-${randomUUID().slice(0, 8)}`,
    ...hashes,
  });
  const pool = await post('/v1/admin/pools', {
    definitionId: definition['definitionId'],
    versionId: version['versionId'],
    name: 'runtime-policy-proof',
  });
  await post(`/v1/admin/pools/${pool['poolId']}/workers`, { principalId: stack.ids['worker2'] });
  const installation = await post('/v1/admin/installations', {
    tenantId: stack.ids['tenantA'],
    definitionId: definition['definitionId'],
    versionId: version['versionId'],
    agentPrincipalId: stack.ids['agent'],
  });
  const deployment = await post('/v1/admin/deployments', {
    tenantId: stack.ids['tenantA'],
    installationId: installation['installationId'],
    poolId: pool['poolId'],
  });
  const installationId = String(installation['installationId']);
  await installPolicy(stack, installationId);
  return {
    tenantId: stack.ids['tenantA'],
    route: {
      installationId,
      definitionId: definition['definitionId'],
      versionId: version['versionId'],
      deploymentId: deployment['deploymentId'],
      poolId: pool['poolId'],
      agentPrincipalId: stack.ids['agent'],
      ...hashes,
    },
  };
}

/** Only an isolated test fixture. It exposes no SQL or production credentials. */
export async function holdFixture(stack: GovernanceStack, directory: string) {
  const root = resolve(directory);
  await mkdir(root, { recursive: true });
  await writeFile(
    join(root, 'ready.json'),
    JSON.stringify({
      url: stack.apiBaseUrl(),
      tenantId: stack.ids['tenantA'],
      agentId: 'dynamic-workspace-agent',
      moduleDigest: digest,
    }),
    { mode: 0o600 },
  );
  const receipts = new Map<number, Awaited<ReturnType<typeof provision>>>();
  const done = new Set<string>();
  const exists = async (name: string) => {
    try {
      await access(join(root, name));
      return true;
    } catch {
      return false;
    }
  };
  for (let pass = 0; pass < 3600; pass++) {
    if (await exists('stop')) break;
    for (let cohort = 1; cohort <= 10; cohort++) {
      const suffix = cohort === 1 ? '' : `-${cohort}`;
      const requestName = `cohort-request${suffix}.json`;
      if (!receipts.has(cohort) && (await exists(requestName))) {
        const receipt = await provision(
          stack,
          JSON.parse(await readFile(join(root, requestName), 'utf8')),
        );
        receipts.set(cohort, receipt);
        await writeFile(join(root, `cohort-response${suffix}.json`), JSON.stringify(receipt), {
          mode: 0o600,
        });
        const env = {
          COGIT_AGENTDB_URL: stack.apiBaseUrl(),
          COGIT_AGENTDB_POOL_ID: receipt.route.poolId,
          COGIT_AGENTDB_INSTALLATION_ID: receipt.route.installationId,
          COGIT_AGENTDB_WORKER_TOKEN: 'worker-secret-2',
          COGIT_AGENTDB_API_VERSION: '0.1.0',
          COGIT_AGENTDB_APPROVAL_DECIDER_ID: stack.ids['ada'],
          COGIT_AGENTDB_LOOP_INTEGRITY_KEY:
            randomUUID().replaceAll('-', '') + randomUUID().replaceAll('-', ''),
        };
        await writeFile(join(root, `worker-environment${suffix}.json`), JSON.stringify(env), {
          mode: 0o600,
        });
      }
      const receipt = receipts.get(cohort);
      if (!receipt || !(await exists(`model-spend-ready${suffix}.json`))) continue;
      for (let sequence = 1; sequence <= 10; sequence++) {
        const inputSuffix = cohort === 1 ? `${sequence}` : `${cohort}-${sequence}`;
        const name = `input-${inputSuffix}.json`;
        if (!done.has(name) && (await exists(name))) {
          const accepted = await admit(
            stack,
            receipt.route.installationId,
            JSON.parse(await readFile(join(root, name), 'utf8')),
          );
          await writeFile(join(root, `accepted-${inputSuffix}.json`), JSON.stringify(accepted), {
            mode: 0o600,
          });
          done.add(name);
        }
      }
    }
    await new Promise((accept) => setTimeout(accept, 1000));
  }
}
