import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import { CORE_MIGRATION_LOCK_KEYS } from '@agentdb/db-core';
import {
  canonicalJson,
  generateModuleContractBundle,
  MODULE_KEY,
  MODULE_VERSION,
  MODULE_SHA256,
  type ModuleBundle,
  type ModuleManifest,
  ModuleContractError,
} from '@agentdb/module-kit';
import { assertObjectContracts } from './object-types.js';
import { DEPLOYMENT_PRINCIPAL, record } from './session.js';
function compatibleLegacySchema(old: unknown, next: unknown): boolean {
  if (
    !old ||
    !next ||
    typeof old !== 'object' ||
    typeof next !== 'object' ||
    Array.isArray(old) ||
    Array.isArray(next)
  )
    return false;
  const a = old as Record<string, unknown>,
    b = next as Record<string, unknown>;
  if (canonicalJson(a['type']) !== canonicalJson(b['type'])) return false;
  if (
    a['enum'] &&
    (!Array.isArray(b['enum']) ||
      (b['enum'] as unknown[]).some((v) => !(a['enum'] as unknown[]).includes(v)))
  )
    return false;
  for (const key of ['minimum', 'minLength', 'minItems'])
    if (a[key] !== undefined && (b[key] === undefined || Number(b[key]) < Number(a[key])))
      return false;
  for (const key of ['maximum', 'maxLength', 'maxItems'])
    if (a[key] !== undefined && (b[key] === undefined || Number(b[key]) > Number(a[key])))
      return false;
  if (a['properties']) {
    const ap = a['properties'] as Record<string, unknown>,
      bp = b['properties'] as Record<string, unknown>;
    if (
      !bp ||
      canonicalJson(Object.keys(ap).sort()) !== canonicalJson(Object.keys(bp).sort()) ||
      Object.keys(ap).some((k) => !compatibleLegacySchema(ap[k], bp[k])) ||
      a['additionalProperties'] !== b['additionalProperties'] ||
      (a['required'] as string[] | undefined)?.some(
        (k) => !(b['required'] as string[] | undefined)?.includes(k),
      )
    )
      return false;
  }
  if (a['items'] && !compatibleLegacySchema(a['items'], b['items'])) return false;
  return true;
}
async function registerSettingsContract(
  client: pg.Client,
  m: ModuleManifest,
  key: string,
  schema: unknown,
  legacy: boolean,
): Promise<void> {
  const old = await client.query(
    'SELECT value_schema FROM core.agent_settings_contracts WHERE schema_key=$1',
    [key],
  );
  if (!old.rowCount) {
    await client.query(
      'INSERT INTO core.agent_settings_contracts(schema_key,value_schema) VALUES($1,$2)',
      [key, schema],
    );
    return;
  }
  if (canonicalJson(old.rows[0].value_schema) === canonicalJson(schema)) return;
  const adopted =
    legacy &&
    m.hooks?.specialization?.legacyKey &&
    (
      await client.query(
        "SELECT 1 FROM core.module_versions WHERE module_key=$1 AND version='0.0.0' AND manifest->>'legacyModuleKey'=$2",
        [m.moduleKey, m.hooks.specialization.legacyKey],
      )
    ).rowCount;
  if (!adopted || !compatibleLegacySchema(old.rows[0].value_schema, schema))
    throw new ModuleContractError('settings contract alias collision');
  // Preserve the published historical row; the approved package's private semantic
  // validator retains the legacy pattern and unique-item assertions.
}
export async function publishBundle(client: pg.Client, bundle: ModuleBundle): Promise<void> {
  // A RELEASE probe fails outside an explicit caller transaction before any write.
  // The second savepoint contains every helper write if a direct caller catches
  // a publication error before committing its transaction.
  await client.query('SAVEPOINT module_publish_probe');
  await client.query('RELEASE SAVEPOINT module_publish_probe');
  await client.query('SAVEPOINT module_publish');
  try {
    await client.query('SELECT pg_advisory_xact_lock($1,$2)', [...CORE_MIGRATION_LOCK_KEYS]);
    const checked = await assertObjectContracts(client, bundle);
    if (!checked.reused) await writeBundle(client, bundle, checked.missing);
    await client.query('RELEASE SAVEPOINT module_publish');
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT module_publish');
    await client.query('RELEASE SAVEPOINT module_publish');
    throw error;
  }
}

async function writeBundle(
  client: pg.Client,
  bundle: ModuleBundle,
  missingTypes: ReadonlySet<string>,
): Promise<void> {
  const { manifest: m, artifactSha256: digest } = bundle;
  await client.query(
    "INSERT INTO core.modules(module_key,publication_authority) VALUES($1,'approved_first_party') ON CONFLICT DO NOTHING",
    [m.moduleKey],
  );
  await client.query(
    'INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,approved_by,contract_bundle) VALUES($1,$2,$3,$4,$5,$6)',
    [
      m.moduleKey,
      m.version,
      digest,
      m,
      DEPLOYMENT_PRINCIPAL,
      generateModuleContractBundle(m, digest, bundle.semanticContract),
    ],
  );
  for (const e of m.exports)
    await client.query('INSERT INTO core.module_exports VALUES($1,$2,$3,$4,$5,$6,$7)', [
      m.moduleKey,
      m.version,
      e.key,
      e.kind,
      e.version,
      e.contractId,
      e,
    ]);
  const insertedTypes = new Set<string>();
  for (const r of m.resources) {
    await client.query('INSERT INTO core.module_resources VALUES($1,$2,$3,$4)', [
      m.moduleKey,
      m.version,
      r.key,
      r,
    ]);
    const typeIdentity = `${r.objectType}/${r.objectTypeVersion}`;
    if (missingTypes.has(typeIdentity) && !insertedTypes.has(typeIdentity)) {
      await client.query(
        'INSERT INTO core.object_types(type_key,display_name) VALUES($1,$2) ON CONFLICT DO NOTHING',
        [r.objectType, r.key],
      );
      await client.query(
        'INSERT INTO core.object_type_versions(type_key,type_version,contract) VALUES($1,$2,$3)',
        [
          r.objectType,
          r.objectTypeVersion,
          { moduleKey: m.moduleKey, fields: r.fields, storage: 'tenant_domain' },
        ],
      );
      insertedTypes.add(typeIdentity);
    }
  }
  if (m.settings)
    await registerSettingsContract(
      client,
      m,
      `${m.moduleKey}.${m.version}`,
      m.settings.schema,
      false,
    );
  for (const event of m.eventTypes ?? []) {
    const existing = await client.query(
      'SELECT contract FROM core.event_type_versions WHERE type_key=$1 AND type_version=$2',
      [event.key, event.version],
    );
    if (
      existing.rowCount &&
      existing.rows[0].contract.moduleKey &&
      (existing.rows[0].contract.moduleKey !== m.moduleKey ||
        canonicalJson(existing.rows[0].contract.payloadSchema) !==
          canonicalJson(event.payloadSchema))
    )
      throw new ModuleContractError('event type collision');
    await client.query(
      'INSERT INTO core.event_types(type_key,display_name) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [event.key, event.displayName],
    );
    await client.query(
      'INSERT INTO core.event_type_versions(type_key,type_version,contract) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',
      [event.key, event.version, { moduleKey: m.moduleKey, payloadSchema: event.payloadSchema }],
    );
  }
  for (const alias of [
    {
      key: m.hooks?.settings?.schemaKey,
      schema: m.exports.find((e) => e.key === m.hooks?.settings?.validate)?.inputSchema
        .properties?.['values'],
    },
    {
      key: m.hooks?.governance?.factsSchemaKey,
      schema: m.exports.find((e) => e.key === m.hooks?.governance?.validate)?.inputSchema
        .properties?.['facts'],
    },
  ])
    if (alias.key && alias.schema)
      await registerSettingsContract(client, m, alias.key, alias.schema, true);
}
export async function installPolicyBindings(
  client: pg.Client,
  tenantId: string,
  m: ModuleManifest,
  installationId?: string,
): Promise<void> {
  for (const policy of m.policies) {
    await client.query(
      'INSERT INTO core.policies(tenant_id,policy_key) VALUES($1,$2) ON CONFLICT DO NOTHING',
      [tenantId, policy.key],
    );
    const identities = await client.query(
      'SELECT policy_id FROM core.policies WHERE tenant_id=$1 AND policy_key=$2',
      [tenantId, policy.key],
    );
    const policyId = String(identities.rows[0].policy_id);
    for (const point of policy.enforcementPoints.slice(0, 1)) {
      let published = await client.query(
        'SELECT policy_version_id FROM core.policy_versions WHERE tenant_id=$1 AND policy_id=$2 AND module_key=$3 AND module_version=$4 AND enforcement_point=$5',
        [tenantId, policyId, m.moduleKey, m.version, point],
      );
      const evaluator = m.exports.find((e) => e.key === policy.evaluator)!;
      const wasPublished = Boolean(published.rowCount);
      if (!published.rowCount)
        published = await client.query(
          'INSERT INTO core.policy_versions(tenant_id,policy_id,version,evaluator_key,evaluator_version,enforcement_point,parameters,content_sha256,actor_principal_id,module_key,module_version,evaluator_export,evaluator_export_version) SELECT $1,$2,COALESCE(max(version),0)+1,$3,1,$4,$5,sha256(convert_to($6,$7)),$8,$9,$10,$3,$11 FROM core.policy_versions WHERE tenant_id=$1 AND policy_id=$2 RETURNING policy_version_id',
          [
            tenantId,
            policyId,
            evaluator.key,
            point,
            policy.defaults,
            canonicalJson(policy),
            'UTF8',
            DEPLOYMENT_PRINCIPAL,
            m.moduleKey,
            m.version,
            evaluator.version,
          ],
        );
      const versionId = String(published.rows[0].policy_version_id);
      if (!wasPublished)
        await client.query(
          "SELECT core.append_event($1,$2,'policy.published',$3,NULL,NULL,core.tenant_audit_stream_id($1),NULL,NULL,NULL)",
          [
            tenantId,
            randomUUID(),
            {
              policyId,
              policyKey: policy.key,
              policyVersionId: versionId,
              moduleKey: m.moduleKey,
              moduleVersion: m.version,
              actorPrincipalId: DEPLOYMENT_PRINCIPAL,
            },
          ],
        );
      const bound = await client.query(
        'SELECT * FROM core.policy_bindings WHERE tenant_id=$1 AND policy_id=$2 AND module_key=$3 AND installation_id IS NOT DISTINCT FROM $4::uuid FOR UPDATE',
        [tenantId, policyId, m.moduleKey, installationId ?? null],
      );
      const current = bound.rows[0];
      const bindingId = current ? String(current.binding_id) : randomUUID();
      const revision = current ? Number(current.version) + 1 : 1;
      if (current?.policy_version_id === versionId && current.active && current.required) continue;
      if (current)
        await client.query(
          'UPDATE core.policy_bindings SET policy_version_id=$3,version=$4,active=true,required=true WHERE tenant_id=$1 AND binding_id=$2',
          [tenantId, bindingId, versionId, revision],
        );
      else
        await client.query(
          'INSERT INTO core.policy_bindings(tenant_id,installation_id,binding_id,policy_id,policy_version_id,version,required,active,scope_kind,module_key) VALUES($1,$2,$3,$4,$5,$6,true,true,$7,$8)',
          [
            tenantId,
            installationId ?? null,
            bindingId,
            policyId,
            versionId,
            revision,
            installationId ? 'installation' : 'tenant_module',
            m.moduleKey,
          ],
        );
      await client.query(
        'INSERT INTO core.policy_binding_versions(tenant_id,binding_id,version,policy_version_id,required,active,actor_principal_id) VALUES($1,$2,$3,$4,true,true,$5)',
        [tenantId, bindingId, revision, versionId, DEPLOYMENT_PRINCIPAL],
      );
      await client.query(
        "SELECT core.append_event($1,$2,'policy.binding.changed',$3,NULL,NULL,core.tenant_audit_stream_id($1),NULL,NULL,NULL)",
        [
          tenantId,
          randomUUID(),
          {
            installationId: installationId ?? null,
            bindingId,
            policyVersionId: versionId,
            version: revision,
            required: true,
            active: true,
            moduleKey: m.moduleKey,
            actorPrincipalId: DEPLOYMENT_PRINCIPAL,
          },
        ],
      );
    }
  }
}
export function dependencyExports(
  value: unknown,
  m: ModuleManifest,
  digest: string,
): Record<string, unknown>[] {
  if (!Array.isArray(value) || value.length > 64)
    throw new ModuleContractError('requirements list required');
  const requirements = value.map((v) =>
    record(
      v,
      ['module_key', 'version', 'artifact_sha256', 'exports'],
      ['module_key', 'version', 'artifact_sha256', 'exports'],
    ),
  );
  if (new Set(requirements.map((r) => r['module_key'])).size !== requirements.length)
    throw new ModuleContractError('duplicate module requirement');
  for (const r of requirements) {
    if (
      typeof r['module_key'] !== 'string' ||
      !MODULE_KEY.test(r['module_key']) ||
      typeof r['version'] !== 'string' ||
      r['version'].length > 32 ||
      !MODULE_VERSION.test(r['version']) ||
      typeof r['artifact_sha256'] !== 'string' ||
      !MODULE_SHA256.test(r['artifact_sha256']) ||
      !Array.isArray(r['exports']) ||
      r['exports'].length > 128
    )
      throw new ModuleContractError('requirement identity');
    const refs = r['exports'].map((v) =>
      record(
        v,
        ['kind', 'key', 'export_version', 'contract_id'],
        ['kind', 'key', 'export_version', 'contract_id'],
      ),
    );
    if (
      new Set(refs.map((v) => v['key'])).size !== refs.length ||
      refs.some(
        (v) =>
          !['query', 'command'].includes(String(v['kind'])) ||
          typeof v['key'] !== 'string' ||
          !MODULE_KEY.test(v['key']) ||
          typeof v['contract_id'] !== 'string' ||
          !MODULE_KEY.test(v['contract_id']) ||
          typeof v['export_version'] !== 'string' ||
          v['export_version'].length > 32 ||
          !MODULE_VERSION.test(v['export_version']),
      )
    )
      throw new ModuleContractError('requirement export');
  }
  const matches = requirements.filter((r) => r['module_key'] === m.moduleKey);
  if (
    matches.length !== 1 ||
    matches[0]!['version'] !== m.version ||
    matches[0]!['artifact_sha256'] !== digest ||
    !Array.isArray(matches[0]!['exports'])
  )
    throw new ModuleContractError('installation module requirement');
  return (matches[0]!['exports'] as unknown[]).map((value) => {
    const r = record(
      value,
      ['kind', 'key', 'export_version', 'contract_id'],
      ['kind', 'key', 'export_version', 'contract_id'],
    );
    const e = m.exports.find(
      (e) =>
        e.key === r['key'] &&
        e.kind === r['kind'] &&
        e.version === r['export_version'] &&
        e.contractId === r['contract_id'] &&
        e.callerKinds.includes('fenced_worker'),
    );
    if (!e) throw new ModuleContractError('requirement export unavailable');
    return { kind: e.kind, key: e.key, exportVersion: e.version, contractId: e.contractId };
  });
}
export async function grantExports(
  client: pg.Client,
  tenantId: string,
  m: ModuleManifest,
  installationId: string | undefined,
  refs: Record<string, unknown>[],
): Promise<void> {
  let principal: string | undefined;
  if (installationId) {
    const rows = await client.query(
      "SELECT agent_principal_id FROM core.agent_installations WHERE tenant_id=$1 AND installation_id=$2 AND status='active'",
      [tenantId, installationId],
    );
    if (!rows.rowCount) throw new ModuleContractError('installation tenant binding');
    principal = String(rows.rows[0].agent_principal_id);
    await client.query(
      'INSERT INTO core.agent_installation_modules VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(tenant_id,installation_id,module_key) DO UPDATE SET version=EXCLUDED.version,artifact_sha256=EXCLUDED.artifact_sha256,exports=EXCLUDED.exports',
      [
        tenantId,
        installationId,
        m.moduleKey,
        m.version,
        (
          await client.query(
            'SELECT artifact_sha256 FROM core.module_versions WHERE module_key=$1 AND version=$2',
            [m.moduleKey, m.version],
          )
        ).rows[0].artifact_sha256,
        JSON.stringify(refs),
      ],
    );
  }
  const operators = await client.query(
    'SELECT DISTINCT operator_principal_id FROM core.application_bindings WHERE tenant_id=$1',
    [tenantId],
  );
  for (const e of m.exports) {
    const principals = [
      ...(e.callerKinds.includes('tenant_client')
        ? operators.rows.map((r) => String(r.operator_principal_id))
        : []),
      ...(principal &&
      (refs.some((r) => r['key'] === e.key) || e.internal || !['query', 'command'].includes(e.kind))
        ? [principal]
        : []),
    ];
    for (const p of principals) {
      const grantId = randomUUID();
      const added = await client.query(
        "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) SELECT $1,$2,$3,$4,$5 WHERE NOT EXISTS(SELECT 1 FROM core.capability_grants WHERE tenant_id=$1 AND principal_id=$3 AND capability=$4 AND scope=jsonb_build_object('moduleKey',$6::text) AND revoked_at IS NULL) ON CONFLICT DO NOTHING",
        [tenantId, grantId, p, e.capability, { moduleKey: m.moduleKey }, m.moduleKey],
      );
      if (added.rowCount)
        await client.query(
          "SELECT core.append_event($1,$2,'module.grant.changed',$3,NULL,NULL,core.tenant_audit_stream_id($1),$4,NULL,NULL)",
          [
            tenantId,
            randomUUID(),
            {
              moduleKey: m.moduleKey,
              grantId,
              principalId: p,
              capability: e.capability,
              installationId: installationId ?? null,
            },
            `module-grant:${grantId}`,
          ],
        );
    }
  }
}
