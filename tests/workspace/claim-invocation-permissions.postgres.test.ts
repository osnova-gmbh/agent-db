import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  acceptQueryWithFinalizedInput,
  claimAndParse,
  startClaimMaterializationStack,
  type ClaimMaterializationStack,
} from './claim-materialization.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const moduleA = `test.claim-a-${suffix}`;
const moduleB = `test.claim-b-${suffix}`;
const capability = `records.read-${suffix}`;
const platformPrincipal = '11111111-1111-1111-1111-111111111111';
const digest = 'a'.repeat(64);

describe('authoritative invocation capability claims (D07 postgres)', () => {
  let stack: ClaimMaterializationStack;
  let tenant: string;
  let principal: string;
  let installation: string;

  async function claimNext(label: string) {
    const { query } = await acceptQueryWithFinalizedInput(stack, label, label);
    expect(query.status).toBe(202);
    return claimAndParse(stack, String(query.body['dispatchId']), `${label}-claim`);
  }

  async function grant(scope: Record<string, string>): Promise<string> {
    const grantId = randomUUID();
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants
       (tenant_id,grant_id,principal_id,capability,scope)
       VALUES ($1::uuid,$2::uuid,$3::uuid,$4,$5::jsonb)`,
      [tenant, grantId, principal, capability, scope],
    );
    return grantId;
  }

  beforeAll(async () => {
    stack = await startClaimMaterializationStack({
      project: 'agentdb-d07-claim-permissions',
      port: 55541,
      adminPort: 18896,
    });
    tenant = stack.ids.tenantA!;
    installation = stack.ids.installationA!;
    const route = await stack.ownerQuery(
      `SELECT agent_principal_id FROM core.agent_installations
       WHERE tenant_id=$1::uuid AND installation_id=$2::uuid`,
      [tenant, installation],
    );
    principal = String(route.rows[0]?.['agent_principal_id']);
    for (const moduleKey of [moduleA, moduleB]) {
      await stack.ownerQuery(
        `INSERT INTO core.modules(module_key,publication_authority)
         VALUES ($1,'approved_first_party')`,
        [moduleKey],
      );
      await stack.ownerQuery(
        `INSERT INTO core.module_versions
         (module_key,version,artifact_sha256,manifest,approved_by)
         VALUES ($1,'1.0.0',$2,$3::jsonb,$4::uuid)`,
        [moduleKey, digest, { moduleKey }, platformPrincipal],
      );
      await stack.ownerQuery(
        `INSERT INTO core.tenant_modules
         (tenant_id,module_key,version,artifact_sha256,revision,status)
         VALUES ($1::uuid,$2,'1.0.0',$3,1,'installed')`,
        [tenant, moduleKey, digest],
      );
      await stack.ownerQuery(
        `INSERT INTO core.agent_installation_modules
         (tenant_id,installation_id,module_key,version,artifact_sha256,exports)
         VALUES ($1::uuid,$2::uuid,$3,'1.0.0',$4,'[]'::jsonb)`,
        [tenant, installation, moduleKey, digest],
      );
    }
  }, 240_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  it('reassembles exact module and core authority from live grants', async () => {
    const denied = await claimNext('d07-denied');
    expect(denied.resource.principalId).toBe(principal);
    expect(denied.resource.route.agentPrincipalId).toBe(principal);
    expect(denied.resource.effectiveCapabilities).not.toContainEqual({
      name: capability,
      scope: { moduleKey: moduleA },
    });

    const grantA = await grant({ moduleKey: moduleA });
    const granted = await claimNext('d07-granted');
    expect(granted.resource.effectiveCapabilities).toContainEqual({
      name: capability,
      scope: { moduleKey: moduleA },
    });
    expect(granted.resource.effectiveCapabilities).not.toContainEqual({
      name: capability,
      scope: { moduleKey: moduleB },
    });

    await grant({ moduleKey: moduleB });
    await grant({});
    const both = await claimNext('d07-colliding-names');
    expect(both.resource.effectiveCapabilities.filter((item) => item.name === capability)).toEqual([
      { name: capability, scope: {} },
      { name: capability, scope: { moduleKey: moduleA } },
      { name: capability, scope: { moduleKey: moduleB } },
    ]);

    await stack.ownerQuery(
      `INSERT INTO core.module_versions
       (module_key,version,artifact_sha256,manifest,approved_by)
       VALUES ($1,'2.0.0',$2,$3::jsonb,$4::uuid)`,
      [moduleB, 'b'.repeat(64), { moduleKey: moduleB }, platformPrincipal],
    );
    await stack.ownerQuery(
      `UPDATE core.tenant_modules SET version='2.0.0',artifact_sha256=$3,revision=revision+1
       WHERE tenant_id=$1::uuid AND module_key=$2`,
      [tenant, moduleB, 'b'.repeat(64)],
    );
    try {
      const retainedReplay = await stack.post(
        '/v1/worker/claims',
        {},
        stack.worker('worker-1', 'd07-colliding-names-claim'),
      );
      expect(retainedReplay.status).toBe(201);
      expect(parseClaimResource(retainedReplay.body).effectiveCapabilities).toContainEqual({
        name: capability,
        scope: { moduleKey: moduleB },
      });
    } finally {
      await stack.ownerQuery(
        `UPDATE core.tenant_modules SET version='1.0.0',artifact_sha256=$3,revision=revision+1
         WHERE tenant_id=$1::uuid AND module_key=$2`,
        [tenant, moduleB, digest],
      );
    }

    await stack.ownerQuery(
      `UPDATE core.capability_grants SET revoked_at=clock_timestamp(),version=version+1
       WHERE tenant_id=$1::uuid AND grant_id=$2::uuid`,
      [tenant, grantA],
    );
    const replay = await stack.post(
      '/v1/worker/claims',
      {},
      stack.worker('worker-1', 'd07-colliding-names-claim'),
    );
    expect(replay.status).toBe(201);
    const refreshed = parseClaimResource(replay.body);
    expect(refreshed.principalId).toBe(principal);
    expect(refreshed.effectiveCapabilities).not.toContainEqual({
      name: capability,
      scope: { moduleKey: moduleA },
    });
    expect(refreshed.effectiveCapabilities).toContainEqual({
      name: capability,
      scope: { moduleKey: moduleB },
    });
    expect(refreshed.effectiveCapabilities).toContainEqual({ name: capability, scope: {} });
  }, 240_000);

  it('ignores or rejects request-supplied permissions instead of elevating claims', async () => {
    const { query } = await acceptQueryWithFinalizedInput(stack, 'd07-injection', 'd07-injection');
    expect(query.status).toBe(202);
    const dispatchId = String(query.body['dispatchId']);
    await stack.admitFixtureDispatch(dispatchId);
    const response = await stack.withOnlyFixtureDispatch(dispatchId, () =>
      stack.post(
        '/v1/worker/claims',
        {
          effectiveCapabilities: [{ name: 'admin.superuser', scope: {} }],
          permissions: ['admin.superuser'],
        },
        stack.worker('worker-1', 'd07-injection-claim'),
      ),
    );
    if (response.status === 201) {
      expect(parseClaimResource(response.body).effectiveCapabilities).not.toContainEqual({
        name: 'admin.superuser',
        scope: {},
      });
    } else {
      expect(response.status).toBe(400);
    }
  }, 120_000);

  it('fails closed when the live grant snapshot exceeds its bound', async () => {
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants
       (tenant_id,grant_id,principal_id,capability,scope)
       SELECT $1::uuid,gen_random_uuid(),$2::uuid,'test.bound-'||i,'{}'::jsonb
       FROM generate_series(1,129) AS i`,
      [tenant, principal],
    );
    await expect(
      stack.ownerQuery('SELECT core.claim_effective_capabilities($1::uuid,$2::uuid,$3::uuid)', [
        tenant,
        installation,
        principal,
      ]),
    ).rejects.toThrow();
  }, 30_000);
});
