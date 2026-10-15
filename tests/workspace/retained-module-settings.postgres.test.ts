import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';

const moduleKey = `test.retained-settings-${randomUUID().replaceAll('-', '').slice(0, 8)}`;
const version = '1.0.0';
const digest = 'a'.repeat(64);

describe('retained module settings snapshot', () => {
  let stack: GovernanceStack;
  let deploymentId: string;

  beforeAll(async () => {
    stack = await startGovernanceStack('retained_module_settings', 18875);
    const tenant = stack.ids.tenantA!;
    const installation = stack.ids.installationA!;
    await stack.ownerQuery(
      'INSERT INTO core.modules(module_key,publication_authority) VALUES($1,$2)',
      [moduleKey, 'approved_first_party'],
    );
    await stack.ownerQuery(
      'INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by) VALUES($1,$2,$3,$4,$5)',
      [moduleKey, version, digest, {
        settings: {
          defaults: { label: 'default' },
          schema: {
            type: 'object',
            properties: { label: { type: 'string', maxLength: 64 } },
            required: ['label'],
            additionalProperties: false,
          },
        },
      }, stack.ids.ada],
    );
    await stack.ownerQuery(
      "INSERT INTO core.tenant_modules(tenant_id,module_key,version,artifact_sha256,revision,status) VALUES($1,$2,$3,$4,1,'installed')",
      [tenant, moduleKey, version, digest],
    );
    await stack.ownerQuery(
      'INSERT INTO core.agent_installation_modules(tenant_id,installation_id,module_key,version,artifact_sha256,exports) VALUES($1,$2,$3,$4,$5,$6)',
      [tenant, installation, moduleKey, version, digest, JSON.stringify([])],
    );
    const route = await stack.ownerQuery(
      'SELECT deployment_id FROM core.agent_deployments WHERE tenant_id=$1 AND installation_id=$2',
      [tenant, installation],
    );
    deploymentId = route.rows[0]!['deployment_id'];
  }, 120_000);

  afterAll(async () => {
    await stack?.stop();
  }, 120_000);

  async function snapshot(): Promise<Record<string, unknown> | null> {
    const result = await stack.ownerQuery(
      'SELECT core.module_settings_snapshot($1,$2,$3,$4) AS value',
      [stack.ids.tenantA, stack.ids.installationA, moduleKey, version],
    );
    return result.rows[0]!['value'];
  }

  it('reads a retained binding, blocks retained writes, and returns no disabled values', async () => {
    const active = await snapshot();
    expect(active?.['values']).toEqual({ label: 'default' });
    await stack.ownerQuery('SELECT core.retain_agent_cohort($1,$2,$3)', [
      stack.ids.tenantA,
      stack.ids.installationA,
      deploymentId,
    ]);
    expect(await snapshot()).toEqual(active);

    await stack.tenantCommand(
      stack.ids['a2-mailbox-admin']!,
      stack.ids.tenantA!,
      'module.settings',
      { moduleKey, expectedRevision: 0, values: { label: 'new-tenant-default' } },
    );
    expect((await snapshot())?.['values']).toEqual({ label: 'new-tenant-default' });

    await expect(stack.tenantCommand(
      stack.ids['a2-mailbox-admin']!,
      stack.ids.tenantA!,
      'module.settings',
      {
        moduleKey,
        installationId: stack.ids.installationA,
        expectedRevision: 0,
        values: { label: 'forbidden-override' },
      },
    )).rejects.toMatchObject({ code: 'not_found' });
    const revisions = await stack.ownerQuery(
      'SELECT count(*)::integer AS count FROM core.agent_settings_versions WHERE tenant_id=$1 AND installation_id=$2 AND settings_key=$3',
      [stack.ids.tenantA, stack.ids.installationA, moduleKey],
    );
    expect(revisions.rows[0]!['count']).toBe(0);
    const bypass = await stack.ownerQuery(
      "SELECT has_function_privilege('agentdb_api','core.put_module_settings_before_retained_snapshot(jsonb,text,bytea)','EXECUTE') AS allowed",
    );
    expect(bypass.rows[0]!['allowed']).toBe(false);

    await stack.ownerQuery('SELECT core.retire_agent_cohort($1,$2,$3)', [
      stack.ids.tenantA,
      stack.ids.installationA,
      deploymentId,
    ]);
    expect(await snapshot()).toBeNull();
    await expect(stack.ownerQuery(
      'SELECT core.module_settings_snapshot($1,$2,$3,$4)',
      [stack.ids.tenantA, randomUUID(), moduleKey, version],
    )).rejects.toMatchObject({
      message: 'capability_not_installed',
      detail: 'module settings binding',
    });
  }, 120_000);
});