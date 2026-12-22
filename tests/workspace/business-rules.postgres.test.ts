import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
import {
  bindBusinessRule,
  decideBusinessRuleChange,
  dispatchBusinessRuleCommand,
  evaluateBusinessRules,
  getActiveBusinessRules,
  publishBusinessRule,
} from '../../packages/database/src/commands/business-rules.ts';

/**
 * Slice 3B: typed deterministic business rules (publish-time type rejection, exact AST and
 * decision-table evaluation, ETag 304 caching and shadow `signal` emission to core.signals)
 * against a real PostgreSQL (zero Redis). Set AGENTDB_EXTERNAL_PG=1 to use an already running server on the test port.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_business_rules_pg17_do_not_print';
const testPort = process.env['AGENTDB_BIZRULES_TEST_PORT'] ?? '55449';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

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

const SCHEMA = {
  'order.amount_cents': { type: 'integer_cents' },
  'customer.rating': { type: 'enum', values: ['A', 'B', 'C'] },
};
const LIMIT = {
  kind: 'predicate',
  when: {
    all: [
      { op: 'lt', field: 'order.amount_cents', value: 300000 },
      { op: 'eq', field: 'customer.rating', value: 'A' },
    ],
  },
};
const TABLE = {
  kind: 'decision_table',
  hit_policy: 'first',
  rows: [
    { when: { 'customer.rating': 'C' }, outcome: 'deny' },
    { when: { 'order.amount_cents': { gte: 1000000 } }, outcome: 'require_review' },
  ],
};

describe('PG typed deterministic business rules', () => {
  it('publishes, binds, evaluates, caches by ETag and emits shadow signals', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const name = `agentdb-bizrules-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await admin(sql);
      await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      // Fixture rows of the authority tables are seeded by the superuser: the runtime roles
      // cannot write them directly.
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      seedPool.on('error', () => undefined);
      pool.on('error', () => undefined);
      try {
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const agent = randomUUID();
        const checker = randomUUID();
        const ctxA = { scope: 'tenant' as const, tenantId: tenantA, principalId: agent };
        const checkerA = { scope: 'tenant' as const, tenantId: tenantA, principalId: checker };
        const ctxB = { scope: 'tenant' as const, tenantId: tenantB, principalId: agent };
        const inA = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withTenantGucTransaction(pool, ctxA, fn);
        const readA = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withReadOnlyTenantGucTransaction(pool, ctxA, fn);
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name)
             VALUES ($1, 'biz-a', 'Biz A'), ($2, 'biz-b', 'Biz B')`,
            [tenantA, tenantB],
          );
          // Publishing in either plane needs governance.publish (CONTEXT 3.3).
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'agent', 'Publisher')`,
            [agent],
          );
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
             VALUES ($1, $3, 'governance.publish'), ($2, $3, 'governance.publish')`,
            [tenantA, tenantB, agent],
          );
          // Four-eyes: a second principal approves what the publisher proposes.
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'user', 'Checker')`,
            [checker],
          );
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
             VALUES ($1, $2, 'governance.approve')`,
            [tenantA, checker],
          );
        });
        const approve = (change: { versionId: string } | { bindingId: string }) =>
          withTenantGucTransaction(pool, checkerA, (c) =>
            decideBusinessRuleChange(c, 'approve', change),
          );
        const propose = (input: Partial<Parameters<typeof publishBusinessRule>[1]> = {}) =>
          inA((c) =>
            publishBusinessRule(c, {
              setKey: 'order.limit',
              factsSchema: SCHEMA,
              ruleAst: LIMIT,
              effect: 'deny',
              rationale: 'orders under 3000 from A-rated customers are denied (test)',
              ...input,
            }),
          );
        const publish = async (input: Partial<Parameters<typeof publishBusinessRule>[1]> = {}) => {
          const proposed = await propose(input);
          if (proposed.status !== 'pending_approval') return proposed;
          const decided = await approve({ versionId: proposed.versionId });
          expect(decided).toMatchObject({
            state: 'published',
            proposedBy: agent,
            decidedBy: checker,
          });
          return { ...proposed, status: decided.state };
        };
        const bindApproved = async (input: Parameters<typeof bindBusinessRule>[1]) => {
          const proposed = await inA((c) => bindBusinessRule(c, input));
          expect(proposed).toMatchObject({ supersededBindingIds: [] });
          if (proposed.approval === 'approved') return proposed;
          const decided = await approve({ bindingId: proposed.bindingId });
          expect(decided).toMatchObject({ state: 'approved', decidedBy: checker });
          return { ...proposed, supersededBindingIds: decided.supersededBindingIds };
        };

        // --- 1. Publish-time type rejection: nothing is persisted. ---
        const bad: Array<[string, unknown]> = [
          [
            'unknown field',
            { kind: 'predicate', when: { op: 'eq', field: 'order.nope', value: 1 } },
          ],
          [
            'type mismatch',
            { kind: 'predicate', when: { op: 'lt', field: 'order.amount_cents', value: '9' } },
          ],
          [
            'enum member',
            { kind: 'predicate', when: { op: 'eq', field: 'customer.rating', value: 'Z' } },
          ],
          [
            'ordered enum',
            { kind: 'predicate', when: { op: 'gt', field: 'customer.rating', value: 'A' } },
          ],
        ];
        for (const [, ast] of bad) {
          await expect(propose({ ruleAst: ast })).rejects.toMatchObject({
            code: 'validation_failed',
          });
        }
        let deep: unknown = { op: 'eq', field: 'customer.rating', value: 'A' };
        for (let i = 0; i < 12; i += 1) deep = { not: deep };
        await expect(propose({ ruleAst: { kind: 'predicate', when: deep } })).rejects.toMatchObject(
          {
            code: 'validation_failed',
          },
        );
        const none = await inA((c) =>
          c.query('SELECT count(*)::int AS n FROM core.business_rule_versions'),
        );
        expect(none.rows[0]?.n).toBe(0);

        // --- 2. Publish is versioned and idempotent; content is immutable. ---
        const v1 = await publish();
        expect(v1).toMatchObject({ version: 1, created: true, status: 'published' });
        expect(await publish()).toMatchObject({ version: 1, created: false, etag: v1.etag });
        const v2 = await publish({ rationale: 'second version of the limit rule (test)' });
        expect(v2).toMatchObject({ version: 2, created: true });
        expect(v2.etag).not.toBe(v1.etag);
        await expect(
          inA((c) =>
            c.query(
              `UPDATE core.business_rule_versions SET effect = 'allow' WHERE version_id = $1`,
              [v1.versionId],
            ),
          ),
        ).rejects.toThrow(/immutable/);

        // --- 3. Bind, replace within a scope, and live evaluation. ---
        const b1 = await bindApproved({ setKey: 'order.limit', version: 1, scopeLevel: 'tenant' });
        expect(b1).toMatchObject({ version: 1, created: true, supersededBindingIds: [] });
        const again = await inA((c) =>
          bindBusinessRule(c, { setKey: 'order.limit', version: 1, scopeLevel: 'tenant' }),
        );
        expect(again).toMatchObject({
          created: false,
          bindingId: b1.bindingId,
          approval: 'approved',
        });
        await expect(
          inA((c) =>
            bindBusinessRule(c, { setKey: 'order.limit', version: 9, scopeLevel: 'tenant' }),
          ),
        ).rejects.toMatchObject({ code: 'not_found' });
        const b2 = await bindApproved({ setKey: 'order.limit', scopeLevel: 'tenant' });
        expect(b2).toMatchObject({
          version: 2,
          created: true,
          supersededBindingIds: [b1.bindingId],
        });

        const evalA = (requestId: string, facts: Record<string, unknown>, extra: object = {}) =>
          inA((c) => evaluateBusinessRules(c, { requestId, facts, agentId: agent, ...extra }));
        const hit = await evalA('r-hit', {
          order: { amount_cents: 299999 },
          customer: { rating: 'A' },
        });
        expect(hit).toMatchObject({
          outcome: 'deny',
          winningRuleId: 'order.limit',
          winningScope: 'tenant',
        });
        const miss = await evalA('r-miss', {
          order: { amount_cents: 300000 },
          customer: { rating: 'A' },
        });
        expect(miss).toMatchObject({ outcome: 'allow', winningRuleId: null, matchedRules: [] });
        const repeat = await evalA('r-hit', {
          order: { amount_cents: 299999 },
          customer: { rating: 'A' },
        });
        expect(repeat).toEqual(hit);
        await expect(
          evalA('r-bad', { order: { amount_cents: '1' }, customer: { rating: 'A' } }),
        ).rejects.toMatchObject({ code: 'validation_failed' });

        // --- 4. Decision table across scopes; strongest gate wins. ---
        await publish({
          setKey: 'order.table',
          ruleAst: TABLE,
          effect: 'allow',
          rationale: 'table (test)',
        });
        await bindApproved({ setKey: 'order.table', scopeLevel: 'agent', scopeAgentId: agent });
        const tbl = await evalA('r-table', {
          order: { amount_cents: 2000000 },
          customer: { rating: 'B' },
        });
        expect(tbl.outcome).toBe('require_review');
        expect(tbl.winningRuleId).toBe('order.table');
        expect(tbl.matchedRules.find((m) => m.ruleId === 'order.table')?.rowIndex).toBe(1);
        const both = await evalA('r-both', {
          order: { amount_cents: 1 },
          customer: { rating: 'C' },
        });
        expect(both.outcome).toBe('deny');
        // An agent that is not bound sees only the tenant-scoped rule.
        const other = await inA((c) =>
          evaluateBusinessRules(c, {
            requestId: 'r-other',
            agentId: randomUUID(),
            facts: { order: { amount_cents: 2000000 }, customer: { rating: 'B' } },
          }),
        );
        expect(other.matchedRules).toEqual([]);

        // --- 5. ETag / If-None-Match 304 over the zero-WAL read path. ---
        const active = await readA((c) => getActiveBusinessRules(c, { agentId: agent }));
        if (active.notModified) throw new Error('expected a body');
        expect(active.rules.map((r) => `${r.scopeLevel}:${r.setKey}:v${r.version}`)).toEqual([
          'tenant:order.limit:v2',
          'agent:order.table:v1',
        ]);
        expect(active.ruleSets).toMatchObject([
          {
            decisionKey: 'order.limit',
            ruleSetId: 'order.limit',
            version: 2,
            scope: 'tenant',
            rules: [{ ruleId: 'order.limit', predicate: { op: 'all', args: LIMIT.when.all } }],
          },
          {
            decisionKey: 'order.table',
            scope: 'agent',
            rules: [
              {
                priority: 0,
                effect: 'deny',
                predicate: {
                  op: 'all',
                  args: [{ field: 'customer.rating', op: 'eq', value: 'C' }],
                },
              },
              {
                priority: 1,
                effect: 'require_review',
                predicate: {
                  op: 'all',
                  args: [{ field: 'order.amount_cents', op: 'gte', value: 1000000 }],
                },
              },
            ],
          },
        ]);
        expect(active.etag).toMatch(/^"[0-9a-f]{64}"$/);
        const cached = await readA((c) =>
          getActiveBusinessRules(c, { agentId: agent, ifNoneMatch: active.etag }),
        );
        expect(cached).toEqual({ notModified: true, etag: active.etag });
        expect(
          (
            await readA((c) =>
              getActiveBusinessRules(c, { agentId: agent, ifNoneMatch: `W/${active.etag}, "x"` }),
            )
          ).notModified,
        ).toBe(true);
        const stale = await readA((c) =>
          getActiveBusinessRules(c, { agentId: agent, ifNoneMatch: '"' + '0'.repeat(64) + '"' }),
        );
        expect(stale.notModified).toBe(false);
        expect(stale.etag).toBe(active.etag);
        // A new binding changes the ETag; tenant B is isolated by RLS.
        await publish({ setKey: 'order.extra', effect: 'allow', rationale: 'extra (test)' });
        await bindApproved({ setKey: 'order.extra', scopeLevel: 'tenant' });
        const changed = await readA((c) =>
          getActiveBusinessRules(c, { agentId: agent, ifNoneMatch: active.etag }),
        );
        expect(changed.notModified).toBe(false);
        expect(changed.etag).not.toBe(active.etag);
        const tenantB_rules = await withReadOnlyTenantGucTransaction(pool, ctxB, (c) =>
          getActiveBusinessRules(c, { agentId: agent }),
        );
        expect(tenantB_rules.notModified === false && tenantB_rules.rules).toEqual([]);

        // --- 6. Shadow effect = 'signal' trials emit fingerprinted core.signals, never gate. ---
        await publish({
          setKey: 'order.shadow',
          ruleAst: LIMIT,
          effect: 'signal',
          rationale: 'shadow trial of the limit (test)',
        });
        await bindApproved({ setKey: 'order.shadow', scopeLevel: 'tenant' });
        const facts = { order: { amount_cents: 10 }, customer: { rating: 'A' } };
        const fingerprint = { agentVersionId: 'av-1', modelId: 'model-x', promptDigest: 'pd-1' };
        const shadow = await evalA('r-shadow', facts, { fingerprint });
        expect(shadow.outcome).toBe('deny'); // live order.limit still gates
        expect(shadow.signals).toHaveLength(1);
        expect(shadow.signals[0]).toMatchObject({
          typeKey: 'policy.shadow_hit',
          ruleId: 'order.shadow',
          deduplicated: false,
        });
        const shadowOnly = await inA((c) =>
          evaluateBusinessRules(c, {
            requestId: 'r-shadow-only',
            setKey: 'order.shadow',
            facts,
            fingerprint,
          }),
        );
        expect(shadowOnly.outcome).toBe('allow');
        expect(shadowOnly.winningRuleId).toBeNull();
        expect(shadowOnly.signals).toHaveLength(1);
        const dup = await inA((c) =>
          evaluateBusinessRules(c, {
            requestId: 'r-shadow-only',
            setKey: 'order.shadow',
            facts,
            fingerprint,
          }),
        );
        expect(dup.signals[0]).toMatchObject({
          deduplicated: true,
          signalId: shadowOnly.signals[0]?.signalId,
        });
        const rows = await inA((c) =>
          c.query(
            `SELECT signal_type_key, rule_id, request_id, config_fingerprint, source_evidence, details
               FROM core.signals WHERE rule_id = 'order.shadow' AND request_id = 'r-shadow-only'`,
          ),
        );
        expect(rows.rows).toHaveLength(1);
        const row = rows.rows[0] as {
          signal_type_key: string;
          config_fingerprint: Record<string, string>;
          source_evidence: Record<string, unknown>;
          details: Record<string, unknown>;
        };
        expect(row.signal_type_key).toBe('policy.shadow_hit');
        expect(row.config_fingerprint).toMatchObject({
          agent_version_id: 'av-1',
          model_id: 'model-x',
          prompt_digest: 'pd-1',
        });
        expect(row.config_fingerprint['policy_set_digest']).toMatch(/^[0-9a-f]{64}$/);
        expect(row.config_fingerprint['hook_spec_digest']).toMatch(/^[0-9a-f]{64}$/);
        expect(row.details).toMatchObject({ mode: 'shadow' });
        expect(JSON.stringify(row.source_evidence)).not.toContain('299999');
        // A non-matching shadow evaluation emits nothing.
        const quiet = await inA((c) =>
          evaluateBusinessRules(c, {
            requestId: 'r-quiet',
            setKey: 'order.shadow',
            facts: { order: { amount_cents: 999999 }, customer: { rating: 'A' } },
          }),
        );
        expect(quiet).toMatchObject({ signals: [], matchedRules: [] });

        // --- 7. Walls cannot be weakened; dispatcher routes the four commands. ---
        await publish({
          setKey: 'order.wall',
          ruleAst: LIMIT,
          effect: 'deny',
          isWall: true,
          rationale: 'wall (test)',
        });
        await publish({
          setKey: 'order.wall',
          ruleAst: TABLE,
          effect: 'allow',
          isWall: false,
          rationale: 'weaker (test)',
        });
        await bindApproved({ setKey: 'order.wall', version: 1, scopeLevel: 'tenant' });
        await expect(
          inA((c) =>
            bindBusinessRule(c, { setKey: 'order.wall', version: 2, scopeLevel: 'tenant' }),
          ),
        ).rejects.toMatchObject({ code: 'permission_denied' });
        const dispatched = await inA((c) =>
          dispatchBusinessRuleCommand(c, 'businessRules.active', { agentId: agent }),
        );
        expect((dispatched as { notModified: boolean }).notModified).toBe(false);
        expect(
          dispatchBusinessRuleCommand({ query: async () => ({ rows: [] }) }, 'other', {}),
        ).toBeUndefined();

        // System rules need the platform scope.
        await expect(propose({ setKey: 'sys.rule', system: true })).rejects.toThrow();
      } finally {
        await seedPool.end();
        await pool.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 240_000);

  it('keeps every rule effective across the four-eyes upgrade and gates only new changes', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const name = `agentdb-bizrules-up-${randomUUID().slice(0, 8)}`;
    const before = await mkdtemp(join(tmpdir(), 'agentdb-four-eyes-'));
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await admin(sql);
      await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      // The corpus as it was before the four-eyes migration.
      await cp(join(repoRoot, 'migrations'), join(before, 'migrations'), { recursive: true });
      await rm(join(before, 'migrations/core/20261223000400__business_rule_second_approver.sql'));
      await runCoreMigrations(before, roleConfig('agentdb_migrator'), { mode: 'up' });

      const tenant = randomUUID();
      const publisher = randomUUID();
      const seed = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
      await seed.connect();
      let versionId = '';
      let bindingId = '';
      try {
        await seed.query(`SELECT set_config('agentdb.scope', 'platform', false)`);
        await seed.query(
          `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'up-a', 'Up A')`,
          [tenant],
        );
        await seed.query(
          `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, 'user', 'P')`,
          [publisher],
        );
        await seed.query(
          `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
           VALUES ($1, $2, 'governance.publish')`,
          [tenant, publisher],
        );
        // An installed tenant rule: published version, active binding, written the old way.
        const set = await seed.query<{ set_id: string }>(
          `INSERT INTO core.business_rule_sets (tenant_id, set_key, display_name)
           VALUES ($1, 'order.limit', 'Order limit') RETURNING set_id`,
          [tenant],
        );
        const version = await seed.query<{ version_id: string }>(
          `INSERT INTO core.business_rule_versions (set_id, tenant_id, version, facts_schema, rule_ast,
             effect, rationale, etag, content_sha256, published_by)
           VALUES ($1, $2, 1, $3::jsonb, $4::jsonb, 'deny', 'installed before four-eyes',
             repeat('a', 64), sha256('x'::bytea), $5) RETURNING version_id`,
          [set.rows[0]!.set_id, tenant, JSON.stringify(SCHEMA), JSON.stringify(LIMIT), publisher],
        );
        versionId = version.rows[0]!.version_id;
        const binding = await seed.query<{ binding_id: string }>(
          `INSERT INTO core.business_rule_bindings (tenant_id, version_id, scope_level, bound_by)
           VALUES ($1, $2, 'tenant', $3) RETURNING binding_id`,
          [tenant, versionId, publisher],
        );
        bindingId = binding.rows[0]!.binding_id;
      } finally {
        await seed.end();
      }

      const upgrade = await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), {
        mode: 'up',
      });
      expect(upgrade.applied.map((row) => row.identity)).toEqual([
        '20261223000400__business_rule_second_approver',
      ]);

      const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 2 });
      try {
        const ctx = { scope: 'tenant' as const, tenantId: tenant, principalId: publisher };
        const active = await withReadOnlyTenantGucTransaction(pool, ctx, (c) =>
          getActiveBusinessRules(c, {}),
        );
        if (active.notModified) throw new Error('expected a body');
        expect(active.rules.map((r) => [r.setKey, r.version, r.versionId, r.bindingId])).toEqual([
          ['order.limit', 1, versionId, bindingId],
        ]);
        const rows = await withTenantGucTransaction(pool, ctx, (c) =>
          c.query(
            `SELECT v.status, v.decided_by, b.approval, b.active, b.decided_by AS binding_decided_by
               FROM core.business_rule_bindings b JOIN core.business_rule_versions v USING (version_id)`,
          ),
        );
        expect(rows.rows).toEqual([
          {
            status: 'published',
            decided_by: null,
            approval: 'approved',
            active: true,
            binding_decided_by: null,
          },
        ]);
        // A change proposed after the upgrade waits for a checker; the installed rule stays.
        const proposed = await withTenantGucTransaction(pool, ctx, (c) =>
          publishBusinessRule(c, {
            setKey: 'order.limit',
            factsSchema: SCHEMA,
            ruleAst: TABLE,
            effect: 'allow',
            rationale: 'proposed after the upgrade',
          }),
        );
        expect(proposed).toMatchObject({ version: 2, status: 'pending_approval' });
        const after = await withReadOnlyTenantGucTransaction(pool, ctx, (c) =>
          getActiveBusinessRules(c, {}),
        );
        expect(after.etag).toBe(active.etag);
      } finally {
        await pool.end();
      }
    } finally {
      await rm(before, { recursive: true, force: true });
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 240_000);
});
