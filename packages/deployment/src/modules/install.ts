import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type pg from 'pg';

import {
  assertTransactionalModuleSql,
  loadModuleBundle,
  MODULE_KEY,
  MODULE_SHA256,
  ModuleContractError,
  type ModuleBundle,
} from '@agentdb/module-kit';
import {
  moduleSession,
  tenantInstallLock,
  transaction,
  record,
  uuid,
  safeCode,
  DeploymentBusyError,
  type ModuleLockOptions,
} from './session.js';
import {
  publishBundle,
  installPolicyBindings,
  dependencyExports,
  grantExports,
} from './registry.js';
import {
  verifyModuleCatalog,
  validateCollisions,
  retainedFunctionDefinitions,
  verifyRetainedFunctions,
} from './catalog.js';
export interface ApprovedModuleArtifact {
  moduleKey: string;
  artifactSha256: string;
  maintenance?: { migrationIds: string[]; replaceFunctions: string[] };
  retainPinnedWork?: boolean;
}
interface InstallRequest {
  tenantId: string;
  bundlePath: string;
  approvedArtifactSha256: string;
  installationId?: string;
  expectedRevision?: number;
  requirements?: unknown;
}
export interface ModulePlan {
  tenantId: string;
  moduleKey: string;
  moduleVersion: string;
  artifactSha256: string;
  baseVersion: string | null;
  baseRevision: number;
  pendingMigrations: { id: string; sha256: string }[];
  status: 'ready' | 'installed';
}
export interface ModuleInstallResult {
  tenantId: string;
  moduleKey: string;
  moduleVersion: string;
  artifactSha256: string;
  installationId?: string;
  attemptId: string;
  status: 'installed';
  revision: number;
  ledger: { id: string; sha256: string }[];
  reused: boolean;
}
function parseInstall(value: unknown): InstallRequest {
  const p = record(
    value,
    [
      'tenantId',
      'bundlePath',
      'approvedArtifactSha256',
      'installationId',
      'expectedRevision',
      'requirements',
    ],
    ['tenantId', 'bundlePath', 'approvedArtifactSha256'],
  );
  const result: InstallRequest = {
    tenantId: uuid(p['tenantId']),
    bundlePath: String(p['bundlePath']),
    approvedArtifactSha256: String(p['approvedArtifactSha256']),
  };
  if (
    typeof p['bundlePath'] !== 'string' ||
    p['bundlePath'].length < 1 ||
    p['bundlePath'].length > 4096 ||
    /[\x00-\x1f\x7f]/.test(p['bundlePath']) ||
    typeof p['approvedArtifactSha256'] !== 'string' ||
    !MODULE_SHA256.test(p['approvedArtifactSha256'])
  )
    throw new ModuleContractError('install artifact identity');
  if (p['installationId'] !== undefined) result.installationId = uuid(p['installationId']);
  if (p['expectedRevision'] !== undefined) {
    if (!Number.isSafeInteger(p['expectedRevision']) || Number(p['expectedRevision']) < 0)
      throw new ModuleContractError('install revision');
    result.expectedRevision = Number(p['expectedRevision']);
  }
  if (p['requirements'] !== undefined) result.requirements = p['requirements'];
  return result;
}
async function readPlan(
  client: pg.Client,
  p: InstallRequest,
  b: ModuleBundle,
): Promise<ModulePlan> {
  const m = b.manifest;
  const version = await client.query('SELECT max(sequence) AS head FROM core.schema_migrations');
  const head = Number(version.rows[0].head);
  if (head < m.platform.minSchema || head > m.platform.maxSchema)
    throw new ModuleContractError('platform compatibility');
  const tenant = await client.query(
    "SELECT 1 FROM core.tenants WHERE tenant_id=$1 AND lifecycle='active'",
    [p.tenantId],
  );
  if (!tenant.rowCount) throw new ModuleContractError('active tenant required');
  const current = (
    await client.query('SELECT * FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2', [
      p.tenantId,
      m.moduleKey,
    ])
  ).rows[0];
  const baseRevision = current ? Number(current.revision) : 0;
  if (p.expectedRevision !== undefined && p.expectedRevision !== baseRevision)
    throw new Error('version_conflict');
  if (current && current.version !== m.version && !m.upgradeFrom.includes(String(current.version)))
    throw new ModuleContractError('unsupported upgrade base');
  if (current?.version === m.version && current.artifact_sha256 !== b.artifactSha256)
    throw new ModuleContractError('installed artifact hash');
  if (current && current.version !== m.version) {
    const dependencies = await client.query(
      "SELECT exports FROM core.agent_installation_modules WHERE tenant_id=$1 AND module_key=$2 UNION ALL SELECT d.exports FROM core.run_module_dependencies d JOIN core.runs r USING(tenant_id,run_id) WHERE d.tenant_id=$1 AND d.module_key=$2 AND r.lifecycle NOT IN('succeeded','failed','cancelled')",
      [p.tenantId, m.moduleKey],
    );
    for (const dependency of dependencies.rows)
      for (const ref of dependency.exports as Record<string, unknown>[])
        if (
          !m.exports.some(
            (e) =>
              e.key === ref['key'] &&
              e.kind === ref['kind'] &&
              e.version === ref['exportVersion'] &&
              e.contractId === ref['contractId'],
          )
        )
          throw new ModuleContractError('incompatible dependent agent or unfinished work');
  }
  const ledger = await client.query(
    'SELECT migration_id,sha256 FROM core.module_migrations WHERE tenant_id=$1 AND module_key=$2 ORDER BY migration_id',
    [p.tenantId, m.moduleKey],
  );
  for (const row of ledger.rows)
    if (!m.migrations.some((f) => f.id === row.migration_id && f.sha256 === row.sha256))
      throw new ModuleContractError('applied module migration changed');
  await validateCollisions(client, p.tenantId, m);
  return {
    tenantId: p.tenantId,
    moduleKey: m.moduleKey,
    moduleVersion: m.version,
    artifactSha256: b.artifactSha256,
    baseVersion: current ? String(current.version) : null,
    baseRevision,
    pendingMigrations: m.migrations
      .filter((f) => !ledger.rows.some((r) => r.migration_id === f.id))
      .map((f) => ({ id: f.id, sha256: f.sha256 })),
    status: current?.version === m.version ? 'installed' : 'ready',
  };
}
async function assertReplacementDrained(
  client: pg.Client,
  p: InstallRequest,
  bundle: ModuleBundle,
  refs: Record<string, unknown>[],
): Promise<void> {
  const moduleKey = bundle.manifest.moduleKey;
  const current = await client.query(
    'SELECT version,artifact_sha256 FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2',
    [p.tenantId, moduleKey],
  );
  const active = current.rows[0] as { version: string; artifact_sha256: string } | undefined;
  const packageReplacement =
    active !== undefined &&
    (active.version !== bundle.manifest.version ||
      active.artifact_sha256 !== bundle.artifactSha256);
  const bindingReplacement = p.installationId
    ? (
        await client.query(
          'SELECT 1 FROM core.agent_installation_modules WHERE tenant_id=$1 AND installation_id=$2 AND module_key=$3 AND (version<>$4 OR artifact_sha256<>$5 OR exports<>$6::jsonb)',
          [
            p.tenantId,
            p.installationId,
            moduleKey,
            bundle.manifest.version,
            bundle.artifactSha256,
            JSON.stringify(refs),
          ],
        )
      ).rowCount !== 0
    : false;
  if (!packageReplacement && !bindingReplacement) return;

  // Pins are authoritative for current runs. The installation binding conservatively
  // covers runs admitted before the pin trigger existed.
  const live = await client.query(
    `SELECT 1 FROM core.runs r
      WHERE r.tenant_id=$1
        AND ($3::uuid IS NULL OR r.installation_id=$3)
        AND (
          EXISTS (SELECT 1 FROM core.run_module_dependencies d
            WHERE d.tenant_id=r.tenant_id AND d.run_id=r.run_id AND d.module_key=$2)
          OR (NOT EXISTS (SELECT 1 FROM core.run_module_dependencies d
                WHERE d.tenant_id=r.tenant_id AND d.run_id=r.run_id)
            AND EXISTS (SELECT 1 FROM core.agent_installation_modules i
              WHERE i.tenant_id=r.tenant_id AND i.installation_id=r.installation_id AND i.module_key=$2))
        )
        AND (
          r.lifecycle NOT IN ('succeeded','failed','cancelled')
          OR EXISTS (SELECT 1 FROM core.work_items w
            WHERE w.tenant_id=r.tenant_id AND w.run_id=r.run_id
              AND w.lifecycle NOT IN ('settled','dead'))
          OR EXISTS (SELECT 1 FROM core.processing_items p
            WHERE p.tenant_id=r.tenant_id AND p.run_id=r.run_id
              AND p.state IN ('queued','processing','retry','paused','review_required'))
          OR EXISTS (SELECT 1 FROM core.action_work_bindings b
            JOIN core.work_items w USING (tenant_id,work_item_id)
            JOIN core.actions a USING (tenant_id,action_id)
            WHERE w.tenant_id=r.tenant_id AND w.run_id=r.run_id
              AND a.lifecycle NOT IN ('succeeded','failed','rejected','cancelled'))
        )
      LIMIT 1`,
    [p.tenantId, moduleKey, packageReplacement ? null : p.installationId],
  );
  if (live.rowCount) throw new ModuleContractError('module dependency drain required');
}
// One audited, function-only invoice artifact may coexist with its retained 1.0.0 runs.
// The hashes commit the exact SQL; the ordinary drain guard applies to every other artifact.
const retainedInvoiceMigrations = new Map([
  [
    '000008__invoice_fx_comparison',
    'a076fbd3e1173ccaa33e49cab054813a5764beea3a7bdf4327b813b763e5995e',
  ],
  [
    '000009__invoice_fx_governance',
    '11ee8d19bd6f0e181935424b2a626096af1cf326d1e9e167df6d92aebca38dde',
  ],
  [
    '000010__invoice_dominance_exports',
    'a9e15ce2de3a9fdd0b5c631ebf0f5379a4b1d76b1657decdcd1526aefbba065c',
  ],
]);
// Exact 1.1.0 -> 1.3.0 invoice transition: reservation storage plus the
// privately wrapped dominance check and additive module validator. No other package may retain pinned work.
const retainedInvoice13Migrations = new Map([
  [
    '000011__invoice_transaction_reservations',
    'c5cdf803cd12f168e3f641794f21e5145dc85d98934b453684492fdda837f6a1',
  ],
  [
    '000012__invoice_existing_voucher_attachment',
    '1ac08453797cd5801d8892683b7aa25b672bbeb384b3a60a5138c941c4516e55',
  ],
  [
    '000013__invoice_module_settings_validator',
    '5d6ceed15c6e77892814ba287b9a37ddeac41f2f3f9301ed9df6ac474b250e0d',
  ],
]);
// Exact 1.3.0 -> 1.4.0 handoff changes only the namespace settings guard so a
// retained installation can yield its Gmail checkpoint to one active successor.
const retainedInvoice14Migrations = new Map([
  [
    '000014__invoice_retained_namespace_handoff',
    '8cfa852d3fb9beddfb0a08fbc9a7f59e355f375319be871dfd69905a4dfbd912',
  ],
]);
function permitsRetainedInvoiceUpgrade(
  p: InstallRequest,
  bundle: ModuleBundle,
  plan: ModulePlan,
  approved: ApprovedModuleArtifact,
): boolean {
  const exact13Maintenance =
    approved.maintenance?.migrationIds.length === 1 &&
    approved.maintenance.migrationIds[0] === '000012__invoice_existing_voucher_attachment' &&
    approved.maintenance.replaceFunctions.length === 1 &&
    approved.maintenance.replaceFunctions[0] === 'invoice_assert_material_dominance_private';
  const exact14Maintenance =
    approved.maintenance?.migrationIds.length === 1 &&
    approved.maintenance.migrationIds[0] === '000014__invoice_retained_namespace_handoff' &&
    approved.maintenance.replaceFunctions.length === 1 &&
    approved.maintenance.replaceFunctions[0] === 'invoice_assert_settings_private';
  return (
    approved.retainPinnedWork === true &&
    p.installationId === undefined &&
    bundle.manifest.moduleKey === 'cogit.invoice' &&
    bundle.manifest.retention === 'preserve' &&
    plan.status === 'ready' &&
    ((approved.maintenance === undefined &&
      bundle.manifest.version === '1.5.5' &&
      bundle.artifactSha256 ===
        '89b946c81863bdf417c759a67c8cdcc2fa5e918d4bfd355433fa535943751eae' &&
      plan.baseVersion === '1.5.4' &&
      plan.pendingMigrations.length === 0) ||
      (approved.maintenance === undefined &&
        bundle.manifest.version === '1.5.6' &&
        bundle.artifactSha256 ===
          '54dc480ad6cb0edaa4f755c74c5cbd830719dc586823ee4740c09445868c4b94' &&
        plan.baseVersion === '1.5.5' &&
        plan.pendingMigrations.length === 0) ||
      (approved.maintenance === undefined &&
        bundle.manifest.version === '1.1.0' &&
        bundle.artifactSha256 ===
          'a01916306adf1ae96a4a744a9bf41d9c649fb86fb8609121a35e2051b8430cf5' &&
        plan.baseVersion === '1.0.0' &&
        plan.pendingMigrations.length === retainedInvoiceMigrations.size &&
        plan.pendingMigrations.every(
          (migration) => retainedInvoiceMigrations.get(migration.id) === migration.sha256,
        )) ||
      (exact13Maintenance &&
        bundle.manifest.version === '1.3.0' &&
        bundle.artifactSha256 ===
          'f55148d6872a307d0115743ab4cf674510a7861520619d168742ac1a115574e0' &&
        plan.baseVersion === '1.1.0' &&
        plan.pendingMigrations.length === retainedInvoice13Migrations.size &&
        plan.pendingMigrations.every(
          (migration) => retainedInvoice13Migrations.get(migration.id) === migration.sha256,
        )) ||
      (exact14Maintenance &&
        bundle.manifest.version === '1.4.0' &&
        bundle.artifactSha256 ===
          'f63265370cbc34bfc0f5aa2b773fa25cf79e82afcf3dee43dc72032b70c66d37' &&
        plan.baseVersion === '1.3.0' &&
        plan.pendingMigrations.length === retainedInvoice14Migrations.size &&
        plan.pendingMigrations.every(
          (migration) => retainedInvoice14Migrations.get(migration.id) === migration.sha256,
        )) ||
      (approved.maintenance === undefined &&
        bundle.manifest.version === '1.4.1' &&
        bundle.artifactSha256 ===
          'e6474216bb4d4018ef753b7677a071aa09d3bbd7fe183516e1f7d2b1ebb0040d' &&
        plan.baseVersion === '1.4.0' &&
        plan.pendingMigrations.length === 0))
  );
}
async function lockActivationRow(
  client: pg.Client,
  tenantId: string,
  moduleKey: string,
  deadlineAt: number,
): Promise<void> {
  const remainingMs = Math.ceil(deadlineAt - performance.now());
  if (remainingMs <= 0) throw new DeploymentBusyError();
  try {
    // Transaction-local settings restore automatically on commit or rollback.
    await client.query("SELECT set_config('lock_timeout',$1,true)", [`${remainingMs}ms`]);
    await client.query(
      'SELECT 1 FROM core.tenant_modules WHERE tenant_id=$1 AND module_key=$2 FOR UPDATE',
      [tenantId, moduleKey],
    );
  } catch (error) {
    if (
      error !== null &&
      typeof error === 'object' &&
      'code' in error &&
      (error.code === '55P03' || error.code === '57014')
    )
      throw new DeploymentBusyError();
    throw error;
  }
}
function requireApproval(
  bundle: ModuleBundle,
  approval: ApprovedModuleArtifact[],
): ApprovedModuleArtifact {
  if (
    !approval.some(
      (a) =>
        a.moduleKey === bundle.manifest.moduleKey && a.artifactSha256 === bundle.artifactSha256,
    )
  )
    throw new Error('permission_denied');
  const approved = approval.find(
    (a) => a.moduleKey === bundle.manifest.moduleKey && a.artifactSha256 === bundle.artifactSha256,
  )!;
  const maintenance = approved.maintenance;
  if (
    maintenance !== undefined &&
    (!maintenance ||
      Object.keys(maintenance).some((key) => !['migrationIds', 'replaceFunctions'].includes(key)) ||
      !Array.isArray(maintenance.migrationIds) ||
      maintenance.migrationIds.length > 32 ||
      maintenance.migrationIds.some(
        (id) =>
          typeof id !== 'string' ||
          !bundle.manifest.migrations.some((migration) => migration.id === id),
      ) ||
      !Array.isArray(maintenance.replaceFunctions) ||
      maintenance.replaceFunctions.length > 128 ||
      maintenance.replaceFunctions.some(
        (name) => typeof name !== 'string' || !/^[a-z][a-z0-9_]{0,62}$/.test(name),
      ))
  )
    throw new ModuleContractError('maintenance approval scope');
  if (approved.retainPinnedWork !== undefined && approved.retainPinnedWork !== true)
    throw new ModuleContractError('retained work approval scope');
  return approved;
}
export async function planModule(
  config: pg.ClientConfig,
  value: unknown,
  approvals: ApprovedModuleArtifact[],
  options: ModuleLockOptions = {},
): Promise<ModulePlan> {
  const p = parseInstall(value);
  const bundle = await loadModuleBundle(p.bundlePath, p.approvedArtifactSha256);
  const approved = requireApproval(bundle, approvals);
  const refs = p.installationId
    ? dependencyExports(p.requirements, bundle.manifest, bundle.artifactSha256)
    : [];
  return moduleSession(
    config,
    (c) =>
      transaction(c, async () => {
        const plan = await readPlan(c, p, bundle);
        if (!permitsRetainedInvoiceUpgrade(p, bundle, plan, approved))
          await assertReplacementDrained(c, p, bundle, refs);
        return plan;
      }),
    options,
  );
}
export async function applyModule(
  config: pg.ClientConfig,
  value: unknown,
  approvals: ApprovedModuleArtifact[],
  options: ModuleLockOptions = {},
): Promise<ModuleInstallResult> {
  const p = parseInstall(value);
  const bundle = await loadModuleBundle(p.bundlePath, p.approvedArtifactSha256);
  const approved = requireApproval(bundle, approvals);
  for (const migration of bundle.manifest.migrations)
    assertTransactionalModuleSql(
      Buffer.from(bundle.files.get(migration.path)!).toString('utf8'),
      approved.maintenance?.migrationIds.includes(migration.id) ?? false,
    );
  const refs = p.installationId
    ? dependencyExports(p.requirements, bundle.manifest, bundle.artifactSha256)
    : [];
  return moduleSession(
    config,
    async (client, deadlineAt, restoreStatementTimeoutMs) =>
      tenantInstallLock(
        client,
        p.tenantId,
        async () => {
          const attemptId = randomUUID();
          let plan: ModulePlan;
          await transaction(client, async () => {
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,168))', [
              p.tenantId,
            ]);
            await lockActivationRow(client, p.tenantId, bundle.manifest.moduleKey, deadlineAt);
            // Interrupted transactions roll back SQL; success ledger is the reconciliation authority.
            await client.query(
              "UPDATE core.module_installation_runs SET status=CASE WHEN EXISTS(SELECT 1 FROM core.tenant_modules t WHERE t.tenant_id=$1 AND t.module_key=$2 AND t.version=target_version AND t.artifact_sha256=module_installation_runs.artifact_sha256) THEN 'installed' ELSE 'failed' END,error_code='interrupted_installation',finished_at=clock_timestamp() WHERE tenant_id=$1 AND module_key=$2 AND status IN('pending','applying')",
              [p.tenantId, bundle.manifest.moduleKey],
            );
            await client.query(
              'UPDATE core.tenant_modules SET admission_hold=NULL WHERE tenant_id=$1 AND module_key=$2 AND admission_hold IS NOT NULL',
              [p.tenantId, bundle.manifest.moduleKey],
            );
          });
          await transaction(client, async () => {
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,168))', [
              p.tenantId,
            ]);
            // Admission takes this row FOR SHARE before it pins a run. Keep the
            // row lock through the drain scan and durable hold commit.
            await lockActivationRow(client, p.tenantId, bundle.manifest.moduleKey, deadlineAt);
            plan = await readPlan(client, p, bundle);
            if (!permitsRetainedInvoiceUpgrade(p, bundle, plan, approved))
              await assertReplacementDrained(client, p, bundle, refs);
            await client.query(
              "INSERT INTO core.module_installation_runs(tenant_id,attempt_id,module_key,target_version,artifact_sha256,base_version,base_revision,status) VALUES($1,$2,$3,$4,$5,$6,$7,'applying')",
              [
                p.tenantId,
                attemptId,
                plan.moduleKey,
                plan.moduleVersion,
                plan.artifactSha256,
                plan.baseVersion,
                plan.baseRevision,
              ],
            );
            await client.query(
              'UPDATE core.tenant_modules SET admission_hold=$3 WHERE tenant_id=$1 AND module_key=$2',
              [p.tenantId, plan.moduleKey, attemptId],
            );
          });
          try {
            return await transaction(client, async () => {
              await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,168))', [
                p.tenantId,
              ]);
              const checked = await readPlan(client, p, bundle);
              if (checked.baseRevision !== plan.baseRevision) throw new Error('version_conflict');
              await publishBundle(client, bundle);
              const schema = `tenant_t_${p.tenantId.replaceAll('-', '')}`;
              await client.query(
                'INSERT INTO core.tenant_domain_schemas(tenant_id,schema_name) VALUES($1,$2) ON CONFLICT DO NOTHING',
                [p.tenantId, schema],
              );
              await client.query(
                `CREATE SCHEMA IF NOT EXISTS ${`"${schema}"`} AUTHORIZATION agentdb_owner`,
              );
              await client.query(
                `REVOKE ALL ON SCHEMA ${`"${schema}"`} FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator`,
              );
              const retained = await retainedFunctionDefinitions(client, schema);
              const replacementRows = await client.query(
                'SELECT p.oid::text AS oid FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=$1 AND p.proname=ANY($2::text[])',
                [schema, approved.maintenance?.replaceFunctions ?? []],
              );
              const approvedReplacementOids = new Set<string>(
                replacementRows.rows.map((row) => String(row.oid)),
              );
              for (const migration of bundle.manifest.migrations.filter((f) =>
                plan.pendingMigrations.some((p) => p.id === f.id),
              )) {
                await client.query(
                  Buffer.from(bundle.files.get(migration.path)!)
                    .toString('utf8')
                    .replaceAll('{{tenantSchema}}', `"${schema}"`),
                );
                await client.query(
                  'INSERT INTO core.module_migrations(tenant_id,module_key,migration_id,sha256,attempt_id) VALUES($1,$2,$3,$4,$5)',
                  [p.tenantId, plan.moduleKey, migration.id, migration.sha256, attemptId],
                );
              }
              await verifyRetainedFunctions(client, schema, retained, approvedReplacementOids);
              await verifyModuleCatalog(client, schema, bundle.manifest);
              const revision =
                plan.status === 'installed' ? plan.baseRevision : plan.baseRevision + 1;
              await client.query(
                "INSERT INTO core.tenant_modules(tenant_id,module_key,version,artifact_sha256,revision,status) VALUES($1,$2,$3,$4,$5,'installed') ON CONFLICT(tenant_id,module_key) DO UPDATE SET version=EXCLUDED.version,artifact_sha256=EXCLUDED.artifact_sha256,revision=EXCLUDED.revision,status='installed',admission_hold=NULL",
                [p.tenantId, plan.moduleKey, plan.moduleVersion, plan.artifactSha256, revision],
              );
              await installPolicyBindings(client, p.tenantId, bundle.manifest);
              if (p.installationId)
                await installPolicyBindings(client, p.tenantId, bundle.manifest, p.installationId);
              await grantExports(client, p.tenantId, bundle.manifest, p.installationId, refs);
              if (p.installationId && bundle.manifest.hooks?.legacyPolicies?.length)
                await client.query('SELECT core.ensure_module_legacy_policy_bindings($1,$2)', [
                  p.tenantId,
                  p.installationId,
                ]);
              await client.query(
                "UPDATE core.module_installation_runs SET status='installed',finished_at=clock_timestamp() WHERE tenant_id=$1 AND attempt_id=$2",
                [p.tenantId, attemptId],
              );
              await client.query(
                "SELECT core.append_event($1,$2,'module.installed',$3,NULL,NULL,core.tenant_audit_stream_id($1),$4,NULL,NULL)",
                [
                  p.tenantId,
                  randomUUID(),
                  {
                    moduleKey: plan.moduleKey,
                    moduleVersion: plan.moduleVersion,
                    artifactSha256: plan.artifactSha256,
                    attemptId,
                    revision,
                    installationId: p.installationId ?? null,
                  },
                  `module-install:${attemptId}`,
                ],
              );
              const result: ModuleInstallResult = {
                tenantId: p.tenantId,
                moduleKey: plan.moduleKey,
                moduleVersion: plan.moduleVersion,
                artifactSha256: plan.artifactSha256,
                attemptId,
                status: 'installed',
                revision,
                ledger: bundle.manifest.migrations.map((f) => ({ id: f.id, sha256: f.sha256 })),
                reused: plan.status === 'installed',
              };
              if (p.installationId) result.installationId = p.installationId;
              return result;
            });
          } catch (error) {
            await transaction(client, async () => {
              await client.query(
                "UPDATE core.module_installation_runs SET status='failed',error_code=$3,finished_at=clock_timestamp() WHERE tenant_id=$1 AND attempt_id=$2",
                [p.tenantId, attemptId, safeCode(error)],
              );
              await client.query(
                'UPDATE core.tenant_modules SET admission_hold=NULL WHERE tenant_id=$1 AND module_key=$2 AND admission_hold=$3',
                [p.tenantId, bundle.manifest.moduleKey, attemptId],
              );
              await client.query(
                "SELECT core.append_event($1,$2,'module.installation.failed',$3,NULL,NULL,core.tenant_audit_stream_id($1),$4,NULL,NULL)",
                [
                  p.tenantId,
                  randomUUID(),
                  { moduleKey: bundle.manifest.moduleKey, attemptId, errorCode: safeCode(error) },
                  `module-install:${attemptId}`,
                ],
              );
            });
            throw error;
          }
        },
        deadlineAt,
        restoreStatementTimeoutMs,
      ),
    options,
  );
}
export async function inspectModules(
  config: pg.ClientConfig,
  value: unknown,
  options: ModuleLockOptions = {},
): Promise<Record<string, unknown>> {
  const p = record(value, ['tenantId', 'moduleKey', 'attemptId'], ['tenantId']);
  const tenantId = uuid(p['tenantId']);
  if (p['moduleKey'] !== undefined && !MODULE_KEY.test(String(p['moduleKey'])))
    throw new ModuleContractError('module key');
  return moduleSession(
    config,
    (c) =>
      transaction(c, async () => ({
        tenantId,
        modules: (
          await c.query(
            'SELECT t.module_key AS "moduleKey",t.version AS "moduleVersion",t.artifact_sha256 AS "artifactSha256",t.revision,t.status,t.admission_hold AS "admissionHold",v.contract_bundle AS contracts FROM core.tenant_modules t JOIN core.module_versions v ON v.module_key=t.module_key AND v.version=t.version WHERE t.tenant_id=$1 AND ($2::text IS NULL OR t.module_key=$2)',
            [tenantId, p['moduleKey'] ?? null],
          )
        ).rows,
        attempts: (
          await c.query(
            'SELECT attempt_id AS "attemptId",module_key AS "moduleKey",target_version AS "targetVersion",artifact_sha256 AS "artifactSha256",status,error_code AS "errorCode" FROM core.module_installation_runs WHERE tenant_id=$1 AND ($2::text IS NULL OR module_key=$2) AND ($3::uuid IS NULL OR attempt_id=$3) ORDER BY created_at DESC LIMIT 100',
            [tenantId, p['moduleKey'] ?? null, p['attemptId'] ?? null],
          )
        ).rows,
      })),
    options,
  );
}
