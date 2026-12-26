import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import { evaluateGovernanceHook } from '../../packages/database/src/commands/governance-hooks.ts';
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';

/**
 * CONTEXT 3.1: the runtime roles get SELECT only on the authority tables. Every write goes
 * through a SECURITY DEFINER command owned by agentdb_owner. Set AGENTDB_TEST_EXTERNAL_PG_PORT
 * to reuse an already running server instead of starting the Docker image.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_runtime_role_privileges_pg17_do_not_print';
const external = process.env['AGENTDB_TEST_EXTERNAL_PG_PORT'];
const testPort = external ?? process.env['AGENTDB_RUNTIME_PRIVILEGES_TEST_PORT'] ?? '55463';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const RUNTIME_ROLES = ['agentdb_api', 'agentdb_coordinator'] as const;

/** Authority tables: the runtime roles may read them and nothing else. */
const AUTHORITY_TABLES = [
  // identity and grants (000200)
  'tenants',
  'principals',
  'principal_identities',
  'memberships',
  'operator_bootstrap',
  'capability_grants',
  // definitions, installations, pools and workers (000300)
  'publishers',
  'agent_definitions',
  'agent_versions',
  'agent_installations',
  'deployment_pools',
  'pool_workers',
  'agent_deployments',
  // prices and budgets (000700)
  'model_price_versions',
  'usage_budget_counters',
  // signal type registry (000900)
  'signal_types',
  'signal_type_versions',
  // module control plane (010000)
  'tenant_module_installations',
  'agent_installation_modules',
  'tenant_provisioner_grants',
  // decision plane (020000)
  'governance_decisions',
  'governance_outcomes',
  'governance_audit_state',
] as const;

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function startEphemeralPostgres(containerName: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', containerName, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`, '-e', 'POSTGRES_USER=agentdb_local');
  args.push('-e', 'POSTGRES_PASSWORD=replace-me-local-only', '-e', 'POSTGRES_DB=agentdb');
  args.push('-e', 'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8');
  args.push('-e', 'LANG=C.UTF-8', '-e', 'LC_ALL=C.UTF-8');
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const probe = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
    const ok = await probe.connect().then(
      () => probe.end().then(() => true),
      () =>
        probe.end().then(
          () => false,
          () => false,
        ),
    );
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

async function migratedDatabase(containerName: string): Promise<void> {
  if (!external) await startEphemeralPostgres(containerName);
  const admin = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await admin.connect();
  try {
    for (const sql of [
      ...provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }),
      'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;',
    ])
      await admin.query(sql);
  } finally {
    await admin.end();
  }
  await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
}

type Ctx = Parameters<typeof withTenantGucTransaction>[1];

describe('PG17 runtime role privileges on authority tables (CONTEXT 3.1)', () => {
  it('grants SELECT only and keeps the SECURITY DEFINER commands working', async () => {
    const containerName = `agentdb-privileges-${randomUUID().slice(0, 8)}`;
    try {
      await migratedDatabase(containerName);
      const api = new pg.Pool({ ...roleConfig('agentdb_api'), max: 2 });
      const seed = new pg.Pool({ ...roleConfig('agentdb_local', 'replace-me-local-only'), max: 2 });
      api.on('error', () => undefined);
      seed.on('error', () => undefined);
      try {
        // A helper's own search_path overrides the definer's. Omitting pg_temp gives it
        // implicit precedence for type and relation names, even with pg_catalog listed.
        const unsafePaths = await seed.query(
          `SELECT oid::regprocedure AS routine, proconfig
             FROM pg_catalog.pg_proc
            WHERE pronamespace = 'core'::regnamespace AND prokind = 'f'
              AND (prosecdef OR EXISTS (
                SELECT FROM unnest(proconfig) setting WHERE setting LIKE 'search_path=%'
              ))
              AND NOT coalesce('search_path=pg_catalog, pg_temp' = ANY(proconfig), false)
            ORDER BY routine`,
        );
        expect(unsafePaths.rows).toEqual([]);

        // --- allow-list -------------------------------------------------------------------
        const privileges = await seed.query<{ role: string; tbl: string; p: string }>(
          `SELECT r AS role, t AS tbl, string_agg(p, ',' ORDER BY p) AS p
             FROM unnest($1::text[]) r, unnest($2::text[]) t,
                  unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) p
            WHERE has_table_privilege(r, 'core.' || t, p)
               OR (p IN ('SELECT', 'INSERT', 'UPDATE')
                   AND has_any_column_privilege(r, 'core.' || t, p))
            GROUP BY r, t ORDER BY r, t`,
          [RUNTIME_ROLES, AUTHORITY_TABLES],
        );
        expect(privileges.rows).toEqual(
          RUNTIME_ROLES.flatMap((role) =>
            [...AUTHORITY_TABLES].sort().map((tbl) => ({ role, tbl, p: 'SELECT' })),
          ),
        );

        const tenant = randomUUID();
        const otherTenant = randomUUID();
        const admin = randomUUID();
        const platform: Ctx = { scope: 'platform', principalId: admin, tenantId: tenant };
        const tenantCtx: Ctx = { scope: 'tenant', tenantId: tenant, principalId: admin };
        await withTenantGucTransaction(seed, platform, async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, $2, 'Privileges'), ($3, $4, 'Other')`,
            [tenant, `priv-${tenant.slice(0, 8)}`, otherTenant, `priv-${otherTenant.slice(0, 8)}`],
          );
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'platform_admin', 'Admin')`,
            [admin],
          );
        });
        const refused = (ctx: Ctx, sql: string, params: unknown[] = []) =>
          expect(withTenantGucTransaction(api, ctx, (c) => c.query(sql, params))).rejects.toThrow(
            /permission denied/,
          );

        // --- decision plane ------------------------------------------------------------------
        await refused(
          tenantCtx,
          `INSERT INTO core.governance_decisions (tenant_id, request_id, rule_id, gate_effect)
           VALUES ($1, 'forged', 'forged', 'require_review')`,
          [tenant],
        );
        await refused(tenantCtx, `UPDATE core.governance_decisions SET status = 'resolved'`);

        // --- installation plane: the platform commands write, direct writes are refused -------
        const call = (fn: string, args: unknown[], ctx: Ctx = platform) =>
          withTenantGucTransaction(api, ctx, async (c) => {
            const params = [...args, randomUUID(), Buffer.alloc(32, 7)];
            const list = params.map((_, i) => `$${i + 1}`).join(',');
            return (
              await c.query<{ r: Record<string, unknown> }>(
                `SELECT core.${fn}(${list}) AS r`,
                params,
              )
            ).rows[0]!.r;
          });
        const publisherId = randomUUID();
        expect(await call('cmd_create_publisher', [publisherId, 'priv-pub', 'Pub'])).toMatchObject({
          publisherId,
        });
        const definitionId = randomUUID();
        expect(
          await call('cmd_create_agent_definition', [definitionId, publisherId, 'priv-def', 'Def']),
        ).toMatchObject({ definitionId });
        await refused(
          platform,
          `INSERT INTO core.publishers (tenant_id, slug, display_name) VALUES ($1, 'forged', 'Forged')`,
          [tenant],
        );
        await refused(platform, `UPDATE core.agent_definitions SET lifecycle = 'retired'`);
        await refused(platform, `UPDATE core.pool_workers SET status = 'active'`);
        await refused(platform, `UPDATE core.agent_installations SET lifecycle = 'active'`);
        await refused(platform, 'DELETE FROM core.agent_installation_modules');
        await refused(
          tenantCtx,
          `INSERT INTO core.tenant_provisioner_grants (tenant_id, principal_id, module_key_pattern)
           VALUES ($1, $2, '*')`,
          [tenant, admin],
        );

        // --- model prices: platform command only ---------------------------------------------
        const price = (ctx: Ctx, version: string) =>
          withTenantGucTransaction(api, ctx, (c) =>
            c.query(`SELECT core.cmd_publish_model_price($1, 'EUR', '{"m":{"in":"1"}}', 'ops')`, [
              version,
            ]),
          );
        await price(platform, 'priv-1');
        await expect(price(tenantCtx, 'priv-2')).rejects.toThrow(/permission_denied/);
        await refused(
          platform,
          `INSERT INTO core.model_price_versions (price_version, currency, rates, content_sha256, reviewed_by)
           VALUES ('forged', 'EUR', '{}', sha256('x'), 'ops')`,
        );

        // --- signal types: registered by migrations only, readable by the runtime roles ------
        expect(
          (
            await withTenantGucTransaction(api, platform, (c) =>
              c.query(`SELECT 1 FROM core.signal_types WHERE type_key = 'work.exhausted'`),
            )
          ).rowCount,
        ).toBe(1);
        await refused(
          platform,
          `INSERT INTO core.signal_types (type_key, display_name) VALUES ('forged.type', 'Forged')`,
        );
        await refused(
          platform,
          `INSERT INTO core.signal_type_versions (type_key, type_version, contract) VALUES ('work.exhausted', 9, '{}')`,
        );

        // --- decision plane: outcomes and audit sampling state -------------------------------
        await refused(tenantCtx, `UPDATE core.governance_audit_state SET sample_rate_ppm = 0`);
        await refused(
          tenantCtx,
          `INSERT INTO core.governance_audit_state (tenant_id, rule_id, sample_rate_ppm, min_rate_ppm)
           VALUES ($1, 'r', 0, 0)`,
          [tenant],
        );
        await refused(
          tenantCtx,
          `INSERT INTO core.governance_outcomes (tenant_id, request_id, enforcement_point, hook, outcome, policy_set_digest, result)
           VALUES ($1, 'forged', 'x', 'pre-tool', 'allow', repeat('0', 64), '{}')`,
          [tenant],
        );

        // --- budgets: system rows only through the owner's reserve/settle/hook functions ----
        const ws = new Date(Date.now() - 86_400_000);
        const we = new Date(Date.now() + 86_400_000);
        const counter = (ctx: Ctx, scope: string, t: string | null, limit: number) =>
          withTenantGucTransaction(seed, ctx, async (c) => {
            const r = await c.query<{ id: string }>(
              `INSERT INTO core.usage_budget_counters (scope_type, tenant_id, window_kind,
                 window_start, window_end, currency, token_limit)
               VALUES ($1, $2, 'monthly', $3, $4, 'EUR', $5) RETURNING counter_id AS id`,
              [scope, t, ws, we, limit],
            );
            return r.rows[0]!.id;
          });
        const systemId = await counter(platform, 'system', null, 1_000);
        const tenantId = await counter(tenantCtx, 'tenant', tenant, 500);
        const asTenant = <T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) =>
          withTenantGucTransaction(api, tenantCtx, (c) => c.query<T>(sql, params));
        const reserve = (scope: string, t: string | null, tokens: number) =>
          asTenant<{ r: { allowed: boolean; counterId: string } }>(
            `SELECT core.reserve_usage_budget($1, $2, NULL, 'monthly', $3, $4, 'EUR', $5, 0) AS r`,
            [scope, t, ws, we, tokens],
          ).then((res) => res.rows[0]!.r);
        expect(await reserve('tenant', tenant, 100)).toMatchObject({
          allowed: true,
          counterId: tenantId,
        });
        expect(await reserve('system', null, 100)).toMatchObject({
          allowed: true,
          counterId: systemId,
        });
        expect(await reserve('system', null, 950)).toMatchObject({ allowed: false });
        const direct = 'SELECT core.settle_usage_budget($1, 100, 80, 0, 0) AS r';
        const crossTenant = { ...tenantCtx, tenantId: otherTenant };
        const nonOwner = { ...tenantCtx, principalId: randomUUID() };
        for (const role of RUNTIME_ROLES) {
          for (const [ctx, id] of [
            [tenantCtx, systemId],
            [crossTenant, tenantId],
            [nonOwner, tenantId],
          ] as const) {
            await expect(
              withTenantGucTransaction(seed, ctx, async (c) => {
                await c.query(`SET LOCAL ROLE ${role}`);
                return c.query(direct, [id]);
              }),
            ).rejects.toThrow(/permission denied for function settle_usage_budget/);
          }
        }
        const settled = await withTenantGucTransaction(seed, tenantCtx, async (c) => {
          await c.query('SET LOCAL ROLE agentdb_owner');
          return c.query<{ r: Record<string, number> }>(direct, [systemId]);
        });
        expect(settled.rows[0]!.r).toMatchObject({ tokensUsed: 80, tokensReserved: 0 });

        // A runtime settlement must name a reservation belonging to this tenant and actor.
        const input = {
          enforcementPoint: 'llm.call',
          agentId: admin,
          usage: { currency: 'EUR' as const, tokens: 10 },
        };
        const held = await withTenantGucTransaction(api, tenantCtx, (c) =>
          evaluateGovernanceHook(c, 'pre-llm', { ...input, requestId: 'hold' }),
        );
        expect(held.outcome).toBe('allow');
        const settle = (ctx: Ctx) =>
          withTenantGucTransaction(api, ctx, (c) =>
            evaluateGovernanceHook(c, 'post-llm', {
              ...input,
              requestId: 'release',
              reservationRequestId: 'hold',
              usage: { ...input.usage, actualTokens: 0 },
            }),
          );
        const reserved = async () =>
          (
            await asTenant(
              'SELECT tokens_reserved::int AS held, tokens_used::int AS used FROM core.usage_budget_counters WHERE counter_id = $1',
              [tenantId],
            )
          ).rows[0];
        expect(await reserved()).toEqual({ held: 110, used: 0 });
        await expect(settle(crossTenant)).rejects.toMatchObject({ code: 'not_found' });
        await expect(settle(nonOwner)).rejects.toMatchObject({ code: 'not_found' });
        expect(await reserved()).toEqual({ held: 110, used: 0 });
        expect((await settle(tenantCtx)).outcome).toBe('allow');
        expect(await reserved()).toEqual({ held: 100, used: 0 });
        // A tenant context neither reads nor writes the system row directly.
        expect(
          (await asTenant(`SELECT 1 FROM core.usage_budget_counters WHERE scope_type = 'system'`))
            .rowCount,
        ).toBe(0);
        await refused(tenantCtx, 'UPDATE core.usage_budget_counters SET tokens_used = 0');
        await refused(
          tenantCtx,
          `INSERT INTO core.usage_budget_counters (scope_type, window_kind, window_start, window_end, currency)
           VALUES ('system', 'monthly', $1, $2, 'EUR')`,
          [ws, we],
        );
        // The guard trigger: even an owner function may not reset usage or change limits
        // outside platform scope (a test-only definer function stands in for a buggy one).
        await seed.query(`CREATE FUNCTION core.test_rewrite_counter(p uuid, p_used bigint, p_limit bigint)
          RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS
          'UPDATE core.usage_budget_counters SET tokens_used = p_used, token_limit = p_limit WHERE counter_id = p'`);
        await seed.query(
          'ALTER FUNCTION core.test_rewrite_counter(uuid, bigint, bigint) OWNER TO agentdb_owner',
        );
        await seed.query(
          'GRANT EXECUTE ON FUNCTION core.test_rewrite_counter(uuid, bigint, bigint) TO agentdb_api',
        );
        const rewrite = (ctx: Ctx, id: string, used: number, limit: number | null) =>
          withTenantGucTransaction(api, ctx, (c) =>
            c.query('SELECT core.test_rewrite_counter($1, $2, $3)', [id, used, limit]),
          );
        await expect(rewrite(tenantCtx, systemId, 0, 1_000)).rejects.toThrow(/permission_denied/);
        await expect(rewrite(tenantCtx, systemId, 80, null)).rejects.toThrow(/permission_denied/);
        await rewrite(tenantCtx, tenantId, 7, 500); // usage may grow
        await expect(rewrite(tenantCtx, tenantId, 0, 500)).rejects.toThrow(/permission_denied/);
        await expect(rewrite(tenantCtx, tenantId, 7, 5_000)).rejects.toThrow(/permission_denied/);
        await rewrite(platform, systemId, 0, 2_000); // platform scope manages the system row
        const rows = await seed.query(
          'SELECT counter_id AS id, tokens_used::int AS used, token_limit::int AS lim FROM core.usage_budget_counters ORDER BY scope_type',
        );
        expect(rows.rows).toEqual([
          { id: systemId, used: 0, lim: 2_000 },
          { id: tenantId, used: 7, lim: 500 },
        ]);
      } finally {
        await seed.end();
        await api.end();
      }
    } finally {
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);
});
