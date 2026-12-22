import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type pg from 'pg';

import {
  assertPlatformContractCompatible,
  assertTransactionalModuleSql,
  canonicalJson,
  generateModuleContractBundle,
  loadModuleBundle,
  MODULE_KEY,
  MODULE_SHA256,
  ModuleContractError,
  type ModuleBundle,
} from '@agentdb/module-kit';
import {
  moduleSession,
  tenantInstallLock,
  transactionInstallLock,
  transaction,
  beginDeploymentRequest,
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
import { readPublishedPlatformContract } from './platform-contract.js';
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
// Format-1 platform compatibility, checked before any legacy registry table is read.
async function assertLegacyPlatform(client: pg.Client, b: ModuleBundle): Promise<void> {
  const m = b.manifest;
  if ('contract' in m.platform) {
    const sql = m.migrations.map((f) =>
      new TextDecoder().decode(b.files.get(f.path) ?? new Uint8Array()),
    );
    assertPlatformContractCompatible(
      m.platform.contract,
      await readPublishedPlatformContract(client),
      sql,
    );
  } else {
    const version = await client.query('SELECT max(version) AS head FROM core.schema_migrations');
    const head = Number(version.rows[0].head);
    if (!Number.isFinite(head) || head < m.platform.minSchema || head > m.platform.maxSchema)
      throw new ModuleContractError('platform compatibility');
  }
}
async function readPlan(
  client: pg.Client,
  p: InstallRequest,
  b: ModuleBundle,
): Promise<ModulePlan> {
  const m = b.manifest;
  await assertLegacyPlatform(client, b);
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
  if (isApprovedV2(bundle)) {
    if (approved.maintenance) throw new ModuleContractError('unsupported approved v2 maintenance');
    return approvedV2(config, p, bundle, false, options);
  }
  const refs = p.installationId
    ? dependencyExports(p.requirements, bundle.manifest, bundle.artifactSha256)
    : [];
  return moduleSession(
    config,
    (c) =>
      transaction(c, options.principalId, async () => {
        const plan = await readPlan(c, p, bundle);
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
  if (isApprovedV2(bundle)) {
    if (approved.maintenance) throw new ModuleContractError('unsupported approved v2 maintenance');
    return approvedV2(config, p, bundle, true, options);
  }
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
    async (client, deadlineAt, restoreStatementTimeoutMs) => {
      // The timestamp baseline publishes only platform contract 2, which no format-1
      // artifact satisfies, and has no legacy module registry to lock or repair.
      await assertLegacyPlatform(client, bundle);
      return tenantInstallLock(
        client,
        p.tenantId,
        async () => {
          const attemptId = randomUUID();
          let plan: ModulePlan;
          await transaction(client, options.principalId, async () => {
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
          await transaction(client, options.principalId, async () => {
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,168))', [
              p.tenantId,
            ]);
            // Admission takes this row FOR SHARE before it pins a run. Keep the
            // row lock through the drain scan and durable hold commit.
            await lockActivationRow(client, p.tenantId, bundle.manifest.moduleKey, deadlineAt);
            plan = await readPlan(client, p, bundle);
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
            return await transaction(client, options.principalId, async () => {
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
            await transaction(client, options.principalId, async () => {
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
      );
    },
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
  if (p['attemptId'] !== undefined) uuid(p['attemptId']);
  return moduleSession(
    config,
    async (c) => {
      if ((await readPublishedPlatformContract(c))?.major === 2)
        return inspectApprovedV2(c, tenantId, p['moduleKey'], p['attemptId'], options.principalId);
      return transaction(c, options.principalId, async () => ({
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
      }));
    },
    options,
  );
}

// Approved format-2 / platform-2 installation shares the protected installer boundary.
function isApprovedV2(b: ModuleBundle): boolean {
  return (
    b.manifest.formatVersion === 2 &&
    'contract' in b.manifest.platform &&
    b.manifest.platform.contract.major === 2
  );
}

/** Exact approved artifacts only. This never accepts tenant-provisioner SQL. */
async function approvedV2(
  config: pg.ClientConfig,
  p: InstallRequest,
  b: ModuleBundle,
  apply: false,
  options: ModuleLockOptions,
): Promise<ModulePlan>;
async function approvedV2(
  config: pg.ClientConfig,
  p: InstallRequest,
  b: ModuleBundle,
  apply: true,
  options: ModuleLockOptions,
): Promise<ModuleInstallResult>;
async function approvedV2(
  config: pg.ClientConfig,
  p: InstallRequest,
  b: ModuleBundle,
  apply: boolean,
  options: ModuleLockOptions,
): Promise<ModulePlan | ModuleInstallResult> {
  const m = b.manifest;
  // Unimplemented optional protocols fail closed; an ABI claim cannot silently
  // remove a policy, evidence loader, settings validator or semantic contract.
  if (
    !('contract' in m.platform) ||
    m.policies.length ||
    m.evidence.length ||
    m.hooks ||
    m.semanticContract ||
    m.eventTypes?.length ||
    m.settings?.validator ||
    m.exports.some((e) => !['query', 'command'].includes(e.kind) || e.requiredPolicies.length)
  )
    throw new ModuleContractError('unsupported approved v2 feature');
  const contract = m.platform.contract;
  const sql = m.migrations.map((f) => Buffer.from(b.files.get(f.path)!).toString('utf8'));
  for (const text of sql) assertTransactionalModuleSql(text);
  const refs = p.installationId ? dependencyExports(p.requirements, m, b.artifactSha256) : [];
  return moduleSession(
    config,
    async (c, deadlineAt, restoreStatementTimeoutMs) => {
      await c.query('BEGIN');
      try {
        await beginDeploymentRequest(c, options.principalId);
        await c.query(
          `SELECT set_config('agentdb.scope','platform',true),
        set_config('agentdb.tenant_id',$1,true)`,
          [p.tenantId],
        );
        await transactionInstallLock(c, p.tenantId, deadlineAt, restoreStatementTimeoutMs);
        assertPlatformContractCompatible(contract, await readPublishedPlatformContract(c), sql);
        if (
          !(
            await c.query("SELECT 1 FROM core.tenants WHERE tenant_id=$1 AND lifecycle='active'", [
              p.tenantId,
            ])
          ).rowCount
        )
          throw new ModuleContractError('active tenant required');
        await transactionInstallLock(
          c,
          `approved-module:${m.moduleKey}`,
          deadlineAt,
          restoreStatementTimeoutMs,
        );
        const remainingMs = Math.ceil(deadlineAt - performance.now());
        if (remainingMs <= 0) throw new DeploymentBusyError();
        await c.query("SELECT set_config('lock_timeout',$1,true)", [`${remainingMs}ms`]);
        const current = (
          await c.query(
            `SELECT * FROM core.tenant_module_installations
        WHERE tenant_id=$1 AND module_key=$2 FOR UPDATE`,
            [p.tenantId, m.moduleKey],
          )
        ).rows[0];
        const version = current ? String(current.module_version) : null;
        const revision = current ? Number(current.revision) : 0;
        if (p.expectedRevision !== undefined && p.expectedRevision !== revision)
          throw new Error('version_conflict');
        const published = (
          await c.query(
            'SELECT manifest,artifact_sha256 FROM core.module_versions WHERE module_key=$1 AND version=$2',
            [m.moduleKey, m.version],
          )
        ).rows[0];
        if (
          published &&
          (published.artifact_sha256 !== b.artifactSha256 ||
            canonicalJson(published.manifest) !== canonicalJson(m))
        )
          throw new ModuleContractError('immutable module artifact');
        if (version && version !== m.version && !m.upgradeFrom.includes(version))
          throw new ModuleContractError('unsupported upgrade base');
        if (version === m.version && current?.artifact_sha256 !== b.artifactSha256)
          throw new ModuleContractError('installed artifact hash');
        if (
          current &&
          !(
            await c.query(
              "SELECT 1 FROM core.modules WHERE module_key=$1 AND publication_authority='approved_first_party'",
              [m.moduleKey],
            )
          ).rowCount
        )
          throw new ModuleContractError('module authority collision');
        if (
          version &&
          version !== m.version &&
          (
            await c.query(
              `SELECT 1 FROM core.runs r
        JOIN core.agent_installation_modules i USING(tenant_id,installation_id)
        WHERE r.tenant_id=$1 AND i.module_key=$2 AND r.lifecycle NOT IN ('succeeded','failed','cancelled') LIMIT 1`,
              [p.tenantId, m.moduleKey],
            )
          ).rowCount
        )
          throw new ModuleContractError('module replacement requires drained runs');
        if (
          p.installationId &&
          !(
            await c.query(
              `SELECT 1 FROM core.agent_installations WHERE tenant_id=$1
        AND installation_id=$2 AND lifecycle='active'`,
              [p.tenantId, p.installationId],
            )
          ).rowCount
        )
          throw new ModuleContractError('installation tenant binding');
        const dependencies = (
          await c.query(
            `SELECT installation_id,approved_exports FROM core.agent_installation_modules
        WHERE tenant_id=$1 AND module_key=$2`,
            [p.tenantId, m.moduleKey],
          )
        ).rows;
        if (
          version &&
          version !== m.version &&
          dependencies.some((binding) => binding.installation_id !== p.installationId)
        )
          throw new ModuleContractError(
            'module replacement requires explicitly rebound installations',
          );
        const currentBinding = dependencies.find(
          (binding) => binding.installation_id === p.installationId,
        );
        const ordered = (values: Record<string, unknown>[]) =>
          values.toSorted((a, b) => String(a['key']).localeCompare(String(b['key'])));
        const bindingChanged =
          Boolean(p.installationId) &&
          canonicalJson(ordered(currentBinding?.approved_exports ?? [])) !==
            canonicalJson(ordered(refs));
        if (
          p.installationId &&
          (bindingChanged || !currentBinding) &&
          (
            await c.query(
              "SELECT 1 FROM core.runs WHERE tenant_id=$1 AND installation_id=$2 AND lifecycle NOT IN ('succeeded','failed','cancelled') LIMIT 1",
              [p.tenantId, p.installationId],
            )
          ).rowCount
        )
          throw new ModuleContractError('module binding replacement requires drained runs');
        for (const binding of dependencies)
          for (const ref of binding.approved_exports ?? []) {
            if (
              !m.exports.some(
                (e) =>
                  e.key === ref.key &&
                  e.kind === ref.kind &&
                  e.version === ref.exportVersion &&
                  e.contractId === ref.contractId &&
                  e.callerKinds.includes('fenced_worker'),
              )
            )
              throw new ModuleContractError('dependent export unavailable');
          }
        const neighbors = (
          await c.query(
            `SELECT v.manifest FROM core.tenant_module_installations i
        JOIN core.module_versions v ON v.module_key=i.module_key AND v.version=i.module_version
        WHERE i.tenant_id=$1 AND i.module_key<>$2`,
            [p.tenantId, m.moduleKey],
          )
        ).rows;
        for (const other of neighbors) {
          if (
            m.exports.some((e) =>
              other.manifest.exports?.some(
                (x: { functionName: string }) => x.functionName === e.functionName,
              ),
            ) ||
            m.resources.some((r) =>
              other.manifest.resources?.some((x: { key: string }) => x.key === r.key),
            )
          )
            throw new ModuleContractError('module interface collision');
        }
        const ledger = (
          await c.query(
            'SELECT migration_id AS id,sha256 FROM core.approved_module_migrations WHERE tenant_id=$1 AND module_key=$2 ORDER BY migration_id',
            [p.tenantId, m.moduleKey],
          )
        ).rows as { id: string; sha256: string }[];
        if (
          ledger.some(
            (f, i) => m.migrations[i]?.id !== f.id || m.migrations[i]?.sha256 !== f.sha256,
          )
        )
          throw new ModuleContractError('module migration prefix diverged');
        const pending = m.migrations.slice(ledger.length);
        const plan: ModulePlan = {
          tenantId: p.tenantId,
          moduleKey: m.moduleKey,
          moduleVersion: m.version,
          artifactSha256: b.artifactSha256,
          baseVersion: version,
          baseRevision: revision,
          pendingMigrations: pending.map((f) => ({ id: f.id, sha256: f.sha256 })),
          status: version === m.version ? 'installed' : 'ready',
        };
        if (!apply) {
          await c.query('ROLLBACK');
          return plan;
        }
        const schema = `tenant_t_${p.tenantId.replaceAll('-', '')}`;
        await c.query(
          "INSERT INTO core.modules(module_key,publication_authority) VALUES($1,'approved_first_party') ON CONFLICT DO NOTHING",
          [m.moduleKey],
        );
        if (
          !(
            await c.query(
              "SELECT 1 FROM core.modules WHERE module_key=$1 AND publication_authority='approved_first_party'",
              [m.moduleKey],
            )
          ).rowCount
        )
          throw new ModuleContractError('module authority collision');
        await c.query(
          `INSERT INTO core.module_versions(module_key,version,artifact_sha256,manifest,contract_bundle,approved_by)
        VALUES($1,$2,$3,$4,$5,core.current_principal_id()::text) ON CONFLICT DO NOTHING`,
          [
            m.moduleKey,
            m.version,
            b.artifactSha256,
            m,
            generateModuleContractBundle(m, b.artifactSha256),
          ],
        );
        await c.query(`CREATE SCHEMA IF NOT EXISTS "${schema}" AUTHORIZATION agentdb_owner`);
        const retained = await retainedFunctionDefinitions(c, schema);
        for (const f of pending) {
          const text = Buffer.from(b.files.get(f.path)!)
            .toString('utf8')
            .replaceAll('{{tenantSchema}}', `"${schema}"`);
          await c.query(text);
          await c.query('INSERT INTO core.approved_module_migrations VALUES($1,$2,$3,$4)', [
            p.tenantId,
            m.moduleKey,
            f.id,
            f.sha256,
          ]);
        }
        await verifyRetainedFunctions(c, schema, retained);
        await verifyModuleCatalog(c, schema, m);
        // API users may enter only the dispatcher; they cannot forge an export ctx.
        for (const e of m.exports)
          await c.query(
            `REVOKE ALL ON FUNCTION "${schema}"."${e.functionName}"(jsonb,jsonb) FROM agentdb_api,agentdb_coordinator,PUBLIC`,
          );
        const next = version === m.version ? revision : revision + 1;
        await c.query(
          `INSERT INTO core.tenant_module_installations(tenant_id,module_key,module_version,schema_name,artifact_sha256,revision)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(tenant_id,module_key) DO UPDATE SET
        module_version=excluded.module_version,artifact_sha256=excluded.artifact_sha256,revision=excluded.revision,status='active'`,
          [p.tenantId, m.moduleKey, m.version, schema, b.artifactSha256, next],
        );
        if (p.installationId) {
          await c.query(
            `INSERT INTO core.agent_installation_modules(tenant_id,installation_id,module_key,approved_exports)
          VALUES($1,$2,$3,$4) ON CONFLICT(tenant_id,installation_id,module_key) DO UPDATE SET approved_exports=excluded.approved_exports`,
            [p.tenantId, p.installationId, m.moduleKey, JSON.stringify(refs)],
          );
          for (const e of m.exports.filter(
            (e) =>
              (bindingChanged || version !== m.version) && refs.some((r) => r['key'] === e.key),
          ))
            await c.query(
              `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
            SELECT tenant_id,principal_id,$3,jsonb_build_object('moduleKey',$4::text) FROM core.agent_installations i WHERE tenant_id=$1 AND installation_id=$2
              AND NOT EXISTS(SELECT FROM core.capability_grants g WHERE g.tenant_id=i.tenant_id AND g.principal_id=i.principal_id AND g.capability=$3 AND g.scope=jsonb_build_object('moduleKey',$4::text) AND g.revoked_at IS NULL)`,
              [p.tenantId, p.installationId, e.capability, m.moduleKey],
            );
        }
        const attemptId = randomUUID();
        await c.query(
          `INSERT INTO core.approved_module_receipts
          (tenant_id,attempt_id,module_key,module_version,artifact_sha256,revision,installation_id,exports,reused)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
          [
            p.tenantId,
            attemptId,
            m.moduleKey,
            m.version,
            b.artifactSha256,
            next,
            p.installationId ?? null,
            JSON.stringify(refs),
            version === m.version,
          ],
        );
        await c.query('COMMIT');
        return {
          tenantId: p.tenantId,
          moduleKey: m.moduleKey,
          moduleVersion: m.version,
          artifactSha256: b.artifactSha256,
          ...(p.installationId && { installationId: p.installationId }),
          attemptId,
          status: 'installed',
          revision: next,
          ledger: m.migrations.map((f) => ({ id: f.id, sha256: f.sha256 })),
          reused: version === m.version,
        };
      } catch (error) {
        await c.query('ROLLBACK');
        if (
          error &&
          typeof error === 'object' &&
          'code' in error &&
          ['55P03', '57014'].includes(String(error.code))
        )
          throw new DeploymentBusyError();
        throw error;
      }
    },
    options,
  );
}

async function inspectApprovedV2(
  c: pg.Client,
  tenantId: string,
  moduleKey: unknown,
  attemptId: unknown,
  principalId: string | undefined,
): Promise<Record<string, unknown>> {
  await c.query('BEGIN');
  try {
    await beginDeploymentRequest(c, principalId);
    await c.query(
      "SELECT set_config('agentdb.scope','platform',true),set_config('agentdb.tenant_id',$1,true)",
      [tenantId],
    );
    const modules = (
      await c.query(
        `SELECT t.module_key AS "moduleKey",t.module_version AS "moduleVersion",
      t.artifact_sha256 AS "artifactSha256",t.revision,
      CASE t.status WHEN 'active' THEN 'installed' ELSE t.status END AS status,
      NULL::uuid AS "admissionHold",v.contract_bundle AS contracts
      FROM core.tenant_module_installations t JOIN core.module_versions v
        ON v.module_key=t.module_key AND v.version=t.module_version AND v.artifact_sha256=t.artifact_sha256
      JOIN core.modules m ON m.module_key=t.module_key
      WHERE t.tenant_id=$1 AND ($2::text IS NULL OR t.module_key=$2)
        AND m.publication_authority='approved_first_party' AND v.manifest#>>'{platform,contract,major}'='2'`,
        [tenantId, moduleKey ?? null],
      )
    ).rows;
    const attempts = (
      await c.query(
        `SELECT attempt_id AS "attemptId",module_key AS "moduleKey",module_version AS "targetVersion",
      artifact_sha256 AS "artifactSha256",'installed'::text AS status,NULL::text AS "errorCode",reused
      FROM core.approved_module_receipts WHERE tenant_id=$1 AND ($2::text IS NULL OR module_key=$2)
        AND ($3::uuid IS NULL OR attempt_id=$3) ORDER BY created_at DESC LIMIT 100`,
        [tenantId, moduleKey ?? null, attemptId ?? null],
      )
    ).rows;
    await c.query('COMMIT');
    return { tenantId, modules, attempts };
  } catch (error) {
    await c.query('ROLLBACK');
    throw error;
  }
}
