import { createHash } from 'node:crypto';
import type { ClientConfig } from 'pg';
import { CommandError, type SqlClient } from '../sql.js';
import { ingestSignal } from './signals.js';

/**
 * Module/schema control plane (slice 2A).
 *
 * `POST /v1/admin/tenants/{tenantId}/modules/apply` applies tenant module SQL through the
 * migrator session held server-side, so coding agents never receive raw Postgres credentials.
 * The module SQL itself runs as the restricted `agentdb_migration_executor` role, never as
 * `agentdb_owner`; the control plane writes `core.*` only after the module SQL has returned. `GET /v1/admin/tenants/{tenantId}/modules` lists installations under tenant GUCs.
 */
export type ApplyMode = 'production' | 'dev';

export interface ApplyTenantModuleInput {
  readonly tenantId: string;
  readonly actorPrincipalId: string;
  readonly moduleKey: string;
  readonly version: string;
  readonly sql: string;
  readonly maxSchema?: 'closed' | 'open';
  readonly installationIds?: readonly string[];
  readonly requestId?: string | null;
}

export interface ModuleViolation {
  readonly code: string;
  readonly object: string;
  readonly hint: string;
}

export interface ApplyTenantModuleResult {
  readonly status: 'applied' | 'unchanged';
  readonly moduleKey: string;
  readonly version: string;
  readonly schemaName: string;
  readonly revision: number;
  readonly artifactSha256: string;
  readonly grantedCapability: string;
  readonly grantedPrincipalIds: readonly string[];
}

export interface TenantModuleView {
  readonly moduleKey: string;
  readonly version: string;
  readonly schemaName: string;
  readonly artifactSha256: string;
  readonly status: string;
  readonly maxSchema: string;
  readonly revision: number;
}

/** Owner-role migrator session runner; compatible with `withMigratorClient` from `@agentdb/db-core`. */
export type WithMigratorClient = <T>(
  config: ClientConfig,
  fn: (client: SqlClient) => Promise<T>,
) => Promise<T>;

/** Adapts db-core's `withMigratorClient` (which hands out a `pg.Client`) to `WithMigratorClient`. */
export function adaptMigratorClient<C extends SqlClient>(
  runner: <T>(config: ClientConfig, fn: (client: C) => Promise<T>) => Promise<T>,
): WithMigratorClient {
  return (config, fn) => runner(config, (client) => fn(client));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const MODULE_KEY = /^[a-z][a-z0-9._-]{1,95}$/;
const FORBIDDEN_SQL =
  /\b(set\s+(session\s+)?role|reset\s+role|set\s+session\s+authorization|drop\s+schema|create\s+schema|alter\s+schema|create\s+role|alter\s+role|drop\s+role|set\s+search_path|copy\s+[^;]*\bprogram\b|(?:create|alter|drop)\s+extension)\b/i;
const REPLACE_FUNCTION = /\bcreate\s+or\s+replace\s+function\b/i;

/**
 * Tenant module SQL never runs as `agentdb_owner` (which owns `core`). It runs as
 * `agentdb_migration_executor`, a NOLOGIN role with no privilege on `core` at rest, through
 * a SECURITY DEFINER entry point owned by that role. PostgreSQL refuses `SET ROLE`,
 * `RESET ROLE` and `SET SESSION AUTHORIZATION` inside a security-definer function, so DO
 * blocks and dynamic EXECUTE cannot climb back to the migrator session's owner role.
 * `FORBIDDEN_SQL` stays as an early, readable rejection; the role is the actual boundary.
 */
export const MODULE_EXECUTOR_ROLE = 'agentdb_migration_executor';
const EXECUTOR_ENTRY_POINT = '__agentdb_apply_module_sql';
const EXECUTOR = quoteIdent(MODULE_EXECUTOR_ROLE);

/**
 * Hands the tenant schema to the executor for this transaction only. Concurrent GRANTs on
 * one catalog row fail, so every module apply serializes on one advisory lock.
 */
async function grantModuleExecutor(client: SqlClient, schemaName: string): Promise<void> {
  const schema = quoteIdent(schemaName);
  await client.query(
    "SELECT pg_advisory_xact_lock(hashtextextended('module-control:executor', 0))",
  );
  await client.query(`GRANT USAGE ON SCHEMA core TO ${EXECUTOR}`);
  await client.query(`GRANT EXECUTE ON FUNCTION core.tenant_visible(uuid) TO ${EXECUTOR}`);
  await client.query(`GRANT USAGE, CREATE ON SCHEMA ${schema} TO ${EXECUTOR}`);
  // Objects in this schema owned by agentdb_owner (approved optional packages installed by
  // the deployment installer) stay owner-owned: the executor cannot alter, replace or drop them.
  await client.query(`DROP FUNCTION IF EXISTS ${schema}.${quoteIdent(EXECUTOR_ENTRY_POINT)}(text)`);
  await client.query(
    `CREATE FUNCTION ${schema}.${quoteIdent(EXECUTOR_ENTRY_POINT)}(module_sql text)
       RETURNS void LANGUAGE plpgsql SECURITY DEFINER
       SET search_path = ${schema}, pg_catalog
     AS $entry$ BEGIN EXECUTE module_sql; END $entry$`,
  );
  await client.query(
    `REVOKE ALL ON FUNCTION ${schema}.${quoteIdent(EXECUTOR_ENTRY_POINT)}(text) FROM PUBLIC`,
  );
  await client.query(
    `ALTER FUNCTION ${schema}.${quoteIdent(EXECUTOR_ENTRY_POINT)}(text) OWNER TO ${EXECUTOR}`,
  );
}

/** Drops the entry point and returns the executor to no privilege outside its own objects. */
async function revokeModuleExecutor(client: SqlClient, schemaName: string): Promise<void> {
  const schema = quoteIdent(schemaName);
  await client.query(`DROP FUNCTION IF EXISTS ${schema}.${quoteIdent(EXECUTOR_ENTRY_POINT)}(text)`);
  await client.query(`REVOKE ALL ON SCHEMA ${schema} FROM ${EXECUTOR}`);
  await client.query(`REVOKE ALL ON FUNCTION core.tenant_visible(uuid) FROM ${EXECUTOR}`);
  await client.query(`REVOKE ALL ON SCHEMA core FROM ${EXECUTOR}`);
}

export function tenantSchemaName(tenantId: string): string {
  return `tenant_t_${tenantId.replaceAll('-', '')}`;
}

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}

function validateInput(input: ApplyTenantModuleInput): void {
  if (!UUID.test(input.tenantId) || !UUID.test(input.actorPrincipalId))
    throw new CommandError('validation_failed', 'tenantId and actor must be uuids');
  if (!MODULE_KEY.test(input.moduleKey))
    throw new CommandError('validation_failed', 'invalid moduleKey');
  if (
    input.version.length < 1 ||
    input.version.length > 64 ||
    input.version !== input.version.trim()
  )
    throw new CommandError('validation_failed', 'invalid version');
  if (input.sql.trim().length === 0 || input.sql.length > 1_048_576)
    throw new CommandError('validation_failed', 'sql must be 1..1048576 characters');
  if (input.maxSchema !== undefined && input.maxSchema !== 'closed' && input.maxSchema !== 'open')
    throw new CommandError('validation_failed', 'maxSchema must be closed|open');
  for (const id of input.installationIds ?? [])
    if (!UUID.test(id)) throw new CommandError('validation_failed', 'invalid installationId');
}

async function setPlatformContext(
  client: SqlClient,
  tenantId: string,
  actor: string,
): Promise<void> {
  await client.query(
    `SELECT set_config('agentdb.scope', 'platform', true),
            set_config('agentdb.tenant_id', $1, true),
            set_config('agentdb.principal_id', $2, true),
            set_config('agentdb.group_ids', '', true)`,
    [tenantId, actor],
  );
}

class ModuleContractViolation extends Error {
  constructor(readonly violations: readonly ModuleViolation[]) {
    super('module_contract_violation');
  }
}

/**
 * The only row-level security predicate a module table may carry, as pg_get_expr renders it
 * under the `pg_catalog, pg_temp` search path that applyTenantModule sets before the check
 * (core is not on that path, so the function name is always schema-qualified).
 */
export const CANONICAL_TENANT_RLS_EXPRESSION = 'core.tenant_visible(tenant_id)';

/** One pg_policy row of a module table, as read by verifyTenantSchemaContract. */
export interface ModuleTablePolicy {
  readonly name: string;
  readonly permissive: boolean;
  /** pg_policy.polcmd: '*' for ALL, 'r', 'a', 'w' or 'd'. */
  readonly command: string;
  readonly using: string | null;
  readonly withCheck: string | null;
}

export interface ModuleTableFacts {
  readonly relname: string;
  readonly relrowsecurity: boolean;
  readonly relforcerowsecurity: boolean;
  readonly firstPk: string | null;
  readonly policies: readonly ModuleTablePolicy[];
}

/**
 * The tenant-table contract for one module table: tenant_id first in the primary key, RLS
 * enabled and forced, and exactly one policy, permissive, FOR ALL, whose USING and WITH CHECK
 * are both exactly core.tenant_visible(tenant_id). A substring match is not enough:
 * `USING (true OR core.tenant_visible(tenant_id))` or a second permissive policy would
 * widen visibility to every tenant, so both are violations.
 */
export function tenantTableContractViolations(
  schemaName: string,
  table: ModuleTableFacts,
): ModuleViolation[] {
  const violations: ModuleViolation[] = [];
  const object = `${schemaName}.${table.relname}`;
  const name = table.relname;
  if (table.firstPk !== 'tenant_id') {
    violations.push({
      code: 'PRIMARY_KEY_NOT_TENANT_FIRST',
      object,
      hint: `Declare PRIMARY KEY (tenant_id, ...) on ${name}; tenant_id must be the first primary-key column (found ${table.firstPk ?? 'none'}).`,
    });
  }
  if (!table.relrowsecurity || !table.relforcerowsecurity) {
    violations.push({
      code: 'RLS_NOT_FORCED',
      object,
      hint: `Add ALTER TABLE ${name} ENABLE ROW LEVEL SECURITY; ALTER TABLE ${name} FORCE ROW LEVEL SECURITY;`,
    });
  }
  const [policy, ...extra] = table.policies;
  const canonical =
    policy !== undefined &&
    extra.length === 0 &&
    policy.permissive &&
    policy.command === '*' &&
    policy.using === CANONICAL_TENANT_RLS_EXPRESSION &&
    policy.withCheck === CANONICAL_TENANT_RLS_EXPRESSION;
  if (!canonical) {
    violations.push({
      code: 'MISSING_GUC_RLS_POLICY',
      object,
      hint: `Keep exactly one policy on ${name}: CREATE POLICY ${name}_isolation ON ${name} USING (core.tenant_visible(tenant_id)) WITH CHECK (core.tenant_visible(tenant_id)); (permissive, FOR ALL, no other predicate and no other policy; found ${table.policies.length}).`,
    });
  }
  return violations;
}

export interface ModuleRoutineFacts {
  readonly proname: string;
  readonly prosecdef: boolean;
  readonly owner: string;
}

export interface ModuleTriggerFacts {
  readonly tgname: string;
  readonly relname: string;
  readonly fnName: string;
  readonly fnSecdef: boolean;
  readonly fnOwner: string;
}

/**
 * Tenant-provisioner SQL executes as `agentdb_migration_executor`, which is granted temporary
 * privileges only during apply. Reject any persisted SECURITY DEFINER function owned by that
 * executor role (and any trigger invoking such a function) so module SQL cannot leave behind
 * a privilege-elevating entry point in the tenant schema.
 */
export function tenantRoutineContractViolations(
  schemaName: string,
  routines: readonly ModuleRoutineFacts[],
  triggers: readonly ModuleTriggerFacts[],
): ModuleViolation[] {
  const violations: ModuleViolation[] = [];
  for (const routine of routines) {
    if (routine.owner === MODULE_EXECUTOR_ROLE && routine.prosecdef) {
      violations.push({
        code: 'EXECUTOR_SECURITY_DEFINER_FUNCTION',
        object: `${schemaName}.${routine.proname}`,
        hint: `Tenant module function ${routine.proname} must be SECURITY INVOKER; SECURITY DEFINER routines owned by ${MODULE_EXECUTOR_ROLE} are not permitted.`,
      });
    }
  }
  for (const trigger of triggers) {
    if (trigger.fnOwner === MODULE_EXECUTOR_ROLE && trigger.fnSecdef) {
      violations.push({
        code: 'EXECUTOR_SECURITY_DEFINER_TRIGGER',
        object: `${schemaName}.${trigger.relname}.${trigger.tgname}`,
        hint: `Trigger ${trigger.tgname} on ${trigger.relname} may not invoke a SECURITY DEFINER function owned by ${MODULE_EXECUTOR_ROLE} (${trigger.fnName}).`,
      });
    }
  }
  return violations;
}

/**
 * Verifies every ordinary or partitioned table in the tenant schema against
 * tenantTableContractViolations, and checks pg_proc/pg_trigger against
 * tenantRoutineContractViolations. The caller sets `search_path = pg_catalog, pg_temp`
 * first, so pg_get_expr renders the canonical predicate schema-qualified.
 */
export async function verifyTenantSchemaContract(
  client: SqlClient,
  schemaName: string,
): Promise<ModuleViolation[]> {
  const tables = await client.query<{
    relname: string;
    relrowsecurity: boolean;
    relforcerowsecurity: boolean;
    first_pk: string | null;
    policies: ModuleTablePolicy[] | null;
  }>(
    `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity,
            (SELECT a.attname::text
               FROM pg_constraint k
               JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = k.conkey[1]
              WHERE k.conrelid = c.oid AND k.contype = 'p') AS first_pk,
            (SELECT json_agg(json_build_object(
                      'name', p.polname::text,
                      'permissive', p.polpermissive,
                      'command', p.polcmd::text,
                      'using', pg_get_expr(p.polqual, p.polrelid),
                      'withCheck', pg_get_expr(p.polwithcheck, p.polrelid))
                    ORDER BY p.polname)
               FROM pg_policy p
              WHERE p.polrelid = c.oid) AS policies
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = $1 AND c.relkind IN ('r', 'p')
      ORDER BY c.relname`,
    [schemaName],
  );
  const routines = await client.query<{
    proname: string;
    prosecdef: boolean;
    owner: string;
  }>(
    `SELECT p.proname::text AS proname, p.prosecdef, pg_get_userbyid(p.proowner)::text AS owner
       FROM pg_proc p
       JOIN pg_namespace n ON n.oid = p.pronamespace
      WHERE n.nspname = $1 AND p.prosecdef AND pg_get_userbyid(p.proowner) = $2
      ORDER BY p.proname`,
    [schemaName, MODULE_EXECUTOR_ROLE],
  );
  const triggers = await client.query<{
    tgname: string;
    relname: string;
    fnName: string;
    fnSecdef: boolean;
    fnOwner: string;
  }>(
    `SELECT t.tgname::text AS tgname, c.relname::text AS relname,
            p.proname::text AS "fnName", p.prosecdef AS "fnSecdef",
            pg_get_userbyid(p.proowner)::text AS "fnOwner"
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace cn ON cn.oid = c.relnamespace
       JOIN pg_proc p ON p.oid = t.tgfoid
      WHERE cn.nspname = $1 AND NOT t.tgisinternal
        AND p.prosecdef AND pg_get_userbyid(p.proowner) = $2
      ORDER BY c.relname, t.tgname`,
    [schemaName, MODULE_EXECUTOR_ROLE],
  );
  return [
    ...tables.rows.flatMap((t) =>
      tenantTableContractViolations(schemaName, {
        relname: t.relname,
        relrowsecurity: t.relrowsecurity,
        relforcerowsecurity: t.relforcerowsecurity,
        firstPk: t.first_pk,
        policies: t.policies ?? [],
      }),
    ),
    ...tenantRoutineContractViolations(schemaName, routines.rows, triggers.rows),
  ];
}

async function authorize(
  client: SqlClient,
  input: ApplyTenantModuleInput,
  mode: ApplyMode,
  existing: { max_schema: string } | undefined,
  replacesFunctions: boolean,
): Promise<void> {
  const grants = await client.query<{
    module_key_pattern: string;
    allow_replace_function: boolean;
    allow_open_schema: boolean;
  }>(
    `SELECT module_key_pattern, allow_replace_function, allow_open_schema
       FROM core.tenant_provisioner_grants
      WHERE tenant_id = $1::uuid AND principal_id = $2::uuid AND revoked_at IS NULL
        AND (module_key_pattern = '*' OR module_key_pattern = $3)`,
    [input.tenantId, input.actorPrincipalId, input.moduleKey],
  );
  const admin = await client.query(
    "SELECT 1 FROM core.principals WHERE principal_id=$1::uuid AND kind='platform_admin' AND status='active'",
    [input.actorPrincipalId],
  );
  if (admin.rows.length > 0) return;
  const isProvisioner = grants.rows.length > 0;
  if (!isProvisioner && mode !== 'dev')
    throw new CommandError('forbidden', 'principal is not an authorized tenant provisioner');
  const mayReplace = mode === 'dev' || grants.rows.some((g) => g.allow_replace_function);
  const mayOpen = mode === 'dev' || grants.rows.some((g) => g.allow_open_schema);
  if (replacesFunctions && !mayReplace)
    throw new CommandError(
      'forbidden',
      'CREATE OR REPLACE FUNCTION requires dev mode or a provisioner grant with allow_replace_function',
    );
  if ((input.maxSchema ?? existing?.max_schema ?? 'closed') === 'open' && !mayOpen)
    throw new CommandError(
      'forbidden',
      'open maxSchema requires dev mode or a provisioner grant with allow_open_schema',
    );
}

async function emitViolationSignal(
  withMigrator: WithMigratorClient,
  config: ClientConfig,
  input: ApplyTenantModuleInput,
  violations: readonly ModuleViolation[],
  sqlSha: string,
): Promise<void> {
  await withMigrator(config, async (client) => {
    await client.query('BEGIN');
    try {
      await setPlatformContext(client, input.tenantId, input.actorPrincipalId);
      await ingestSignal(client, {
        tenantId: input.tenantId,
        actorPrincipalId: input.actorPrincipalId,
        sourceIdentity: `module-control:${input.moduleKey}@${input.version}:${sqlSha.slice(0, 16)}`,
        signalTypeKey: 'module.contract_violation',
        severity: 'high',
        recoverability: 'agent_replan',
        consumerPlanes: ['coding_agent', 'controller'],
        normalizedCode: 'MODULE_CONTRACT_VIOLATION',
        requestId: input.requestId ?? null,
        relatedObjects: [],
        scopeRefs: {},
        details: { moduleKey: input.moduleKey, version: input.version, violations },
        sourceEvidence: { artifactSha256: sqlSha },
        provenance: { producer: 'module-control-plane' },
      });
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw error;
    }
  });
}

export async function applyTenantModule(
  withMigrator: WithMigratorClient,
  config: ClientConfig,
  input: ApplyTenantModuleInput,
  options: { readonly mode?: ApplyMode } = {},
): Promise<ApplyTenantModuleResult> {
  validateInput(input);
  const mode = options.mode ?? 'production';
  const sqlSha = createHash('sha256').update(input.sql, 'utf8').digest('hex');
  if (FORBIDDEN_SQL.test(input.sql))
    throw new CommandError(
      'validation_failed',
      'module SQL may not change roles, schemas, search_path or extensions',
    );
  const schemaName = tenantSchemaName(input.tenantId);
  const replacesFunctions = REPLACE_FUNCTION.test(input.sql);
  let violations: readonly ModuleViolation[] = [];

  const result = await withMigrator(config, async (client) => {
    await client.query('BEGIN');
    try {
      await setPlatformContext(client, input.tenantId, input.actorPrincipalId);
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
        `module-control:${input.tenantId}:${input.moduleKey}`,
      ]);
      // Serialize the publication boundary with approved-package installation.
      // A provisioner may not replace an operator-approved module or its pointer.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,168))', [
        `approved-module:${input.moduleKey}`,
      ]);
      const publication = await client.query<{ publication_authority: string }>(
        'SELECT publication_authority FROM core.modules WHERE module_key=$1',
        [input.moduleKey],
      );
      if (publication.rows[0]?.publication_authority === 'approved_first_party')
        throw new CommandError(
          'forbidden',
          'approved modules require operator artifact installation',
        );
      const tenant = await client.query('SELECT 1 FROM core.tenants WHERE tenant_id = $1::uuid', [
        input.tenantId,
      ]);
      if (tenant.rows.length === 0) throw new CommandError('not_found', 'tenant not found');
      const existing = (
        await client.query<{
          module_version: string;
          artifact_sha256: string;
          revision: string;
          max_schema: string;
        }>(
          `SELECT module_version, artifact_sha256, revision, max_schema
             FROM core.tenant_module_installations
            WHERE tenant_id = $1::uuid AND module_key = $2 FOR UPDATE`,
          [input.tenantId, input.moduleKey],
        )
      ).rows[0];
      await authorize(client, input, mode, existing, replacesFunctions);
      const capability = `${input.moduleKey}.*`;
      const unchanged =
        existing !== undefined &&
        existing.module_version === input.version &&
        existing.artifact_sha256 === sqlSha;

      if (!unchanged) {
        if (existing !== undefined && existing.module_version === input.version)
          throw new CommandError(
            'version_conflict',
            'version already applied with different SQL; publish a new version',
          );
        await client.query(`CREATE SCHEMA IF NOT EXISTS ${quoteIdent(schemaName)}`);
        await grantModuleExecutor(client, schemaName);
        try {
          await client.query(
            `SELECT ${quoteIdent(schemaName)}.${quoteIdent(EXECUTOR_ENTRY_POINT)}($1::text)`,
            [input.sql],
          );
        } catch (error) {
          const e = error as { code?: string; message?: string };
          throw new ModuleContractViolation([
            {
              code: 'MODULE_SQL_REJECTED',
              object: `${schemaName}`,
              hint: `PostgreSQL rejected the module SQL (${e.code ?? 'error'}): ${e.message ?? ''}. Fix the statement and re-apply; use IF NOT EXISTS for Day-2 re-applies.`,
            },
          ]);
        }
        // pg_temp last so no module object can shadow catalog relations in later checks.
        await client.query('SET LOCAL search_path = pg_catalog, pg_temp');
        await revokeModuleExecutor(client, schemaName);
        const found = await verifyTenantSchemaContract(client, schemaName);
        if (found.length > 0) throw new ModuleContractViolation(found);

        await client.query(
          `INSERT INTO core.modules (module_key, publication_authority)
           VALUES ($1, 'tenant_provisioner') ON CONFLICT (module_key) DO NOTHING`,
          [input.moduleKey],
        );
        await client.query(
          `INSERT INTO core.module_versions (module_key, version, artifact_sha256, approved_by)
           VALUES ($1, $2, $3, $4) ON CONFLICT (module_key, version) DO NOTHING`,
          [input.moduleKey, input.version, sqlSha, input.actorPrincipalId],
        );
        await client.query(
          `INSERT INTO core.tenant_module_installations
             (tenant_id, module_key, module_version, schema_name, artifact_sha256, max_schema, applied_by)
           VALUES ($1::uuid, $2, $3, $4, $5, $6, $7::uuid)
           ON CONFLICT (tenant_id, module_key) DO UPDATE
             SET module_version = EXCLUDED.module_version,
                 artifact_sha256 = EXCLUDED.artifact_sha256,
                 max_schema = EXCLUDED.max_schema,
                 applied_by = EXCLUDED.applied_by,
                 revision = core.tenant_module_installations.revision + 1,
                 updated_at = clock_timestamp()`,
          [
            input.tenantId,
            input.moduleKey,
            input.version,
            schemaName,
            sqlSha,
            input.maxSchema ?? existing?.max_schema ?? 'closed',
            input.actorPrincipalId,
          ],
        );
      }

      // Auto-grant <moduleKey>.* to authorized provisioners, the applying actor and bound installations.
      const principals = new Set<string>([input.actorPrincipalId]);
      const provisioners = await client.query<{ principal_id: string }>(
        `SELECT DISTINCT principal_id FROM core.tenant_provisioner_grants
          WHERE tenant_id = $1::uuid AND revoked_at IS NULL
            AND (module_key_pattern = '*' OR module_key_pattern = $2)`,
        [input.tenantId, input.moduleKey],
      );
      for (const row of provisioners.rows) principals.add(row.principal_id);
      for (const installationId of input.installationIds ?? []) {
        const inst = await client.query<{ principal_id: string }>(
          `SELECT principal_id FROM core.agent_installations
            WHERE tenant_id = $1::uuid AND installation_id = $2::uuid`,
          [input.tenantId, installationId],
        );
        const row = inst.rows[0];
        if (!row) throw new CommandError('not_found', 'installation not found');
        principals.add(row.principal_id);
        await client.query(
          `INSERT INTO core.agent_installation_modules (tenant_id, installation_id, module_key)
           VALUES ($1::uuid, $2::uuid, $3) ON CONFLICT DO NOTHING`,
          [input.tenantId, installationId, input.moduleKey],
        );
      }
      for (const principalId of principals) {
        await client.query(
          `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
           SELECT $1::uuid, $2::uuid, $3, jsonb_build_object('moduleKey', $4::text)
            WHERE NOT EXISTS (
              SELECT 1 FROM core.capability_grants
               WHERE tenant_id = $1::uuid AND principal_id = $2::uuid
                 AND capability = $3 AND revoked_at IS NULL)`,
          [input.tenantId, principalId, capability, input.moduleKey],
        );
      }
      const final = (
        await client.query<{ revision: string }>(
          `SELECT revision FROM core.tenant_module_installations
            WHERE tenant_id = $1::uuid AND module_key = $2`,
          [input.tenantId, input.moduleKey],
        )
      ).rows[0];
      await client.query('COMMIT');
      return {
        status: unchanged ? ('unchanged' as const) : ('applied' as const),
        moduleKey: input.moduleKey,
        version: input.version,
        schemaName,
        revision: Number(final?.revision ?? 1),
        artifactSha256: sqlSha,
        grantedCapability: capability,
        grantedPrincipalIds: [...principals].sort(),
      };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (error instanceof ModuleContractViolation) {
        violations = error.violations;
        return undefined;
      }
      throw error;
    }
  });

  if (result === undefined) {
    await emitViolationSignal(withMigrator, config, input, violations, sqlSha);
    throw new CommandError(
      'module_contract_violation',
      violations.map((v) => `${v.code} ${v.object}: ${v.hint}`).join(' | '),
    );
  }
  return result;
}

/** `GET /v1/admin/tenants/{tenantId}/modules`; runs inside the caller's read-only GUC transaction. */
export async function listTenantModules(
  client: SqlClient,
  input: { readonly tenantId: string },
): Promise<{ modules: TenantModuleView[] }> {
  if (!UUID.test(input.tenantId)) throw new CommandError('validation_failed', 'invalid tenantId');
  const rows = await client.query<{
    module_key: string;
    module_version: string;
    schema_name: string;
    artifact_sha256: string;
    status: string;
    max_schema: string;
    revision: string;
  }>(
    `SELECT module_key, module_version, schema_name, artifact_sha256, status, max_schema, revision
       FROM core.tenant_module_installations
      WHERE tenant_id = $1::uuid ORDER BY module_key`,
    [input.tenantId],
  );
  return {
    modules: rows.rows.map((r) => ({
      moduleKey: r.module_key,
      version: r.module_version,
      schemaName: r.schema_name,
      artifactSha256: r.artifact_sha256,
      status: r.status,
      maxSchema: r.max_schema,
      revision: Number(r.revision),
    })),
  };
}
