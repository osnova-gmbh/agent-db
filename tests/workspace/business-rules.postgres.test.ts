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
import {
  withReadOnlyTenantGucTransaction,
  withTenantGucTransaction,
} from '../../packages/database/src/signals.ts';
import {
  bindBusinessRule,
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
        const ctxA = { scope: 'tenant' as const, tenantId: tenantA, principalId: agent };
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
        });
        const publish = (input: Partial<Parameters<typeof publishBusinessRule>[1]> = {}) =>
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
          await expect(publish({ ruleAst: ast })).rejects.toMatchObject({
            code: 'validation_failed',
          });
        }
        let deep: unknown = { op: 'eq', field: 'customer.rating', value: 'A' };
        for (let i = 0; i < 12; i += 1) deep = { not: deep };
        await expect(publish({ ruleAst: { kind: 'predicate', when: deep } })).rejects.toMatchObject(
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
        expect(v1).toMatchObject({ version: 1, created: true });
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
        const b1 = await inA((c) =>
          bindBusinessRule(c, { setKey: 'order.limit', version: 1, scopeLevel: 'tenant' }),
        );
        expect(b1).toMatchObject({ version: 1, created: true, supersededBindingIds: [] });
        const again = await inA((c) =>
          bindBusinessRule(c, { setKey: 'order.limit', version: 1, scopeLevel: 'tenant' }),
        );
        expect(again).toMatchObject({ created: false, bindingId: b1.bindingId });
        await expect(
          inA((c) =>
            bindBusinessRule(c, { setKey: 'order.limit', version: 9, scopeLevel: 'tenant' }),
          ),
        ).rejects.toMatchObject({ code: 'not_found' });
        const b2 = await inA((c) =>
          bindBusinessRule(c, { setKey: 'order.limit', scopeLevel: 'tenant' }),
        );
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
        await inA((c) =>
          bindBusinessRule(c, { setKey: 'order.table', scopeLevel: 'agent', scopeAgentId: agent }),
        );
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
        await inA((c) => bindBusinessRule(c, { setKey: 'order.extra', scopeLevel: 'tenant' }));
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
        await inA((c) => bindBusinessRule(c, { setKey: 'order.shadow', scopeLevel: 'tenant' }));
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
        await inA((c) =>
          bindBusinessRule(c, { setKey: 'order.wall', version: 1, scopeLevel: 'tenant' }),
        );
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

        // --- 8. Review obligations publish, version, read back, and enforce reviewer eligibility. ---
        const reviewObligations = {
          review: {
            eligible: { capabilities: ['governance.review'] },
            exclude_actor: true,
          },
        };
        const bareReview = await publish({
          setKey: 'order.review',
          ruleAst: LIMIT,
          effect: 'require_review',
          rationale: 'initial empty obligations (test)',
        });
        expect(bareReview.version).toBe(1);
        expect(bareReview.obligations).toEqual({});
        const gatedReview = await publish({
          setKey: 'order.review',
          ruleAst: LIMIT,
          effect: 'require_review',
          obligations: reviewObligations,
          rationale: 'initial empty obligations (test)',
        });
        expect(gatedReview.version).toBe(2);
        expect(gatedReview.created).toBe(true);
        expect(gatedReview.obligations).toEqual(reviewObligations);
        expect(gatedReview.etag).not.toBe(bareReview.etag);
        const gatedReplay = await publish({
          setKey: 'order.review',
          ruleAst: LIMIT,
          effect: 'require_review',
          obligations: reviewObligations,
          rationale: 'initial empty obligations (test)',
        });
        expect(gatedReplay).toEqual({ ...gatedReview, created: false });
        await inA((c) =>
          bindBusinessRule(c, {
            setKey: 'order.review',
            version: gatedReview.version,
            scopeLevel: 'agent',
            scopeAgentId: agent,
          }),
        );
        const activeReview = await readA((c) =>
          getActiveBusinessRules(c, { setKey: 'order.review', agentId: agent }),
        );
        expect(activeReview.notModified).toBe(false);
        if (!activeReview.notModified) {
          expect(activeReview.rules).toHaveLength(1);
          expect(activeReview.rules[0]?.obligations).toEqual(reviewObligations);
        }
        await expect(
          publish({
            setKey: 'order.review',
            ruleAst: LIMIT,
            effect: 'require_review',
            obligations: { review: { eligible: { capabilities: [] } } },
            rationale: 'invalid obligations (test)',
          }),
        ).rejects.toMatchObject({ code: 'validation_failed' });

        // Enforce the published review obligation on a real governance decision:
        // viewer without governance.review is denied; reviewer with governance.review succeeds.
        const viewer = randomUUID();
        const reviewer = randomUUID();
        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (c) => {
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'user', 'Viewer'), ($2, 'user', 'Reviewer')`,
            [viewer, reviewer],
          );
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
             VALUES ($1, $2, 'governance.review')`,
            [tenantA, reviewer],
          );
        });
        const recorded = await inA((c) =>
          c.query<{ r: { decisionId: string; status: string } }>(
            `SELECT core.record_governance_decision($1::jsonb) AS r`,
            [
              JSON.stringify({
                requestId: 'req-review-obligation-1',
                ruleId: 'order.review',
                bindingScope: { agent, groups: [] },
              }),
            ],
          ),
        );
        const decisionId = recorded.rows[0]!.r.decisionId;
        expect(recorded.rows[0]!.r.status).toBe('pending');
        await expect(
          withTenantGucTransaction(
            pool,
            { scope: 'tenant', tenantId: tenantA, principalId: viewer },
            (c) =>
              c.query(`SELECT core.record_governance_decision($1::jsonb) AS r`, [
                JSON.stringify({ decisionId, humanResolution: { answer: 'approve' } }),
              ]),
          ),
        ).rejects.toThrow(/permission_denied/);
        const resolved = await withTenantGucTransaction(
          pool,
          { scope: 'tenant', tenantId: tenantA, principalId: reviewer },
          (c) =>
            c.query<{
              r: { decisionId: string; status: string; humanResolution: { answer: string } };
            }>(`SELECT core.record_governance_decision($1::jsonb) AS r`, [
              JSON.stringify({ decisionId, humanResolution: { answer: 'approve' } }),
            ]),
        );
        expect(resolved.rows[0]!.r).toMatchObject({
          decisionId,
          status: 'resolved',
          humanResolution: { answer: 'approve' },
        });

        // System rules need the platform scope.
        await expect(publish({ setKey: 'sys.rule', system: true })).rejects.toThrow();
      } finally {
        await seedPool.end();
        await pool.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 240_000);
});
