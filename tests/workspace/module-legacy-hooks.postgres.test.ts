import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startGovernanceStack, type GovernanceStack } from './governance-postgres.helpers.ts';
import { acceptRunQuery } from './work-lineage-settlement-kind.helpers.ts';

const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const moduleKey = `cogit.hooks-${suffix}`;
const schemaKey = `hooks.settings-${suffix}`;
const legacyKey = `hooks.legacy-${suffix}`;
const settingsKey = 'hooks';
const capability = `hooks.test-${suffix}`;
const functionName = `hooks_${suffix}_validate`;
const digest = 'c'.repeat(64);
const valuesSchema = {
  type: 'object',
  properties: { enabled: { type: 'boolean' }, label: { type: 'string', maxLength: 64 } },
  required: ['enabled'],
  additionalProperties: false,
};
const validator = {
  functionName,
  capability,
  callerKinds: ['tenant_client'],
  internal: true,
  inputSchema: {
    type: 'object',
    properties: { values: valuesSchema, previousValues: valuesSchema },
    required: ['values'],
    additionalProperties: false,
  },
  outputSchema: {
    type: 'object',
    properties: {
      outcome: { type: 'string', maxLength: 8, enum: ['allow', 'deny'] },
      reason: { type: 'string', maxLength: 128 },
    },
    required: ['outcome', 'reason'],
    additionalProperties: false,
  },
};
let stack: GovernanceStack;
let schemaName: string;

async function settingsWrite(expectedVersion: number, enabled = true): Promise<unknown> {
  return stack.tenantCommand(
    stack.ids['a2-mailbox-admin']!,
    stack.ids['tenantA']!,
    'agent.settings.put',
    {
      installationId: stack.ids['installationA'],
      settingsKey,
      schemaKey,
      expectedVersion,
      values: { enabled },
    },
  );
}

describe('registered legacy module adapters', () => {
  beforeAll(async () => {
    stack = await startGovernanceStack('module_hooks', 18871);
    const tenant = stack.ids['tenantA']!;
    const installation = stack.ids['installationA']!;
    schemaName = `tenant_t_${tenant.replaceAll('-', '')}`;
    // Inert test publication supplies one real validator; Core behavior remains real SQL.
    await stack.ownerQuery(
      `CREATE SCHEMA IF NOT EXISTS "${schemaName}" AUTHORIZATION agentdb_owner`,
    );
    await stack.ownerQuery(
      'INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [tenant, schemaName],
    );
    await stack.ownerQuery(`CREATE FUNCTION "${schemaName}".${functionName}(ctx jsonb,p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
      BEGIN
       PERFORM core.require_module_context(ctx,'${moduleKey}','${capability}',ARRAY['tenant_client']);
       RETURN jsonb_build_object('outcome',CASE WHEN (p#>>'{values,enabled}')::boolean THEN 'allow' ELSE 'deny' END,'reason','registered_validator');
      END $$;
      ALTER FUNCTION "${schemaName}".${functionName}(jsonb,jsonb) OWNER TO agentdb_owner;
      REVOKE ALL ON FUNCTION "${schemaName}".${functionName}(jsonb,jsonb) FROM PUBLIC;`);
    await stack.ownerQuery(
      'INSERT INTO core.modules(module_key,publication_authority) VALUES($1,$2)',
      [moduleKey, 'approved_first_party'],
    );
    await stack.ownerQuery(
      'INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by) VALUES($1,$2,$3,$4,$5)',
      [
        moduleKey,
        '1.0.0',
        digest,
        {
          settings: { schema: valuesSchema, defaults: { enabled: true, label: 'default' } },
          hooks: {
            settings: { schemaKey, key: settingsKey, validate: 'settings.validate' },
            specialization: { legacyKey },
          },
        },
        stack.ids['ada'],
      ],
    );
    await stack.ownerQuery(
      'INSERT INTO core.module_exports(module_key,version,export_key,kind,export_version,contract_id,registration) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        moduleKey,
        '1.0.0',
        'settings.validate',
        'validator',
        '1.0.0',
        'hooks.settings.v1',
        validator,
      ],
    );
    await stack.ownerQuery(
      'INSERT INTO core.tenant_modules(tenant_id,module_key,version,artifact_sha256,revision,status) VALUES($1,$2,$3,$4,1,$5)',
      [tenant, moduleKey, '1.0.0', digest, 'installed'],
    );
    await stack.ownerQuery(
      'INSERT INTO core.agent_installation_modules(tenant_id,installation_id,module_key,version,artifact_sha256,exports) VALUES($1,$2,$3,$4,$5,$6)',
      [tenant, installation, moduleKey, '1.0.0', digest, JSON.stringify([])],
    );
    await stack.ownerQuery(
      'INSERT INTO core.agent_settings_contracts(schema_key,value_schema) VALUES($1,$2)',
      [schemaKey, valuesSchema],
    );
    await stack.ownerQuery(
      'INSERT INTO core.agent_settings_contracts(schema_key,value_schema) VALUES($1,$2)',
      [`${moduleKey}.1.0.0`, valuesSchema],
    );
    await stack.ownerQuery(
      `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
      SELECT tenant_id,gen_random_uuid(),agent_principal_id,$3,jsonb_build_object('moduleKey',$4::text) FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2`,
      [tenant, installation, capability, moduleKey],
    );
  }, 120000);
  afterAll(async () => {
    await stack?.stop();
  }, 120000);

  it('rejects a settings schema without an installed registered module', async () => {
    await expect(
      stack.tenantCommand(
        stack.ids['a2-mailbox-admin']!,
        stack.ids['tenantA']!,
        'agent.settings.put',
        {
          installationId: stack.ids['installationA'],
          settingsKey,
          schemaKey: 'hooks.uninstalled',
          expectedVersion: 0,
          values: { enabled: true },
        },
      ),
    ).rejects.toMatchObject({ code: 'capability_not_installed' });
  });

  it('invokes the registered validator with a protected context and persists a revision', async () => {
    const response = (await settingsWrite(0)) as Record<string, unknown>;
    expect(response['version']).toBe(1);
    expect(response['values']).toEqual({ enabled: true });
    const contexts = await stack.ownerQuery(
      'SELECT count(*)::integer AS count FROM core.module_dispatch_contexts',
    );
    expect(contexts.rows[0]?.['count']).toBe(0);
  });

  it('rejects a module validator denial without writing a new settings revision', async () => {
    await expect(settingsWrite(1, false)).rejects.toMatchObject({ code: 'validation_failed' });
    const revisions = await stack.ownerQuery(
      'SELECT count(*)::integer AS count FROM core.agent_settings_versions WHERE tenant_id=$1 AND installation_id=$2 AND settings_key=$3',
      [stack.ids['tenantA'], stack.ids['installationA'], settingsKey],
    );
    expect(revisions.rows[0]?.['count']).toBe(1);
  });

  it('admits only one of two concurrent settings CAS writers', async () => {
    const responses = await Promise.allSettled([settingsWrite(1), settingsWrite(1)]);
    expect(responses.filter((response) => response.status === 'fulfilled')).toHaveLength(1);
    const denial = responses.find((response) => response.status === 'rejected');
    expect(denial && 'reason' in denial && denial.reason).toMatchObject({
      code: 'version_conflict',
    });
    const current = await stack.ownerQuery(
      'SELECT version FROM core.agent_settings WHERE tenant_id=$1 AND installation_id=$2 AND settings_key=$3',
      [stack.ids['tenantA'], stack.ids['installationA'], settingsKey],
    );
    expect(Number(current.rows[0]?.['version'])).toBe(2);
  });

  it('keeps context fabrication and generic hook callers unavailable to API roles', async () => {
    const privileges = await stack.ownerQuery(`SELECT
      has_function_privilege('agentdb_api','core.module_hook_call(uuid,uuid,text,jsonb,jsonb,uuid,integer)','EXECUTE') AS hook,
      has_function_privilege('agentdb_queue_api','core.module_hook_call(uuid,uuid,text,jsonb,jsonb,uuid,integer)','EXECUTE') AS queue_hook,
      has_table_privilege('agentdb_api','core.module_dispatch_contexts','INSERT') AS fabricate`);
    expect(privileges.rows[0]).toEqual({ hook: false, queue_hook: false, fabricate: false });
  });

  it('requires explicit module installation for legacy specialization and creates no domain tables', async () => {
    const before = await stack.ownerQuery(
      'SELECT count(*)::integer AS count FROM pg_tables WHERE schemaname=$1',
      [schemaName],
    );
    await expect(
      stack.tenantCommand(
        stack.ids['a2-mailbox-admin']!,
        stack.ids['tenantA']!,
        'specializations.put',
        {
          installationId: stack.ids['installationA'],
          specializationKey: 'hooks.uninstalled',
          moduleKey: 'hooks.missing',
          expectedVersion: 0,
          extensionFields: [],
        },
      ),
    ).rejects.toMatchObject({ code: 'capability_not_installed' });
    const after = await stack.ownerQuery(
      'SELECT count(*)::integer AS count FROM pg_tables WHERE schemaname=$1',
      [schemaName],
    );
    expect(after.rows[0]?.['count']).toBe(before.rows[0]?.['count']);
  });

  it('commits merged effective settings and source revisions in the immutable governance snapshot', async () => {
    await stack.tenantCommand(
      stack.ids['a2-mailbox-admin']!,
      stack.ids['tenantA']!,
      'module.settings',
      {
        moduleKey,
        expectedRevision: 0,
        values: { label: 'tenant-default' },
      },
    );
    await stack.tenantCommand(
      stack.ids['a2-mailbox-admin']!,
      stack.ids['tenantA']!,
      'module.settings',
      {
        moduleKey,
        installationId: stack.ids['installationA'],
        expectedRevision: 0,
        values: { label: 'installation-override' },
      },
    );
    const snapshot = (await stack.tenantCommand(
      stack.ids['a2-mailbox-admin']!,
      stack.ids['tenantA']!,
      'governance.snapshot',
      { installationId: stack.ids['installationA'], settingsKey, expectedSettingsVersion: 2 },
    )) as Record<string, unknown>;
    expect(snapshot['settings']).toMatchObject({
      values: { enabled: true, label: 'installation-override' },
      version: 2,
    });
    expect(snapshot['moduleSettings']).toEqual({
      moduleKey,
      moduleVersion: '1.0.0',
      artifactSha256: digest,
      tenantRevision: 1,
      legacySettingsRevision: 2,
      installationRevision: 1,
    });
    const settings = snapshot['settings'] as Record<string, unknown>;
    const accepted = await acceptRunQuery(stack, 'hooks-settings-run');
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(202);
    const runId = accepted.body['runId'];
    await stack.ownerQuery(
      "SELECT core.assert_module_governance_snapshot($1,$2,$3,$4,decode($5,'hex'))",
      [
        stack.ids['tenantA'],
        stack.ids['installationA'],
        runId,
        snapshot['snapshotId'],
        settings['contentSha256'],
      ],
    );
    await expect(
      stack.ownerQuery(
        "SELECT core.assert_module_governance_snapshot($1,$2,$3,$4,decode($5,'hex'))",
        [
          stack.ids['tenantA'],
          stack.ids['installationA'],
          runId,
          snapshot['snapshotId'],
          'd'.repeat(64),
        ],
      ),
    ).rejects.toMatchObject({ message: expect.stringContaining('version_conflict') });
    const stalePolicy = await stack.ownerQuery(
      `INSERT INTO core.governance_snapshots(tenant_id,installation_id,settings_version_id,payload,content_sha256,actor_principal_id)
       SELECT tenant_id,installation_id,settings_version_id,payload||jsonb_build_object('policies',$2::jsonb),content_sha256,actor_principal_id
       FROM core.governance_snapshots WHERE snapshot_id=$1 RETURNING snapshot_id`,
      [
        snapshot['snapshotId'],
        JSON.stringify([
          {
            bindingId: randomUUID(),
            bindingVersion: 1,
            policyVersionId: randomUUID(),
            required: true,
          },
        ]),
      ],
    );
    await expect(
      stack.ownerQuery(
        "SELECT core.assert_module_governance_snapshot($1,$2,$3,$4,decode($5,'hex'))",
        [
          stack.ids['tenantA'],
          stack.ids['installationA'],
          runId,
          stalePolicy.rows[0]?.['snapshot_id'],
          settings['contentSha256'],
        ],
      ),
    ).rejects.toMatchObject({ message: expect.stringContaining('version_conflict') });
    // A new immutable source revision requires a fresh snapshot for newly admitted runs.
    await stack.tenantCommand(
      stack.ids['a2-mailbox-admin']!,
      stack.ids['tenantA']!,
      'module.settings',
      {
        moduleKey,
        installationId: stack.ids['installationA'],
        expectedRevision: 1,
        values: { label: 'next-override' },
      },
    );
    const next = await acceptRunQuery(stack, 'hooks-settings-next-run');
    expect(next.status, JSON.stringify(next.body)).toBe(202);
    await expect(
      stack.ownerQuery(
        "SELECT core.assert_module_governance_snapshot($1,$2,$3,$4,decode($5,'hex'))",
        [
          stack.ids['tenantA'],
          stack.ids['installationA'],
          next.body['runId'],
          snapshot['snapshotId'],
          settings['contentSha256'],
        ],
      ),
    ).rejects.toMatchObject({ message: expect.stringContaining('version_conflict') });
    // The old admitted run still uses its original effective settings and revisions.
    await stack.ownerQuery(
      "SELECT core.assert_module_governance_snapshot($1,$2,$3,$4,decode($5,'hex'))",
      [
        stack.ids['tenantA'],
        stack.ids['installationA'],
        runId,
        snapshot['snapshotId'],
        settings['contentSha256'],
      ],
    );
  });
});
