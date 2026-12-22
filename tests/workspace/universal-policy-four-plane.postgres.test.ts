import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import {
  withReadOnlyTenantGucTransaction,
  withTenantGucTransaction,
} from '../../packages/database/src/signals.ts';

/**
 * CONTEXT 3.3: universal policy expressed in the four planes (hook rules, typed business rules,
 * decisions, signals), proven row by row on two unrelated domains through the same generic
 * engine: an expense approval (action.expenses.approve) and a code-deploy tool (tool.deploy).
 * Nothing here, nor in 20261218020000, knows either domain.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_universal_policy_four_plane_pg17_do_not_print';
const testPort = process.env['AGENTDB_FOUR_PLANE_TEST_PORT'] ?? '55452';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

const EXPENSE = 'action.expenses.approve';
const DEPLOY = 'tool.deploy';

function roleConfig(user: string, password = CANARY): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(external ? (process.env['AGENTDB_EXTERNAL_PG_PORT'] ?? '55447') : testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password,
    database: 'agentdb',
  };
}

async function admin(sql: string): Promise<void> {
  const client = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function startEphemeralPostgres(name: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
  const args = [
    'run',
    '-d',
    '--rm',
    '--name',
    name,
    '--cpus',
    '1',
    '--memory',
    '1g',
    '-p',
    `127.0.0.1:${testPort}:5432`,
    '-e',
    'POSTGRES_USER=agentdb_local',
    '-e',
    'POSTGRES_PASSWORD=replace-me-local-only',
    '-e',
    'POSTGRES_DB=agentdb',
    '-e',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    '-e',
    'LANG=C.UTF-8',
    '-e',
    'LC_ALL=C.UTF-8',
  ];
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=50');
  await execFileAsync(dockerBin, args);
  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const ok = await admin('SELECT 1')
      .then(() => true)
      .catch(() => false);
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL container ${name} did not become ready in time`);
}

interface HookResult {
  outcome: string;
  winningRuleId: string | null;
  reason: string | null;
  covered: boolean | null;
  replayed: boolean;
  policySetDigest: string;
  obligations?: Record<string, unknown>;
  matchedRules: Array<{ plane: string; ruleId: string; effect: string }>;
  signals: Array<{ typeKey: string; signalId: string }>;
  decisions: Array<{ decisionId: string; ruleId: string; effect: string }>;
  configFingerprint: Record<string, string>;
}

type Ctx = {
  scope: 'tenant' | 'platform';
  tenantId?: string;
  principalId?: string;
  groupIds?: string[];
};

const sha = (text: string) => createHash('sha256').update(text).digest();

describe('PG universal policy in the four planes (two unrelated domains)', () => {
  it('proves every CONTEXT 3.3 row for an expense approval and a code-deploy tool', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const name = `agentdb-fourplane-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await admin(sql);
      await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      pool.on('error', () => undefined);
      seedPool.on('error', () => undefined);
      try {
        const tenant = randomUUID();
        const otherTenant = randomUUID();
        const publisher = randomUUID();
        const outsider = randomUUID();
        const agent = randomUUID(); // the acting agent principal
        const submitter = randomUUID(); // the user on whose behalf the agent acts
        const reviewer = randomUUID(); // named expense reviewer
        const groupReviewer = randomUUID(); // deploy reviewer through the group
        const delegate = randomUUID(); // deploy reviewer through a delegated capability
        const reviewGroup = randomUUID();
        const ruleChecker = randomUUID(); // four-eyes: approves what the publisher proposes
        const pub: Ctx = { scope: 'tenant', tenantId: tenant, principalId: publisher };
        const as = (principalId: string, groupIds: string[] = []): Ctx => ({
          scope: 'tenant',
          tenantId: tenant,
          principalId,
          groupIds,
        });
        const agentCtx = as(agent);

        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name)
             VALUES ($1, 'four-plane-a', 'Four Plane A'), ($2, 'four-plane-b', 'Four Plane B')`,
            [tenant, otherTenant],
          );
          for (const [id, kind] of [
            [publisher, 'user'],
            [outsider, 'user'],
            [agent, 'agent'],
            [submitter, 'user'],
            [reviewer, 'user'],
            [groupReviewer, 'user'],
            [delegate, 'user'],
            [ruleChecker, 'user'],
          ] as const)
            await c.query(
              `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, $2, 'P')`,
              [id, kind],
            );
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
             VALUES ($1, $2, 'governance.publish'), ($1, $3, 'governance.approve')`,
            [tenant, publisher, ruleChecker],
          );
          await c.query(
            `INSERT INTO core.agent_groups (tenant_id, group_id, slug, display_name)
             VALUES ($1, $2, 'deploy-reviewers', 'Deploy reviewers')`,
            [tenant, reviewGroup],
          );
          // The acting agent is in the reviewer group too: exclude_actor must still refuse it.
          for (const member of [groupReviewer, agent])
            await c.query(
              `INSERT INTO core.agent_group_members (tenant_id, group_id, principal_id)
               VALUES ($1, $2, $3)`,
              [tenant, reviewGroup, member],
            );
        });

        const q = async <T = Record<string, unknown>>(
          ctx: Ctx,
          sql: string,
          values: unknown[] = [],
        ): Promise<T[]> =>
          withTenantGucTransaction(
            pool,
            ctx as never,
            async (c) => (await c.query(sql, values)).rows as T[],
          );
        const hook = async (
          h: string,
          input: Record<string, unknown>,
          ctx: Ctx = agentCtx,
        ): Promise<HookResult> =>
          (
            await q<{ r: HookResult }>(
              ctx,
              'SELECT core.evaluate_governance_hook($1, $2::jsonb) AS r',
              [h, JSON.stringify(input)],
            )
          )[0]!.r;
        const decide = async (ctx: Ctx, input: Record<string, unknown>) =>
          (
            await q<{ r: Record<string, unknown> }>(
              ctx,
              'SELECT core.record_governance_decision($1::jsonb) AS r',
              [JSON.stringify(input)],
            )
          )[0]!.r;
        const read = async <T>(ctx: Ctx, sql: string, values: unknown[] = []): Promise<T> =>
          withReadOnlyTenantGucTransaction(pool, ctx as never, async (c) => {
            const rows = (await c.query(sql, values)).rows as Array<{ r: T }>;
            // Reads allocate no write XID (zero-WAL GETs).
            const xid = await c.query('SELECT txid_current_if_assigned() AS x');
            expect(xid.rows[0].x).toBeNull();
            return rows[0]!.r;
          });
        const declarePoint = (point: string, schema: Record<string, unknown>, requires = true) =>
          q(
            pub,
            `INSERT INTO core.governance_enforcement_points
               (tenant_id, enforcement_point, requires_coverage, facts_schema)
             VALUES (core.current_tenant_id(), $1, $2, $3::jsonb)`,
            [point, requires, JSON.stringify(schema)],
          );
        const hookRule = (ctx: Ctx, r: Record<string, unknown>) =>
          q(
            ctx,
            `INSERT INTO core.governance_rules
               (tenant_id, rule_id, scope_level, scope_agent_id, hook_points, enforcement_points,
                match, effect, emit_signals, obligations, rationale, status)
             VALUES (core.current_tenant_id(), $1, $2, $3, $4::text[], $5::text[], $6::jsonb, $7,
                     $8::jsonb, $9::jsonb, 'four-plane fixture', $10)`,
            [
              r['ruleId'],
              r['scopeLevel'] ?? 'tenant',
              r['scopeAgentId'] ?? null,
              r['hookPoints'],
              r['points'] ?? [],
              JSON.stringify(r['match'] ?? {}),
              r['effect'],
              JSON.stringify(r['emitSignals'] ?? []),
              JSON.stringify(r['obligations'] ?? {}),
              r['status'] ?? 'active',
            ],
          );
        // A proposed version or binding is effective once the checker approves it.
        const approveChange = async (change: Record<string, string>): Promise<void> => {
          await q(as(ruleChecker), 'SELECT core.decide_business_rule_change($1::jsonb) AS r', [
            JSON.stringify({ ...change, decision: 'approve' }),
          ]);
        };
        const publishVersion = async (
          ctx: Ctx,
          v: {
            setKey: string;
            schema: Record<string, unknown>;
            ast: Record<string, unknown>;
            effect: string;
            point?: string | null;
            obligations?: Record<string, unknown>;
            isWall?: boolean;
          },
        ): Promise<string> => {
          await q(
            ctx,
            `INSERT INTO core.business_rule_sets (tenant_id, set_key, display_name)
             VALUES (core.current_tenant_id(), $1, $1) ON CONFLICT DO NOTHING`,
            [v.setKey],
          );
          const body = JSON.stringify([
            v.schema,
            v.ast,
            v.effect,
            v.point ?? null,
            v.obligations ?? {},
          ]);
          const versionId = (
            await q<{ version_id: string }>(
              ctx,
              `WITH s AS (
                 SELECT set_id FROM core.business_rule_sets
                  WHERE tenant_id = core.current_tenant_id() AND set_key = $1)
               INSERT INTO core.business_rule_versions
                 (set_id, tenant_id, version, facts_schema, rule_ast, effect, is_wall, rationale,
                  etag, content_sha256, enforcement_point, obligations, published_by)
               SELECT s.set_id, core.current_tenant_id(),
                      COALESCE((SELECT max(version) FROM core.business_rule_versions WHERE set_id = s.set_id), 0) + 1,
                      $2::jsonb, $3::jsonb, $4, $5, 'four-plane fixture', encode($6::bytea, 'hex'),
                      $6::bytea, $7, $8::jsonb, core.current_principal_id()
                 FROM s
               RETURNING version_id`,
              [
                v.setKey,
                JSON.stringify(v.schema),
                JSON.stringify(v.ast),
                v.effect,
                v.isWall ?? false,
                sha(v.setKey + body + randomUUID()),
                v.point ?? null,
                JSON.stringify(v.obligations ?? {}),
              ],
            )
          )[0]!.version_id;
          await approveChange({ versionId });
          return versionId;
        };
        const bind = async (ctx: Ctx, versionId: string, scope = 'tenant', agentId?: string) => {
          const bindingId = (
            await q<{ binding_id: string }>(
              ctx,
              `INSERT INTO core.business_rule_bindings
                 (tenant_id, version_id, scope_level, scope_agent_id, bound_by)
               VALUES (core.current_tenant_id(), $1, $2, $3, core.current_principal_id())
               RETURNING binding_id`,
              [versionId, scope, agentId ?? null],
            )
          )[0]!.binding_id;
          await approveChange({ bindingId });
          return bindingId;
        };
        const signalTypes = (r: HookResult) => r.signals.map((s) => s.typeKey).sort();

        // ---- Row 3: generic enforcement points, facts typed by facts_schema. ----------------
        const expenseSchema = {
          amount_cents: { type: 'integer_cents' },
          currency: { type: 'enum', values: ['EUR', 'USD'] },
          category: { type: 'string' },
        };
        const deploySchema = {
          environment: { type: 'enum', values: ['staging', 'production'] },
          service: { type: 'string' },
          health: { type: 'enum', values: ['passing', 'failing'] },
        };

        // ---- Row 1: only governance.publish may publish (both planes). -----------------------
        const outsiderCtx = as(outsider);
        await declarePoint(EXPENSE, expenseSchema);
        await expect(
          q(
            outsiderCtx,
            `INSERT INTO core.governance_enforcement_points (tenant_id, enforcement_point)
                          VALUES (core.current_tenant_id(), 'tool.other')`,
          ),
        ).rejects.toThrow(/permission_denied/);
        await expect(
          hookRule(outsiderCtx, {
            ruleId: 'outsider.allow',
            hookPoints: ['pre-tool'],
            effect: 'allow',
          }),
        ).rejects.toThrow(/permission_denied/);
        await expect(
          publishVersion(outsiderCtx, {
            setKey: 'outsider.rules',
            schema: {},
            ast: { kind: 'predicate', when: { all: [] } },
            effect: 'allow',
          }),
        ).rejects.toThrow(/permission_denied/);
        // System-scope rules need the platform scope even for a publisher.
        await expect(
          q(
            pub,
            `INSERT INTO core.governance_rules (tenant_id, rule_id, scope_level, hook_points, effect, rationale)
                  VALUES (NULL, 'sys.try', 'system', ARRAY['pre-tool'], 'deny', 'x')`,
          ),
        ).rejects.toThrow(/row-level security|permission_denied/);
        await declarePoint(DEPLOY, deploySchema);

        // ---- Row 2: complete-set preflight fails closed while nothing covers the point. -----
        const exp = (requestId: string, amount: number, extra: Record<string, unknown> = {}) => ({
          requestId,
          enforcementPoint: EXPENSE,
          agentId: agent,
          userId: submitter,
          actorId: agent,
          facts: { amount_cents: amount, currency: 'EUR', category: 'travel' },
          ...extra,
        });
        const dep = (
          requestId: string,
          environment: string,
          extra: Record<string, unknown> = {},
        ) => ({
          requestId,
          enforcementPoint: DEPLOY,
          agentId: agent,
          actorId: agent,
          facts: { environment, service: 'billing-api' },
          ...extra,
        });
        for (const input of [exp('gap-e', 100), dep('gap-d', 'staging')]) {
          const gap = await hook('pre-tool', input);
          expect(gap).toMatchObject({ outcome: 'deny', reason: 'coverage_gap', covered: false });
          expect(signalTypes(gap)).toContain('policy.coverage_gap');
        }
        // An undeclared point is not required: allowed, but the gap is still signalled.
        const undeclared = await hook('checkpoint', {
          requestId: 'gap-c',
          enforcementPoint: 'checkpoint.nightly-close',
          facts: {},
        });
        expect(undeclared).toMatchObject({ outcome: 'allow', covered: false });
        expect(signalTypes(undeclared)).toEqual(['policy.coverage_gap']);

        // Facts are typed per point; unknown keys and wrong types fail closed.
        await expect(
          hook(
            'pre-tool',
            exp('typed-1', 100, { facts: { amount_cents: 'lots', currency: 'EUR' } }),
          ),
        ).rejects.toThrow(/validation_failed/);
        await expect(
          hook(
            'pre-tool',
            dep('typed-2', 'staging', { facts: { environment: 'moon', service: 'x' } }),
          ),
        ).rejects.toThrow(/validation_failed/);
        await expect(
          hook('pre-tool', dep('typed-3', 'staging', { facts: { region: 'eu' } })),
        ).rejects.toThrow(/validation_failed/);
        // Enforcement points are generic keys; a bare business verb is not one.
        await expect(
          hook('pre-tool', { requestId: 'shape', enforcementPoint: 'invoice.approve', facts: {} }),
        ).rejects.toThrow(/validation_failed/);

        // ---- Expense domain: rule plane decision table + hook plane report rule. -------------
        const expenseReview = {
          review: { eligible: { principals: [reviewer] }, exclude_actor: true },
          evidence: [{ kind: 'receipt', artifact_required: true }],
        };
        const expenseVersion = await publishVersion(pub, {
          setKey: 'expenses.approval',
          schema: expenseSchema,
          ast: {
            kind: 'decision_table',
            hit_policy: 'first',
            rows: [
              { when: { amount_cents: { gt: 5_000_000 } }, outcome: 'deny' },
              { when: { amount_cents: { gt: 100_000 } }, outcome: 'require_review' },
              { when: { currency: { in: ['EUR', 'USD'] } }, outcome: 'allow' },
            ],
          },
          effect: 'allow',
          point: EXPENSE,
          obligations: expenseReview,
        });
        const expenseBinding = await bind(pub, expenseVersion);
        await hookRule(pub, {
          ruleId: 'expenses.travel-report',
          hookPoints: ['pre-tool'],
          points: [EXPENSE],
          match: { category: 'travel' },
          effect: 'decide_and_report',
        });
        // Immutable versions.
        await expect(
          q(pub, `UPDATE core.business_rule_versions SET effect = 'deny' WHERE version_id = $1`, [
            expenseVersion,
          ]),
        ).rejects.toThrow(/immutable/);

        // Primary gate order across both planes: deny > require_review > decide_and_report > allow.
        const small = await hook('pre-tool', exp('exp-small', 2_000));
        expect(small).toMatchObject({ outcome: 'decide_and_report', covered: true });
        const big = await hook('pre-tool', exp('exp-big', 250_000, { subjectId: randomUUID() }));
        expect(big).toMatchObject({
          outcome: 'require_review',
          winningRuleId: 'rule_set:expenses.approval',
          obligations: expenseReview,
        });
        expect(big.matchedRules.map((m) => m.ruleId).sort()).toEqual([
          'expenses.travel-report',
          'rule_set:expenses.approval',
        ]);
        const huge = await hook('pre-tool', exp('exp-huge', 9_000_000));
        expect(huge.outcome).toBe('deny');
        // Callers cannot pick policies: client-supplied rule lists are ignored.
        const picked = await hook(
          'pre-tool',
          exp('exp-picked', 9_000_000, { ruleIds: ['expenses.travel-report'], rules: [] }),
        );
        expect(picked.outcome).toBe('deny');
        // The scope lattice: an agent-scoped deny applies only to that agent.
        const otherAgent = randomUUID();
        await hookRule(pub, {
          ruleId: 'expenses.freeze-other-agent',
          scopeLevel: 'agent',
          scopeAgentId: otherAgent,
          hookPoints: ['pre-tool'],
          points: [EXPENSE],
          effect: 'deny',
        });
        expect((await hook('pre-tool', exp('exp-lattice-1', 2_000))).outcome).toBe(
          'decide_and_report',
        );
        expect(
          (await hook('pre-tool', exp('exp-lattice-2', 2_000, { agentId: otherAgent }))).outcome,
        ).toBe('deny');

        // ---- Rows 4 + 5 (expense): designated reviewer, not the actor, cites evidence. -------
        // The expense is a real action whose release the 000600 trigger asks about.
        const actionId = randomUUID();
        const pendingReceipt = randomUUID();
        const receipt = randomUUID();
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (c) => {
          await c.query(`SET LOCAL session_replication_role = replica`);
          await c.query(
            `INSERT INTO core.actions (tenant_id, action_id, run_id, action_type, idempotency_key,
                                       intent, intent_sha256, lifecycle)
             VALUES ($1, $2, $3, 'expenses.approve', 'expense-1', $4::jsonb, $5, 'review_required')`,
            [
              tenant,
              actionId,
              randomUUID(),
              JSON.stringify({ actorPrincipalId: agent, amount_cents: 250_000 }),
              sha('expense-1'),
            ],
          );
          await c.query(
            `INSERT INTO core.artifacts (tenant_id, artifact_id, content_sha256, byte_size, storage_handle,
                                         status, finalized_at, metadata)
             VALUES ($1, $2, $4, 10, 'h1', 'pending', NULL, '{"kind":"receipt"}'),
                    ($1, $3, $5, 10, 'h2', 'finalized', now(), '{"kind":"receipt"}')`,
            [tenant, pendingReceipt, receipt, sha('pending'), sha('receipt')],
          );
        });
        const expenseGate = await hook(
          'pre-tool',
          exp('exp-action', 250_000, { subjectId: actionId }),
        );
        expect(expenseGate.outcome).toBe('require_review');
        const expenseDecision = expenseGate.decisions.find(
          (d) => d.ruleId === 'rule_set:expenses.approval',
        )!;
        const mayRelease = async (principal: string) =>
          (
            await q<{ r: boolean }>(
              agentCtx,
              'SELECT core.governance_may_release_action($1, $2) AS r',
              [actionId, principal],
            )
          )[0]!.r;
        expect(await mayRelease(reviewer)).toBe(false); // unresolved
        const approve = {
          decisionId: expenseDecision.decisionId,
          humanResolution: { answer: 'approve' },
        };
        await expect(
          decide(as(agent), { ...approve, evidenceArtifactIds: [receipt] }),
        ).rejects.toThrow(/permission_denied/); // the actor
        await expect(
          decide(as(submitter), { ...approve, evidenceArtifactIds: [receipt] }),
        ).rejects.toThrow(/permission_denied/); // the user the agent acts for is an actor too
        await expect(
          decide(outsiderCtx, { ...approve, evidenceArtifactIds: [receipt] }),
        ).rejects.toThrow(/permission_denied/); // not eligible
        await expect(decide(as(reviewer), approve)).rejects.toThrow(/validation_failed/); // no evidence
        await expect(
          decide(as(reviewer), { ...approve, evidenceArtifactIds: [pendingReceipt] }),
        ).rejects.toThrow(/validation_failed/); // not finalized
        const resolved = await decide(as(reviewer), { ...approve, evidenceArtifactIds: [receipt] });
        expect(resolved).toMatchObject({
          status: 'resolved',
          evidenceArtifactIds: [receipt],
          policySetDigest: expenseGate.policySetDigest,
        });
        expect(await mayRelease(reviewer)).toBe(true);
        expect(await mayRelease(agent)).toBe(false);
        expect(await mayRelease(outsider)).toBe(false);
        const [recorded] = await q<{ evidence_artifact_ids: string[]; resolved_by: string }>(
          agentCtx,
          `SELECT evidence_artifact_ids, resolved_by FROM core.governance_decisions WHERE decision_id = $1`,
          [expenseDecision.decisionId],
        );
        expect(recorded).toEqual({ evidence_artifact_ids: [receipt], resolved_by: reviewer });

        // ---- Deploy domain: hook plane review rule, delegation by binding. ------------------
        const deployReview = {
          review: {
            eligible: { groups: [reviewGroup], capabilities: ['deploy.approver'] },
            exclude_actor: true,
          },
        };
        await hookRule(pub, {
          ruleId: 'deploy.production-review',
          hookPoints: ['pre-tool'],
          points: [DEPLOY],
          match: { environment: 'production' },
          effect: 'require_review',
          obligations: deployReview,
        });
        await hookRule(pub, {
          ruleId: 'deploy.staging-allow',
          hookPoints: ['pre-tool'],
          points: [DEPLOY],
          match: { environment: 'staging' },
          effect: 'allow',
        });
        expect(await hook('pre-tool', dep('dep-staging', 'staging'))).toMatchObject({
          outcome: 'allow',
          covered: true,
        });
        const prod = await hook(
          'pre-tool',
          dep('dep-prod', 'production', { subjectId: randomUUID() }),
        );
        expect(prod).toMatchObject({ outcome: 'require_review', obligations: deployReview });
        const prodDecision = prod.decisions[0]!.decisionId;
        // The actor is in the reviewer group but exclude_actor refuses it.
        await expect(
          decide(as(agent, [reviewGroup]), {
            decisionId: prodDecision,
            humanResolution: { answer: 'approve' },
          }),
        ).rejects.toThrow(/permission_denied/);
        // Delegation is a binding of the eligible set: grant deploy.approver for this point.
        await expect(
          decide(as(delegate), {
            decisionId: prodDecision,
            humanResolution: { answer: 'approve' },
          }),
        ).rejects.toThrow(/permission_denied/);
        const [delegation] = await withTenantGucTransaction(
          seedPool,
          { scope: 'platform' },
          async (c) =>
            (
              await c.query(
                `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
               VALUES ($1, $2, 'deploy.approver', $3::jsonb) RETURNING grant_id`,
                [tenant, delegate, JSON.stringify({ enforcementPoint: DEPLOY })],
              )
            ).rows as Array<{ grant_id: string }>,
        );
        const eligible = (principal: string) =>
          q<{ r: boolean }>(
            agentCtx,
            `SELECT core.governance_principal_eligible($1, $2::jsonb, $3, $4, ARRAY[$5]::uuid[]) AS r`,
            [tenant, JSON.stringify(deployReview.review), DEPLOY, principal, agent],
          ).then((rows) => rows[0]!.r);
        expect(await eligible(delegate)).toBe(true);
        expect(await eligible(groupReviewer)).toBe(true);
        expect(await eligible(agent)).toBe(false);
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, (c) =>
          c.query(`UPDATE core.capability_grants SET revoked_at = now() WHERE grant_id = $1`, [
            delegation!.grant_id,
          ]),
        );
        expect(await eligible(delegate)).toBe(false); // revoking the binding ends the delegation
        expect(
          await decide(as(groupReviewer), {
            decisionId: prodDecision,
            humanResolution: { answer: 'approve' },
          }),
        ).toMatchObject({ status: 'resolved' });

        // ---- Row 7: post-tool and checkpoint hooks use the same complete-set rule. ----------
        await hookRule(pub, {
          ruleId: 'deploy.health-gate',
          hookPoints: ['post-tool', 'checkpoint'],
          points: [DEPLOY],
          match: { health: 'failing' },
          effect: 'deny',
        });
        for (const h of ['post-tool', 'checkpoint']) {
          const failing = await hook(
            h,
            dep(`dep-${h}`, 'staging', {
              facts: { environment: 'staging', service: 'x', health: 'failing' },
            }),
          );
          expect(failing).toMatchObject({
            outcome: 'deny',
            winningRuleId: 'deploy.health-gate',
            covered: true,
          });
        }
        // A post-tool call at the expense point has no post-tool rule naming it: still covered
        // by the bound rule set (the rule plane applies at every hook of its point).
        expect((await hook('post-tool', exp('exp-post', 2_000))).covered).toBe(true);

        // ---- Row 11: shadow signal rules emit while the action is allowed. ------------------
        const shadow = await publishVersion(pub, {
          setKey: 'deploy.shadow-freeze',
          schema: deploySchema,
          ast: { kind: 'predicate', when: { op: 'prefix', field: 'service', value: 'billing' } },
          effect: 'signal',
          point: DEPLOY,
        });
        await bind(pub, shadow);
        await hookRule(pub, {
          ruleId: 'deploy.trial-deny',
          hookPoints: ['pre-tool'],
          points: [DEPLOY],
          effect: 'deny',
          status: 'trial',
        });
        const shadowed = await hook('pre-tool', dep('dep-shadow', 'staging'));
        expect(shadowed.outcome).toBe('allow');
        expect(signalTypes(shadowed)).toEqual(['policy.shadow_hit', 'policy.shadow_hit']);

        // ---- Row 9: a retry returns the original decision. ----------------------------------
        const subject = randomUUID();
        const first = await hook('pre-tool', exp('exp-retry', 250_000, { subjectId: subject }));
        const again = await hook('pre-tool', exp('exp-retry', 2_000, { subjectId: subject }));
        expect(first.replayed).toBe(false);
        expect(again).toMatchObject({ outcome: first.outcome, replayed: true });
        expect(again.decisions).toEqual(first.decisions);
        const otherSubject = await hook(
          'pre-tool',
          exp('exp-retry', 2_000, { subjectId: randomUUID() }),
        );
        expect(otherSubject).toMatchObject({ outcome: 'decide_and_report', replayed: false });
        const [{ n }] = await q<{ n: number }>(
          agentCtx,
          `SELECT count(*)::int AS n FROM core.governance_outcomes WHERE request_id = 'exp-retry'`,
        );
        expect(n).toBe(2);

        // ---- Row 6: policy_set_digest stamped everywhere; ETag = digest; revocation. ---------
        const scope = { agentId: agent, userId: submitter, enforcementPoint: EXPENSE };
        const active = await read<{ etag: string; policySetDigest: string; items: unknown[] }>(
          agentCtx,
          'SELECT core.get_active_business_rules($1::jsonb) AS r',
          [JSON.stringify(scope)],
        );
        const stamped = await hook('pre-tool', exp('exp-digest', 250_000));
        expect(active.etag).toMatch(/^[0-9a-f]{64}$/);
        expect(active.etag).toBe(stamped.policySetDigest);
        expect(stamped.configFingerprint['policy_set_digest']).toBe(active.etag);
        const stampRows = await q<{ d: string }>(
          agentCtx,
          `SELECT config_fingerprint ->> 'policy_set_digest' AS d FROM core.signals WHERE request_id = 'exp-digest'
           UNION ALL
           SELECT policy_set_digest FROM core.governance_decisions WHERE request_id = 'exp-digest'
           UNION ALL
           SELECT policy_set_digest FROM core.governance_outcomes WHERE request_id = 'exp-digest'`,
        );
        expect(stampRows.length).toBeGreaterThanOrEqual(3);
        expect(new Set(stampRows.map((r) => r.d))).toEqual(new Set([active.etag]));
        const cached = await read<{ notModified: boolean; items: unknown[] }>(
          agentCtx,
          'SELECT core.get_active_business_rules($1::jsonb) AS r',
          [JSON.stringify({ ...scope, ifNoneMatch: active.etag })],
        );
        expect(cached).toMatchObject({ notModified: true, items: [] });
        // Revocation takes effect at the next hook call: unbind the rule set.
        await q(
          pub,
          `UPDATE core.business_rule_bindings SET active = false WHERE binding_id = $1`,
          [expenseBinding],
        );
        await expect(
          q(
            outsiderCtx,
            `UPDATE core.business_rule_bindings SET active = true WHERE binding_id = $1`,
            [expenseBinding],
          ),
        ).rejects.toThrow(/permission_denied/);
        const afterRevoke = await read<{ etag: string }>(
          agentCtx,
          'SELECT core.get_active_business_rules($1::jsonb) AS r',
          [JSON.stringify(scope)],
        );
        expect(afterRevoke.etag).not.toBe(active.etag);
        const revoked = await hook('pre-tool', exp('exp-revoked', 250_000));
        expect(revoked.policySetDigest).toBe(afterRevoke.etag);
        // Only the report rule (which names the point) remains: no review any more.
        expect(revoked).toMatchObject({ outcome: 'decide_and_report', covered: true });

        // ---- Row 8: coverage report (read-only) and policy.coverage_gap signals. -------------
        const coverage = await read<{
          points: Array<{
            enforcementPoint: string;
            requiresCoverage: boolean;
            covered: boolean;
            gap: boolean;
            coverageGapDenials: number;
            outcomes: Record<string, number>;
          }>;
        }>(agentCtx, 'SELECT core.get_governance_coverage($1::jsonb) AS r', ['{}']);
        const byPoint = Object.fromEntries(coverage.points.map((p) => [p.enforcementPoint, p]));
        expect(byPoint[EXPENSE]).toMatchObject({
          requiresCoverage: true,
          covered: true,
          coverageGapDenials: 1,
        });
        expect(byPoint[DEPLOY]).toMatchObject({
          requiresCoverage: true,
          covered: true,
          coverageGapDenials: 1,
        });
        expect(byPoint['checkpoint.nightly-close']).toMatchObject({
          requiresCoverage: false,
          covered: false,
          gap: true,
        });
        expect(byPoint[EXPENSE]!.outcomes['require_review']).toBeGreaterThanOrEqual(1);
        const one = await read<{ points: unknown[] }>(
          agentCtx,
          'SELECT core.get_governance_coverage($1::jsonb) AS r',
          [JSON.stringify({ enforcementPoint: DEPLOY })],
        );
        expect(one.points).toHaveLength(1);
        const gapSignals = await q<{ n: number }>(
          agentCtx,
          `SELECT count(*)::int AS n FROM core.signals WHERE signal_type_key = 'policy.coverage_gap'`,
        );
        expect(gapSignals[0]!.n).toBe(3);

        // ---- Row 10: settings are typed rule sets in the settings.<key> namespace. -----------
        const settingsSchema = {
          max_cents: { type: 'integer_cents' },
          auto_approve: { type: 'boolean' },
        };
        const settings = (values: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
          publishVersion(pub, {
            setKey: 'settings.expense-limits',
            schema: settingsSchema,
            ast: { kind: 'settings', values },
            effect: 'allow',
            ...extra,
          });
        await expect(settings({ max_cents: 'many', auto_approve: true })).rejects.toThrow(
          /validation_failed/,
        );
        await expect(settings({ max_cents: 100 })).rejects.toThrow(/validation_failed/); // missing field
        await expect(
          settings({ max_cents: 100, auto_approve: true }, { effect: 'deny' }),
        ).rejects.toThrow(/validation_failed/);
        await expect(
          publishVersion(pub, {
            setKey: 'expenses.not-settings',
            schema: settingsSchema,
            ast: { kind: 'settings', values: { max_cents: 1, auto_approve: true } },
            effect: 'allow',
          }),
        ).rejects.toThrow(/validation_failed/);
        await bind(pub, await settings({ max_cents: 50_000, auto_approve: false }));
        await bind(pub, await settings({ max_cents: 90_000, auto_approve: true }), 'agent', agent);
        const effective = (agentId: string) =>
          read<{ values: Record<string, unknown>; scopeLevel: string }>(
            agentCtx,
            'SELECT core.get_effective_settings($1::jsonb) AS r',
            [JSON.stringify({ key: 'settings.expense-limits', agentId })],
          );
        expect(await effective(agent)).toMatchObject({
          scopeLevel: 'agent',
          values: { max_cents: 90_000, auto_approve: true },
        });
        expect(await effective(randomUUID())).toMatchObject({
          scopeLevel: 'tenant',
          values: { max_cents: 50_000, auto_approve: false },
        });
        // A tenant wall can never be overridden by a more specific binding.
        await bind(
          pub,
          await settings({ max_cents: 10_000, auto_approve: false }, { isWall: true }),
        );
        expect(await effective(agent)).toMatchObject({
          scopeLevel: 'tenant',
          values: { max_cents: 10_000 },
        });
        await expect(
          read(agentCtx, 'SELECT core.get_effective_settings($1::jsonb) AS r', [
            JSON.stringify({ key: 'expense-limits' }),
          ]),
        ).rejects.toThrow(/validation_failed/);

        // ---- Tenant isolation: the other tenant sees none of it. ----------------------------
        const isolated = await read<{ items: unknown[] }>(
          { scope: 'tenant', tenantId: otherTenant, principalId: agent },
          'SELECT core.get_active_business_rules($1::jsonb) AS r',
          [JSON.stringify(scope)],
        );
        expect(isolated.items).toEqual([]);
      } finally {
        await pool.end();
        await seedPool.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
