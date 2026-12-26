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
  transactionInstallLock,
  beginDeploymentRequest,
  record,
  uuid,
  DeploymentBusyError,
  type ModuleLockOptions,
} from './session.js';
import { dependencyExports } from './registry.js';
import { readPublishedPlatformContract } from './platform-contract.js';
import {
  verifyModuleCatalog,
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
  requireApprovedV2(bundle);
  if (approved.maintenance) throw new ModuleContractError('unsupported approved v2 maintenance');
  return approvedV2(config, p, bundle, false, options);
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
  requireApprovedV2(bundle);
  if (approved.maintenance) throw new ModuleContractError('unsupported approved v2 maintenance');
  return approvedV2(config, p, bundle, true, options);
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
    (c) => inspectApprovedV2(c, tenantId, p['moduleKey'], p['attemptId'], options.principalId),
    options,
  );
}

// Approved format-2 / platform-2 installation shares the protected installer boundary.
// The timestamp baseline publishes only module platform contract 2 and keeps no legacy
// module registry, so format-1 artifacts and other contracts are refused before any read.
function requireApprovedV2(b: ModuleBundle): void {
  if (
    b.manifest.formatVersion !== 2 ||
    !('contract' in b.manifest.platform) ||
    b.manifest.platform.contract.major !== 2
  )
    throw new ModuleContractError('module platform contract 2 required');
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
        await transactionInstallLock(
          c,
          `approved-module:${m.moduleKey}`,
          deadlineAt,
          restoreStatementTimeoutMs,
        );
        const remainingMs = Math.ceil(deadlineAt - performance.now());
        if (remainingMs <= 0) throw new DeploymentBusyError();
        await c.query("SELECT set_config('lock_timeout',$1,true)", [`${remainingMs}ms`]);
        // Hold the tenant row through schema creation so suspension and purge cannot race it.
        if (
          !(
            await c.query(
              "SELECT 1 FROM core.tenants WHERE tenant_id=$1 AND lifecycle='active' FOR NO KEY UPDATE",
              [p.tenantId],
            )
          ).rowCount
        )
          throw new ModuleContractError('active tenant required');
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
