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
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';
import { readOnlyUnitOfWork } from '../../packages/database/src/unit-of-work.ts';
import {
  bindBusinessRule,
  dispatchBusinessRuleCommand,
  evaluateBusinessRules,
  getActiveBusinessRules,
  publishBusinessRule,
  recordShadowHits,
  type PublishBusinessRuleInput,
} from '../../packages/database/src/commands/business-rules.ts';

/**
 * Slice 3B: typed deterministic business rules (publish, bind, evaluate, active/ETag) against a
 * real PostgreSQL (zero Redis). Set AGENTDB_EXTERNAL_PG=1 to use an already running server on the test port.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_business_rules_pg17_do_not_print';
const testPort = process.env['AGENTDB_BUSINESS_RULES_TEST_PORT'] ?? '55449';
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

// Unique per run so a reused external server (system rows persist) stays isolated.
const SET_KEY = `invoice.limits.${randomUUID().slice(0, 8)}`;
const schema = {
  amount: { type: 'integer' },
  currency: { type: 'enum', values: ['EUR', 'USD'] },
};
const over = (n: number) => ({ op: 'gt', left: { fact: 'amount' }, right: { literal: n } });
function version(over_: Partial<PublishBusinessRuleInput> = {}): PublishBusinessRuleInput {
  return {
    setKey: SET_KEY,
    factsSchema: schema,
    ruleAst: over(100),
    effect: 'require_review',
    rationale: 'large invoices need review',
    ...over_,
  };
}

describe('PG typed business rules', () => {
  it('publishes immutable versions, binds with overrides and walls, evaluates read-only', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const name = `agentdb-bizrules-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await admin(sql);
      await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      pool.on('error', () => undefined);
      try {
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const agent = randomUUID();
        const user = randomUUID();
        const group = randomUUID();
        const ctxA = { scope: 'tenant' as const, tenantId: tenantA, principalId: agent };
        const ctxB = { scope: 'tenant' as const, tenantId: tenantB, principalId: agent };
        const platform = { scope: 'platform' as const };
        const inA = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withTenantGucTransaction(pool, ctxA, fn);
        const inB = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withTenantGucTransaction(pool, ctxB, fn);
        const inPlatform = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withTenantGucTransaction(pool, platform, fn);
        await inPlatform(async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name)
             VALUES ($1, $3, 'Biz A'), ($2, $4, 'Biz B')`,
            [tenantA, tenantB, `biz-a-${tenantA.slice(0, 8)}`, `biz-b-${tenantB.slice(0, 8)}`],
          );
        });
        const evalA = (facts: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
          readOnlyUnitOfWork(pool, ctxA, async (scope) => ({
            result: await evaluateBusinessRules(scope.client, { facts, ...extra }),
            xid: (
              await scope.client.query<{ xid: string | null }>(
                'SELECT txid_current_if_assigned()::text AS xid',
              )
            ).rows[0]?.xid,
          }));

        // --- 1. Publish: versions are immutable, identical content replays. ---
        const v1 = await inA((c) => publishBusinessRule(c, version()));
        expect(v1).toMatchObject({ version: 1, replayed: false, setKey: SET_KEY });
        expect(v1.etag).toMatch(/^[0-9a-f]{64}$/);
        const replay = await inA((c) => publishBusinessRule(c, version()));
        expect(replay).toMatchObject({ version: 1, replayed: true, versionId: v1.versionId });
        const v2 = await inA((c) =>
          publishBusinessRule(c, version({ ruleAst: over(1000), effect: 'deny' })),
        );
        expect(v2).toMatchObject({ version: 2, replayed: false });
        expect(v2.etag).not.toBe(v1.etag);
        // Same set key in another tenant is an independent set.
        const b1 = await inB((c) => publishBusinessRule(c, version()));
        expect(b1).toMatchObject({ version: 1, replayed: false });
        expect(b1.setId).not.toBe(v1.setId);
        // Ill-typed rules never reach the database.
        await expect(
          inA((c) =>
            publishBusinessRule(
              c,
              version({ ruleAst: { op: 'gt', left: { fact: 'currency' }, right: { literal: 1 } } }),
            ),
          ),
        ).rejects.toMatchObject({ code: 'validation_failed' });
        // Content is immutable; only published -> retired moves, and DELETE is refused.
        await expect(
          inA((c) =>
            c.query(
              `UPDATE core.business_rule_versions SET effect = 'allow' WHERE version_id = $1`,
              [v1.versionId],
            ),
          ),
        ).rejects.toThrow(/immutable/);
        await expect(
          inA((c) =>
            c.query(`DELETE FROM core.business_rule_versions WHERE version_id = $1`, [
              v1.versionId,
            ]),
          ),
        ).rejects.toThrow(/permission denied|immutable/);

        // --- 2. Bind and evaluate; rebinding supersedes atomically and is idempotent. ---
        const bind1 = await inA((c) =>
          bindBusinessRule(c, { versionId: v1.versionId, scopeLevel: 'tenant' }),
        );
        expect(bind1).toMatchObject({ active: true, replaced: [], scopeLevel: 'tenant' });
        const again = await inA((c) =>
          bindBusinessRule(c, { versionId: v1.versionId, scopeLevel: 'tenant' }),
        );
        expect(again.bindingId).toBe(bind1.bindingId);
        const hit = await evalA({ amount: 500, currency: 'EUR' });
        expect(hit.result.outcome).toBe('require_review');
        expect(hit.result.decidedBy).toEqual({ setKey: SET_KEY, versionId: v1.versionId });
        expect(hit.xid ?? null).toBeNull(); // read-only: no transaction id allocated
        const miss = await evalA({ amount: 5, currency: 'EUR' });
        expect(miss.result.outcome).toBe('allow');
        expect(miss.result.items[0]?.matched).toBe(false);
        await expect(evalA({ currency: 'EUR' })).rejects.toMatchObject({
          code: 'validation_failed',
        });
        const etagV1 = (await inA((c) => getActiveBusinessRules(c, { setKey: SET_KEY }))).etag;
        const bind2 = await inA((c) =>
          bindBusinessRule(c, { versionId: v2.versionId, scopeLevel: 'tenant' }),
        );
        expect(bind2.replaced).toEqual([bind1.bindingId]);
        const active = await inA((c) => getActiveBusinessRules(c, { setKey: SET_KEY }));
        expect(active.items.map((i) => i.version)).toEqual([2]);
        expect(active.etag).not.toBe(etagV1);
        expect((await inA((c) => getActiveBusinessRules(c, { setKey: SET_KEY }))).etag).toBe(
          active.etag,
        );
        expect((await evalA({ amount: 500, currency: 'EUR' })).result.outcome).toBe('allow');
        expect((await evalA({ amount: 5000, currency: 'EUR' })).result.outcome).toBe('deny');

        // Tenants cannot see or bind each other's versions, and see no foreign bindings.
        await expect(
          inB((c) => bindBusinessRule(c, { versionId: v1.versionId, scopeLevel: 'tenant' })),
        ).rejects.toMatchObject({ code: 'not_found' });
        expect(
          (await inB((c) => getActiveBusinessRules(c, { setKey: SET_KEY }))).items,
        ).toHaveLength(0);

        // --- 3. Scope lattice: agent_user overrides tenant only for that agent/user/group. ---
        const strict = await inA((c) =>
          publishBusinessRule(c, version({ ruleAst: over(1), effect: 'require_decision' })),
        );
        await inA((c) =>
          bindBusinessRule(c, {
            versionId: strict.versionId,
            scopeLevel: 'agent_user',
            agentId: agent,
            userId: user,
          }),
        );
        const scoped = await evalA(
          { amount: 5, currency: 'USD' },
          { agentId: agent, userId: user },
        );
        expect(scoped.result.outcome).toBe('require_decision');
        const otherUser = await evalA(
          { amount: 5, currency: 'USD' },
          { agentId: agent, userId: randomUUID() },
        );
        expect(otherUser.result.outcome).toBe('allow');
        await inA((c) =>
          bindBusinessRule(c, {
            versionId: strict.versionId,
            scopeLevel: 'agent_group',
            groupId: group,
          }),
        );
        expect(
          (await evalA({ amount: 5, currency: 'USD' }, { groupIds: [group] })).result.outcome,
        ).toBe('require_decision');
        // Unbinding the override falls back to the tenant binding.
        const unbound = await inA((c) =>
          bindBusinessRule(c, {
            versionId: strict.versionId,
            scopeLevel: 'agent_user',
            agentId: agent,
            userId: user,
            active: false,
          }),
        );
        expect(unbound.active).toBe(false);
        expect(
          (await evalA({ amount: 5, currency: 'USD' }, { agentId: agent, userId: user })).result
            .outcome,
        ).toBe('allow');

        // --- 4. System walls: platform-published, visible to tenants, never overridable. ---
        const wall = await inPlatform((c) =>
          publishBusinessRule(
            c,
            version({
              setKey: SET_KEY,
              ruleAst: over(1_000_000),
              effect: 'deny',
              isWall: true,
              system: true,
              rationale: 'hard platform ceiling',
            }),
          ),
        );
        expect(wall.isWall).toBe(true);
        await inPlatform((c) =>
          bindBusinessRule(c, { versionId: wall.versionId, scopeLevel: 'system' }),
        );
        const walled = await evalA({ amount: 2_000_000, currency: 'EUR' });
        expect(walled.result.outcome).toBe('deny');
        expect(walled.result.items.some((i) => i.isWall && i.scopeLevel === 'system')).toBe(true);
        await expect(
          inA((c) => bindBusinessRule(c, { versionId: wall.versionId, scopeLevel: 'tenant' })),
        ).resolves.toMatchObject({ active: true }); // tenants may bind the wall too
        await expect(
          inPlatform((c) =>
            bindBusinessRule(c, { versionId: wall.versionId, scopeLevel: 'system', active: false }),
          ),
        ).rejects.toMatchObject({ code: 'invalid_transition' });
        await expect(
          inPlatform((c) =>
            c.query(
              `UPDATE core.business_rule_versions SET status = 'retired' WHERE version_id = $1`,
              [wall.versionId],
            ),
          ),
        ).rejects.toThrow(/wall versions cannot retire/);
        // A tenant cannot publish or bind in the system namespace.
        await expect(
          inA((c) => publishBusinessRule(c, version({ setKey: 'sys.forbidden', system: true }))),
        ).rejects.toThrow();
        await expect(
          inA((c) => bindBusinessRule(c, { versionId: v1.versionId, scopeLevel: 'system' })),
        ).rejects.toThrow();

        // --- 5a. Shadow effect = 'signal' trials (ported from #422): never gate; the read-only
        // evaluation lists them, and the write path emits one fingerprinted, deduplicated
        // policy.shadow_hit governance signal per (request, rule version). ---
        const SHADOW_KEY = `${SET_KEY}.shadow`;
        const shadowV = await inA((c) =>
          publishBusinessRule(
            c,
            version({
              setKey: SHADOW_KEY,
              ruleAst: over(250_000),
              effect: 'signal',
              rationale: 'shadow trial of a lower limit (test)',
            }),
          ),
        );
        await inA((c) =>
          bindBusinessRule(c, { versionId: shadowV.versionId, scopeLevel: 'tenant' }),
        );
        const shadowFacts = { amount: 299_999, currency: 'EUR' };
        const shadowRead = await evalA(shadowFacts, { setKey: SHADOW_KEY });
        expect(shadowRead.result.outcome).toBe('allow');
        expect(shadowRead.result.decidedBy).toBeNull();
        expect(shadowRead.result.signals).toEqual([
          { setKey: SHADOW_KEY, versionId: shadowV.versionId },
        ]);
        expect(shadowRead.xid ?? null).toBeNull();
        const requestId = `r-shadow-${randomUUID()}`;
        const recorded = await inA((c) =>
          recordShadowHits(c, { requestId, setKey: SHADOW_KEY, facts: shadowFacts }),
        );
        expect(recorded.outcome).toBe('allow');
        expect(recorded.etag).toBe(shadowRead.result.etag);
        expect(recorded.signals).toHaveLength(1);
        expect(recorded.signals[0]).toMatchObject({
          setKey: SHADOW_KEY,
          versionId: shadowV.versionId,
          typeKey: 'policy.shadow_hit',
          ruleId: SHADOW_KEY,
          deduplicated: false,
        });
        const dup = await inA((c) =>
          recordShadowHits(c, { requestId, setKey: SHADOW_KEY, facts: shadowFacts }),
        );
        expect(dup.signals[0]).toMatchObject({
          deduplicated: true,
          signalId: recorded.signals[0]?.signalId,
        });
        const signalRows = await inA((c) =>
          c.query<{
            signal_type_key: string;
            config_fingerprint: Record<string, string>;
            source_evidence: Record<string, unknown>;
            details: Record<string, unknown>;
          }>(
            `SELECT signal_type_key, config_fingerprint, source_evidence, details
               FROM core.signals WHERE rule_id = $1 AND request_id = $2`,
            [SHADOW_KEY, requestId],
          ),
        );
        expect(signalRows.rows).toHaveLength(1);
        const signalRow = signalRows.rows[0]!;
        expect(signalRow.signal_type_key).toBe('policy.shadow_hit');
        expect(signalRow.config_fingerprint['policy_set_digest']).toBe(recorded.etag);
        expect(signalRow.config_fingerprint['hook_spec_digest']).toMatch(/^[0-9a-f]{64}$/);
        expect(signalRow.details).toMatchObject({ mode: 'shadow', versionId: shadowV.versionId });
        expect(JSON.stringify(signalRow.source_evidence)).not.toContain('299999');
        // Another tenant cannot see the signal; a non-matching evaluation emits nothing.
        expect(
          (
            await inB((c) =>
              c.query('SELECT 1 FROM core.signals WHERE request_id = $1', [requestId]),
            )
          ).rows,
        ).toHaveLength(0);
        const quiet = await inA((c) =>
          recordShadowHits(c, {
            requestId: `${requestId}-quiet`,
            setKey: SHADOW_KEY,
            facts: { amount: 5, currency: 'EUR' },
          }),
        );
        expect(quiet.signals).toEqual([]);
        await expect(
          inA((c) =>
            recordShadowHits(c, { requestId: '', setKey: SHADOW_KEY, facts: shadowFacts }),
          ),
        ).rejects.toMatchObject({ code: 'validation_failed' });

        // --- 5. Command dispatcher used by the HTTP layer. ---
        const viaDispatch = (await inA(
          (c) =>
            dispatchBusinessRuleCommand(c, 'business_rules.publish', {
              ...version({ setKey: 'dispatch.check' }),
              idempotencyKey: 'k-1',
            }) as Promise<{ version: number }>,
        )) as { version: number };
        expect(viaDispatch.version).toBe(1);
        expect(dispatchBusinessRuleCommand({} as never, 'business_rules.nope', {})).toBeUndefined();
      } finally {
        await pool.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
