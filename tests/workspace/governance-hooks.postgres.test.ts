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
import {
  GOVERNANCE_HOOK_NAMES,
  createGovernanceRule,
  dispatchGovernanceHookCommand,
  evaluateGovernanceHook,
  recordGovernanceDecision,
  scanGovernanceAblation,
  type GovernanceHookCommandInput,
  type GovernanceRuleInput,
} from '../../packages/database/src/commands/governance-hooks.ts';
import {
  parseGovernanceDecisionRequest,
  parseGovernanceHookRequest,
} from '../../packages/contracts/src/governance-hooks.ts';

/**
 * Slice 3A: six lifecycle hooks, dual-effect signal obligations, adaptive audit sampling,
 * ablation immunity for walls, and hierarchical token/EUR budget caps against a real PostgreSQL
 * (zero Redis). Set AGENTDB_EXTERNAL_PG=1 to use an already running server on the test port.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_governance_hooks_pg17_do_not_print';
const testPort = process.env['AGENTDB_GOVHOOKS_TEST_PORT'] ?? '55448';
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

describe('governance hook contracts', () => {
  it('parses hook and decision requests and rejects unknown shapes', () => {
    expect(
      parseGovernanceHookRequest('pre-llm', { requestId: 'r1', usage: { tokens: 5 } }).hook,
    ).toBe('pre-llm');
    expect(() => parseGovernanceHookRequest('pre-tool', { requestId: 'r1', usage: {} })).toThrow(
      'validation_failed',
    );
    expect(() => parseGovernanceHookRequest('pre-tool', { requestId: 'r1', extra: 1 })).toThrow();
    expect(() => parseGovernanceHookRequest('mid-agent', { requestId: 'r1' })).toThrow();
    expect(() => parseGovernanceDecisionRequest({ predictedAnswer: 1 })).toThrow();
    expect(() =>
      parseGovernanceDecisionRequest({
        requestId: 'r',
        ruleId: 'rule-a',
        signatureAlg: 'RS256',
        signatureHex: 'aa',
      }),
    ).toThrow();
    expect(
      parseGovernanceDecisionRequest({
        requestId: 'r',
        ruleId: 'rule-a',
        humanResolution: { answer: 'approve' },
      }).requestId,
    ).toBe('r');
    // A business rule set is named bare or as hook receipts name it, and in no other form.
    expect(
      parseGovernanceDecisionRequest({ requestId: 'r', ruleId: 'rule_set:order.limit' }).ruleId,
    ).toBe('rule_set:order.limit');
    for (const ruleId of ['rules:order.limit', 'rule_set:', 'rule_set:Order', 'a'.repeat(129)])
      expect(() => parseGovernanceDecisionRequest({ requestId: 'r', ruleId })).toThrow();
  });
});

describe('PG lifecycle governance hooks', () => {
  it('evaluates six hooks, dual-effect signals, audit sampling, ablation and budgets', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const name = `agentdb-govhooks-${randomUUID().slice(0, 8)}`;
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
        const agent2 = randomUUID();
        const agent3 = randomUUID();
        const agent4 = randomUUID();
        const user = randomUUID();
        const group = randomUUID();
        const ctxA = {
          scope: 'tenant' as const,
          tenantId: tenantA,
          principalId: agent,
          groupIds: [group],
        };
        const ctxB = { scope: 'tenant' as const, tenantId: tenantB, principalId: agent };
        const platform = { scope: 'platform' as const };
        const inA = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withTenantGucTransaction(pool, ctxA, fn);
        // Human resolutions come from a principal outside the decision's actors (H2).
        const reviewer = randomUUID();
        const inReviewer = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withTenantGucTransaction(pool, { ...ctxA, principalId: reviewer }, fn);
        const hook = (
          h: string,
          input: GovernanceHookCommandInput,
          ctx: typeof ctxA | typeof ctxB = ctxA,
        ) => withTenantGucTransaction(pool, ctx, (c) => evaluateGovernanceHook(c, h, input));
        const rule = (r: GovernanceRuleInput) => inA((c) => createGovernanceRule(c, r));
        const signalsFor = (requestId: string) =>
          inA(async (c) => {
            const res = await c.query(
              `SELECT signal_type_key, rule_id, request_id, config_fingerprint, status
                 FROM core.signals WHERE request_id = $1 ORDER BY signal_type_key, rule_id`,
              [requestId],
            );
            return res.rows as Array<{
              signal_type_key: string;
              rule_id: string | null;
              request_id: string;
              config_fingerprint: Record<string, string>;
            }>;
          });

        await withTenantGucTransaction(seedPool, platform, async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name)
             VALUES ($1, 'gov-a', 'Gov A'), ($2, 'gov-b', 'Gov B')`,
            [tenantA, tenantB],
          );
          // Publishing in either plane needs governance.publish (CONTEXT 3.3).
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'agent', 'Publisher'), ($2, 'user', 'Reviewer')`,
            [agent, reviewer],
          );
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
             VALUES ($1, $3, 'governance.publish'), ($2, $3, 'governance.publish')`,
            [tenantA, tenantB, agent],
          );
        });

        // --- 1. All six hooks, cumulative lattice and primary gate precedence. ---
        await rule({
          ruleId: 'tenant.allow-all',
          scopeLevel: 'tenant',
          hookPoints: [...GOVERNANCE_HOOK_NAMES],
          match: { tool: 'shell' },
          effect: 'allow',
          rationale: 'baseline allow',
        });
        await rule({
          ruleId: 'group.review-shell',
          scopeLevel: 'agent_group',
          scopeGroupId: group,
          hookPoints: [...GOVERNANCE_HOOK_NAMES],
          match: { tool: 'shell' },
          effect: 'require_review',
          rationale: 'group requires review',
        });
        await rule({
          ruleId: 'agent.decide-shell',
          scopeLevel: 'agent',
          scopeAgentId: agent,
          hookPoints: [...GOVERNANCE_HOOK_NAMES],
          match: { tool: ['shell', 'git'] },
          effect: 'decide_and_report',
          rationale: 'agent decides and reports',
        });
        await rule({
          ruleId: 'user.deny-rm',
          scopeLevel: 'agent_user',
          scopeAgentId: agent,
          scopeUserId: user,
          hookPoints: ['pre-tool'],
          match: { tool: 'shell', cmd: 'rm' },
          effect: 'deny',
          rationale: 'user-level deny',
          isWall: true,
        });
        for (const h of GOVERNANCE_HOOK_NAMES) {
          const res = await hook(h, {
            requestId: `req-${h}`,
            agentId: agent,
            userId: user,
            groupIds: [group],
            facts: { tool: 'shell' },
          });
          expect(res.hook).toBe(h);
          expect(res.matchedRules.map((m) => m.ruleId).sort()).toEqual(
            h === 'pre-tool'
              ? ['agent.decide-shell', 'group.review-shell', 'tenant.allow-all'].sort()
              : ['agent.decide-shell', 'group.review-shell', 'tenant.allow-all'].sort(),
          );
          expect(res.outcome).toBe('require_review');
          expect(res.winningRuleId).toBe('group.review-shell');
        }
        const denied = await hook('pre-tool', {
          requestId: 'req-deny',
          agentId: agent,
          userId: user,
          groupIds: [group],
          facts: { tool: 'shell', cmd: 'rm' },
        });
        expect(denied.outcome).toBe('deny');
        expect(denied.winningRuleId).toBe('user.deny-rm');
        expect(denied.winningScope).toBe('agent_user');
        // Other user / no group: only the tenant allow applies (agent rule still matches by agent).
        const other = await hook('pre-tool', {
          requestId: 'req-other',
          agentId: agent,
          userId: randomUUID(),
          facts: { tool: 'shell', cmd: 'rm' },
        });
        expect(other.outcome).toBe('decide_and_report');
        // Tenant isolation: tenant B sees none of tenant A's rules.
        const isolated = await hook(
          'pre-tool',
          { requestId: 'req-b', facts: { tool: 'shell' } },
          ctxB,
        );
        expect(isolated.outcome).toBe('allow');
        expect(isolated.matchedRules).toHaveLength(0);
        // Route-facing dispatcher.
        const dispatched = await inA(
          (c) =>
            dispatchGovernanceHookCommand(c, 'governance.hook.post-tool', {
              requestId: 'req-dispatch',
              agentId: agent,
              groupIds: [group],
              facts: { tool: 'shell' },
            }) as Promise<{ outcome: string }>,
        );
        expect(dispatched.outcome).toBe('require_review');
        expect(
          dispatchGovernanceHookCommand({} as never, 'governance.hook.mid', {}),
        ).toBeUndefined();
        // Wall immunity is a database constraint; walls cannot be demoted or retired.
        await expect(
          rule({
            ruleId: 'wall.expiring',
            scopeLevel: 'tenant',
            hookPoints: ['pre-tool'],
            effect: 'deny',
            rationale: 'bad',
            isWall: true,
            expiresAt: '2030-01-01T00:00:00Z',
          }),
        ).rejects.toThrow();
        await expect(
          inA((c) =>
            c.query(
              `UPDATE core.governance_rules SET status = 'retired' WHERE rule_id = 'user.deny-rm'`,
            ),
          ),
        ).rejects.toThrow(/immutable/);

        // --- 2. Dual effect: signal obligations alongside allow, trial shadow hits. ---
        await rule({
          ruleId: 'tenant.signal-only',
          scopeLevel: 'tenant',
          hookPoints: ['post-tool'],
          match: { tool: 'lint' },
          effect: 'signal',
          rationale: 'always report lint',
          emitSignals: [
            {
              typeKey: 'coding.hook_feedback',
              severity: 'medium',
              consumerPlanes: ['coding_agent'],
            },
            {
              typeKey: 'module.contract_violation',
              severity: 'high',
              consumerPlanes: ['coding_agent', 'controller'],
            },
          ],
        });
        await rule({
          ruleId: 'tenant.trial-deny',
          scopeLevel: 'tenant',
          hookPoints: ['post-tool'],
          match: { tool: 'lint' },
          effect: 'deny',
          status: 'trial',
          rationale: 'would deny lint',
        });
        const fp = {
          agentVersionId: randomUUID(),
          modelId: 'model-1',
          promptDigest: 'a'.repeat(64),
        };
        const sig1 = await hook('post-tool', {
          requestId: 'req-sig',
          agentId: agent,
          facts: { tool: 'lint' },
          fingerprint: fp,
        });
        expect(sig1.outcome).toBe('allow');
        expect(sig1.signals.map((s) => s.typeKey).sort()).toEqual([
          'coding.hook_feedback',
          'module.contract_violation',
          'policy.shadow_hit',
        ]);
        expect(sig1.signals.every((s) => !s.deduplicated)).toBe(true);
        const rows = await signalsFor('req-sig');
        expect(rows.map((r) => r.signal_type_key)).toEqual([
          'coding.hook_feedback',
          'module.contract_violation',
          'policy.shadow_hit',
        ]);
        expect(rows.find((r) => r.signal_type_key === 'policy.shadow_hit')?.rule_id).toBe(
          'tenant.trial-deny',
        );
        for (const r of rows) {
          expect(r.request_id).toBe('req-sig');
          expect(r.config_fingerprint['model_id']).toBe('model-1');
          expect(r.config_fingerprint['agent_version_id']).toBe(fp.agentVersionId);
          expect(r.config_fingerprint['prompt_digest']).toBe(fp.promptDigest);
          expect(r.config_fingerprint['policy_set_digest']).toMatch(/^[0-9a-f]{64}$/);
          expect(r.config_fingerprint['hook_spec_digest']).toMatch(/^[0-9a-f]{64}$/);
        }
        const replay = await hook('post-tool', {
          requestId: 'req-sig',
          agentId: agent,
          facts: { tool: 'lint' },
          fingerprint: fp,
        });
        expect(replay.signals.every((s) => s.deduplicated)).toBe(true);
        expect(await signalsFor('req-sig')).toHaveLength(3);
        const hits = await inA((c) =>
          c.query(
            `SELECT hit_count::int AS n, last_hit_at FROM core.governance_rules WHERE rule_id = 'tenant.signal-only'`,
          ),
        );
        expect(hits.rows[0]?.['n']).toBe(2);
        expect(hits.rows[0]?.['last_hit_at']).not.toBeNull();

        // --- 3. Adaptive audit sampling. ---
        await rule({
          ruleId: 'tenant.silent',
          scopeLevel: 'tenant',
          hookPoints: ['post-agent'],
          match: { kind: 'silent' },
          effect: 'decide_and_report',
          rationale: 'silent decision',
        });
        await withTenantGucTransaction(seedPool, ctxA, (c) =>
          c.query(
            `INSERT INTO core.governance_audit_state (tenant_id, rule_id, sample_rate_ppm, min_rate_ppm)
             VALUES ($1, 'tenant.silent', 0, 0)`,
            [tenantA],
          ),
        );
        const quiet = await hook('post-agent', { requestId: 'aud-0', facts: { kind: 'silent' } });
        expect(quiet.decisions[0]?.auditSampled).toBe(false);
        expect(quiet.signals.some((s) => s.typeKey === 'decision.audit_sample')).toBe(false);
        await withTenantGucTransaction(seedPool, ctxA, (c) =>
          c.query(
            `UPDATE core.governance_audit_state SET sample_rate_ppm = 600000 WHERE rule_id = 'tenant.silent'`,
          ),
        );
        // Find requests deterministically sampled/unsampled at 60% to prove hash-based switching.
        const sampledIds: string[] = [];
        let skipped = 0;
        for (let i = 0; i < 40 && sampledIds.length < 12; i++) {
          const res = await hook('post-agent', {
            requestId: `aud-${i + 1}`,
            facts: { kind: 'silent' },
          });
          if (res.decisions[0]?.auditSampled) {
            sampledIds.push(`aud-${i + 1}`);
            expect(res.signals.some((s) => s.typeKey === 'decision.audit_sample')).toBe(true);
          } else skipped++;
        }
        expect(sampledIds.length).toBeGreaterThanOrEqual(12);
        expect(skipped).toBeGreaterThan(0);
        // Audit miss: predicted approve, human reject -> rate doubles (capped at 100%).
        const miss = await inReviewer((c) =>
          recordGovernanceDecision(c, {
            requestId: sampledIds[0]!,
            ruleId: 'tenant.silent',
            predictedAnswer: 'approve',
            predictedConfidence: 0.91,
            verdictReceipt: { engines: ['a', 'b'], verdict: 'approve' },
            humanResolution: { answer: 'reject' },
          }),
        );
        expect(miss.auditMiss).toBe(true);
        expect(miss.sampleRatePpm).toBe(1_000_000);
        expect(miss.humanResolution).toEqual({ answer: 'reject' });
        // A later read by decisionId alone returns the stored resolution (the continuation's
        // view); it changes nothing and emits no signal.
        const reread = await inA((c) =>
          recordGovernanceDecision(c, { decisionId: miss.decisionId }),
        );
        expect(reread).toMatchObject({
          decisionId: miss.decisionId,
          status: 'resolved',
          humanResolution: { answer: 'reject' },
          signals: [],
        });
        expect(typeof reread.resolvedAt).toBe('string');
        expect(Date.parse(reread.resolvedAt!)).not.toBeNaN();
        expect(miss.signals.map((s) => s.typeKey).sort()).toEqual([
          'decision.audit_sample',
          'decision.calibration',
        ]);
        // Now every silent decision is sampled; 10 clean resolutions lighten the rate by half.
        for (let i = 0; i < 10; i++) {
          const id = `clean-${i}`;
          const res = await hook('post-agent', { requestId: id, facts: { kind: 'silent' } });
          expect(res.decisions[0]?.auditSampled).toBe(true);
          const done = await inReviewer((c) =>
            recordGovernanceDecision(c, {
              requestId: id,
              ruleId: 'tenant.silent',
              predictedAnswer: 'approve',
              humanResolution: { answer: 'approve' },
            }),
          );
          expect(done.auditMiss).toBe(false);
        }
        const state = await inA((c) =>
          c.query(
            `SELECT sample_rate_ppm, miss_count, clean_streak FROM core.governance_audit_state WHERE rule_id = 'tenant.silent'`,
          ),
        );
        expect(state.rows[0]).toMatchObject({
          sample_rate_ppm: 500000,
          miss_count: 1,
          clean_streak: 0,
        });
        // Resolved decisions are final; verdict receipts require an ML-DSA algorithm.
        await expect(
          inA((c) =>
            recordGovernanceDecision(c, {
              requestId: 'clean-0',
              ruleId: 'tenant.silent',
              humanResolution: { answer: 'x' },
            }),
          ),
        ).rejects.toMatchObject({ code: 'invalid_transition' });
        await expect(
          inA((c) =>
            c.query(
              `UPDATE core.governance_decisions SET signature = '\\x00', signature_alg = 'RS256' WHERE request_id = 'clean-1'`,
            ),
          ),
        ).rejects.toThrow();
        // A decision without a hook receipt names an active gating rule; a signal rule is none.
        await expect(
          inA((c) =>
            recordGovernanceDecision(c, {
              requestId: 'req-sig-decision',
              ruleId: 'tenant.signal-only',
            }),
          ),
        ).rejects.toMatchObject({ code: 'not_found' });
        await rule({
          ruleId: 'tenant.signed-decision',
          scopeLevel: 'tenant',
          hookPoints: ['post-agent'],
          match: { kind: 'signed' },
          effect: 'require_decision',
          rationale: 'signed decision',
        });
        const receipt = await inA((c) =>
          recordGovernanceDecision(c, {
            requestId: 'req-sig-decision',
            ruleId: 'tenant.signed-decision',
            predictedAnswer: 'ok',
            predictedConfidence: 0.5,
            signatureAlg: 'ML-DSA-65',
            signatureHex: 'ab'.repeat(8),
          }),
        );
        expect(receipt.status).toBe('pending');
        expect(receipt.humanResolution).toBeNull();
        expect(receipt.resolvedAt).toBeNull();

        // --- 4. Expiry / unused ablation with wall immunity. ---
        await rule({
          ruleId: 'tenant.expired',
          scopeLevel: 'tenant',
          hookPoints: ['pre-agent'],
          effect: 'deny',
          match: { never: true },
          rationale: 'temporary rule',
          expiresAt: '2020-01-01T00:00:00Z',
        });
        await rule({
          ruleId: 'tenant.model-bound',
          scopeLevel: 'tenant',
          hookPoints: ['pre-agent'],
          effect: 'allow',
          match: { never: true },
          rationale: 'tuned to a model',
          ablateOnModelChange: true,
          createdModelId: 'model-old',
        });
        await rule({
          ruleId: 'tenant.idle',
          scopeLevel: 'tenant',
          hookPoints: ['pre-agent'],
          effect: 'allow',
          match: { never: true },
          rationale: 'never used',
          ablationIdleDays: 7,
        });
        await rule({
          ruleId: 'wall.idle',
          scopeLevel: 'tenant',
          hookPoints: ['pre-agent'],
          effect: 'deny',
          match: { never: true },
          rationale: 'security wall',
          isWall: true,
          ablationIdleDays: 7,
        });
        await inA((c) =>
          c.query(`UPDATE core.governance_rules SET created_at = clock_timestamp() - interval '90 days'
                    WHERE rule_id IN ('tenant.idle', 'wall.idle')`),
        );
        const pre = await hook('pre-agent', {
          requestId: 'req-ablate',
          agentId: agent,
          fingerprint: { modelId: 'model-new' },
        });
        expect(pre.outcome).toBe('allow');
        const ablations = pre.signals.filter((s) => s.typeKey === 'policy.ablation_candidate');
        const byRule = Object.fromEntries(ablations.map((s) => [s.ruleId, s.reason]));
        expect(byRule['tenant.expired']).toBe('expired');
        expect(byRule['tenant.model-bound']).toBe('model_changed');
        expect(byRule['tenant.idle']).toBe('unused');
        expect(byRule['wall.idle']).toBeUndefined();
        expect(byRule['user.deny-rm']).toBeUndefined();
        const again = await inA((c) =>
          scanGovernanceAblation(c, { requestId: 'req-ablate-2', modelId: 'model-new' }),
        );
        expect(again.every((s) => s.deduplicated)).toBe(true);

        // --- 5. System rule visible to tenants; hit accounting only. ---
        await withTenantGucTransaction(pool, platform, (c) =>
          createGovernanceRule(c, {
            ruleId: 'system.deny-exfil',
            scopeLevel: 'system',
            hookPoints: ['pre-tool'],
            match: { tool: 'exfil' },
            effect: 'deny',
            rationale: 'system wall',
            isWall: true,
          }),
        );
        const sys = await hook('pre-tool', { requestId: 'req-sys', facts: { tool: 'exfil' } });
        expect(sys.outcome).toBe('deny');
        expect(sys.winningScope).toBe('system');
        const sysB = await hook(
          'pre-tool',
          { requestId: 'req-sys-b', facts: { tool: 'exfil' } },
          ctxB,
        );
        expect(sysB.outcome).toBe('deny');
        await expect(
          inA((c) =>
            c.query(
              `UPDATE core.governance_rules SET rationale = 'x' WHERE rule_id = 'system.deny-exfil'`,
            ),
          ),
        ).rejects.toThrow(/platform scope/);
        const sysHits = await inA((c) =>
          c.query(
            `SELECT hit_count::int AS n FROM core.governance_rules WHERE rule_id = 'system.deny-exfil'`,
          ),
        );
        expect(sysHits.rows[0]?.['n']).toBe(2);

        // --- 6. Hierarchical token & EUR budgets: agent, agent_group, tenant, system. ---
        // Keep tier assertions below the 10% elapsed forecast trigger at every UTC hour.
        const winStart = "clock_timestamp() - interval '1 hour'";
        const addCounter = (
          ctx: typeof ctxA | typeof platform,
          scopeType: string,
          tenant: string | null,
          scopeId: string | null,
          tokenLimit: number | null,
          costLimit: number | null,
          start = winStart,
          end = `${winStart} + interval '1 day'`,
        ) =>
          withTenantGucTransaction(seedPool, ctx, (c) =>
            c.query(
              `INSERT INTO core.usage_budget_counters
                 (scope_type, tenant_id, scope_id, window_kind, window_start, window_end, currency,
                  token_limit, cost_limit_micros)
               VALUES ($1, $2, $3, 'window', ${start}, ${end}, 'EUR', $4, $5)`,
              [scopeType, tenant, scopeId, tokenLimit, costLimit],
            ),
          );
        await addCounter(platform, 'system', null, null, 10_500, null);
        await addCounter(ctxA, 'tenant', tenantA, null, 10_000, 50_000_000);
        await addCounter(ctxA, 'agent_group', tenantA, group, 5_000, null);
        await addCounter(ctxA, 'agent', tenantA, agent, 1_000, 1_000_000);

        const llm = (
          id: string,
          agentId: string,
          tokens: number,
          cost = 0,
          groups: string[] = [group],
          ctx = ctxA,
        ) =>
          hook(
            'pre-llm',
            {
              requestId: id,
              agentId,
              groupIds: groups,
              usage: { currency: 'EUR', tokens, costMicros: cost },
            },
            ctx,
          );
        const tiers = (r: Awaited<ReturnType<typeof llm>>) =>
          r.signals.filter((s) => s.typeKey === 'budget.pacing_tight').length;

        // A reserve without a cost bound is denied under the tenant's and the agent's cost caps,
        // before any counter moves (Runtime proof r10); the system cap limits tokens only.
        const ledger = () =>
          inA((c) =>
            c.query(`SELECT counter_id, tokens_reserved::text, cost_reserved_micros::text
                       FROM core.usage_budget_counters ORDER BY counter_id`),
          );
        const untouched = (await ledger()).rows;
        const unpriced = await hook('pre-llm', {
          requestId: 'u1',
          agentId: agent,
          groupIds: [group],
          usage: { currency: 'EUR', tokens: 600 },
        });
        expect(unpriced).toMatchObject({
          outcome: 'deny',
          reason: 'cost_unbounded',
          winningRuleId: 'cost_unbounded',
          winningScope: 'tenant',
        });
        expect((await ledger()).rows).toEqual(untouched);
        // In tenant B no cost cap applies (the system counter limits tokens only).
        const unpricedB = await hook(
          'pre-llm',
          { requestId: 'u1b', agentId: agent4, usage: { currency: 'EUR', tokens: 1 } },
          ctxB,
        );
        expect(unpricedB).toMatchObject({ outcome: 'allow', reason: null });

        expect((await llm('b1', agent, 600)).outcome).toBe('allow'); // 60%
        const b2 = await llm('b2', agent, 150); // 75% -> tier 70
        expect(b2.outcome).toBe('allow');
        expect(tiers(b2)).toBe(1);
        expect(tiers(await llm('b2b', agent, 10))).toBe(0); // same tier: no re-emit
        const b3 = await llm('b3', agent, 100); // 86% -> tier 85
        expect(tiers(b3)).toBe(1);
        const b4 = await llm('b4', agent, 80); // 94% -> still 85... 94.0 < 95
        expect(tiers(b4)).toBe(0);
        const b5 = await llm('b5', agent, 10); // 95% -> tier 95
        expect(tiers(b5)).toBe(1);
        const tight = await inA((c) =>
          c.query(`SELECT details->>'tier' AS tier, severity FROM core.signals
                    WHERE signal_type_key = 'budget.pacing_tight' AND details->>'scopeType' = 'agent' ORDER BY details->>'tier'`),
        );
        expect(tight.rows.map((r) => r['tier'])).toEqual(['70', '85', '95']);
        // Hard cutoff at the agent cap; counters stay untouched by the rejected reservation.
        const before = await inA((c) =>
          c.query(
            `SELECT tokens_reserved::int AS n FROM core.usage_budget_counters WHERE scope_type = 'agent'`,
          ),
        );
        const cut = await llm('b6', agent, 100);
        expect(cut.outcome).toBe('deny');
        expect(cut.reason).toBe('budget_exceeded');
        expect(cut.winningRuleId).toBe('budget_exceeded');
        expect(cut.winningScope).toBe('agent');
        const after = await inA((c) =>
          c.query(
            `SELECT tokens_reserved::int AS n, (SELECT sum(tokens_reserved)::int FROM core.usage_budget_counters WHERE scope_type = 'tenant') AS t FROM core.usage_budget_counters WHERE scope_type = 'agent'`,
          ),
        );
        expect(after.rows[0]?.['n']).toBe(before.rows[0]?.['n']);
        expect(after.rows[0]?.['t']).toBe(950); // 600+150+10+100+80+10 = 950 reserved at tenant level
        // Group cap (5000): agent2 shares the group but has no agent counter.
        expect((await llm('g1', agent2, 4_000)).outcome).toBe('allow');
        const grp = await llm('g2', agent2, 100);
        expect(grp.outcome).toBe('deny');
        expect(grp.winningScope).toBe('agent_group');
        // Tenant cap (10000): agent3 outside the group.
        expect((await llm('t1', agent3, 5_000, 0, [])).outcome).toBe('allow');
        const ten = await llm('t2', agent3, 100, 0, []);
        expect(ten.outcome).toBe('deny');
        expect(ten.winningScope).toBe('tenant');
        // System cap (10500) is shared across tenants.
        const sysCut = await llm('s1', agent4, 600, 0, [], ctxB);
        expect(sysCut.outcome).toBe('deny');
        expect(sysCut.winningScope).toBe('system');
        // EUR cost cap on the agent counter (1 EUR = 1,000,000 micros).
        await withTenantGucTransaction(seedPool, ctxA, (c) =>
          c.query(
            `UPDATE core.usage_budget_counters SET token_limit = NULL WHERE scope_type = 'agent'`,
          ),
        );
        // The reservation a settle names below is stored under its enforcement point.
        const reservation = await hook('pre-llm', {
          requestId: 'c1',
          enforcementPoint: 'llm.call',
          agentId: agent,
          groupIds: [group],
          usage: { currency: 'EUR', tokens: 0, costMicros: 600_000 },
        });
        expect(reservation.outcome).toBe('allow');
        const eur = await llm('c2', agent, 0, 500_000);
        expect(eur.outcome).toBe('deny');
        expect(eur.reason).toBe('budget_exceeded');
        // PostLLM settles its own reservation into actual usage (O(1) counters). A settle that
        // names no reservation, an unstored one or one with other budget subjects is refused
        // and leaves every counter alone (#549 finding 2).
        const budgetRows = () =>
          inA((c) =>
            c.query(`SELECT scope_type, tokens_reserved::text, tokens_used::text,
                            cost_reserved_micros::text, cost_used_micros::text
                       FROM core.usage_budget_counters ORDER BY counter_id`),
          );
        const unsettled = (await budgetRows()).rows;
        const settleInput = {
          requestId: 'p1',
          enforcementPoint: 'llm.call',
          agentId: agent,
          groupIds: [group],
          usage: {
            currency: 'EUR' as const,
            tokens: 600,
            costMicros: 600_000,
            actualTokens: 450,
            actualCostMicros: 420_000,
          },
        };
        await expect(hook('post-llm', { ...settleInput, requestId: 'p0' })).rejects.toMatchObject({
          code: 'validation_failed',
        });
        await expect(
          hook('post-llm', { ...settleInput, requestId: 'p0', reservationRequestId: 'b1' }),
        ).rejects.toMatchObject({ code: 'not_found' });
        await expect(
          hook('post-llm', {
            ...settleInput,
            requestId: 'p0',
            agentId: agent2,
            reservationRequestId: 'c1',
          }),
        ).rejects.toMatchObject({ code: 'permission_denied' });
        expect((await budgetRows()).rows).toEqual(unsettled);
        const post = await hook('post-llm', { ...settleInput, reservationRequestId: 'c1' });
        expect(post.outcome).toBe('allow');
        const settled = await inA((c) =>
          c.query(`SELECT tokens_used::int AS u, cost_used_micros::int AS cu, cost_reserved_micros::int AS cr
                     FROM core.usage_budget_counters WHERE scope_type = 'agent'`),
        );
        expect(settled.rows[0]).toMatchObject({ u: 450, cu: 420_000, cr: 0 });
        // The settle released only what c1 reserved (no tokens), and it replays; a second
        // settle of the same reservation is refused.
        const afterSettle = (await budgetRows()).rows;
        expect(afterSettle.find((r) => r['scope_type'] === 'agent')?.['tokens_reserved']).toBe(
          unsettled.find((r) => r['scope_type'] === 'agent')?.['tokens_reserved'],
        );
        expect(
          await hook('post-llm', { ...settleInput, reservationRequestId: 'c1' }),
        ).toMatchObject({ replayed: true });
        await expect(
          hook('post-llm', { ...settleInput, requestId: 'p2', reservationRequestId: 'c1' }),
        ).rejects.toMatchObject({ code: 'invalid_transition' });
        expect((await budgetRows()).rows).toEqual(afterSettle);

        // Reset-forecast overshoot and pre-reset slack (raise shared caps first).
        await withTenantGucTransaction(seedPool, ctxA, (c) =>
          c.query(
            `UPDATE core.usage_budget_counters SET token_limit = 1000000 WHERE scope_type IN ('tenant', 'agent_group')`,
          ),
        );
        await withTenantGucTransaction(seedPool, platform, (c) =>
          c.query(
            `UPDATE core.usage_budget_counters SET token_limit = 1000000 WHERE scope_type = 'system'`,
          ),
        );
        await addCounter(
          ctxA,
          'agent',
          tenantA,
          agent4,
          1_000,
          null,
          `clock_timestamp() - interval '5 hours'`,
          `clock_timestamp() + interval '5 hours'`,
        );
        const fc = await llm('f1', agent4, 600, 0, [], ctxA);
        expect(fc.outcome).toBe('allow');
        const forecast = await inA((c) =>
          c.query(
            `SELECT 1 FROM core.signals WHERE request_id = 'f1' AND details->>'reason' = 'forecast_overshoot'`,
          ),
        );
        expect(forecast.rowCount).toBe(1);
        const agent5 = randomUUID();
        await addCounter(
          ctxA,
          'agent',
          tenantA,
          agent5,
          1_000,
          null,
          `clock_timestamp() - interval '19 hours'`,
          `clock_timestamp() + interval '1 hour'`,
        );
        await llm('sl1', agent5, 100, 0, [], ctxA);
        const slack = await inA((c) =>
          c.query(
            `SELECT 1 FROM core.signals WHERE request_id = 'sl1' AND signal_type_key = 'budget.pacing_slack'`,
          ),
        );
        expect(slack.rowCount).toBe(1);
        // ---- #552 re-check N1: a settle releases only on the counters its reservation holds.
        // USD has no counter yet, so tenant A's large reserve holds nothing. ----
        const systemUsd = async (start: string) =>
          String(
            (
              await withTenantGucTransaction(seedPool, platform, (c) =>
                c.query(
                  `INSERT INTO core.usage_budget_counters
                     (scope_type, window_kind, window_start, window_end, currency, token_limit)
                   VALUES ('system', 'window', ${start}, clock_timestamp() + interval '1 day',
                           'USD', 100000) RETURNING counter_id::text AS id`,
                ),
              )
            ).rows[0]!['id'],
          );
        const usdReserved = async (counterId: string) =>
          Number(
            (
              await withTenantGucTransaction(seedPool, platform, (c) =>
                c.query(
                  `SELECT tokens_reserved::text AS n FROM core.usage_budget_counters
                    WHERE counter_id = $1`,
                  [counterId],
                ),
              )
            ).rows[0]!['n'],
          );
        const usdCall = (
          h: 'pre-llm' | 'post-llm',
          requestId: string,
          usage: Record<string, number>,
          ctx: typeof ctxA = ctxA,
          extra: Partial<GovernanceHookCommandInput> = {},
        ) =>
          hook(
            h,
            {
              requestId,
              enforcementPoint: 'llm.call',
              agentId: ctx === ctxA ? agent : agent4,
              ...(ctx === ctxA ? { groupIds: [group] } : {}),
              usage: { currency: 'USD', ...usage },
              ...extra,
            },
            ctx,
          );
        const heldBy = async (requestId: string) =>
          (
            await inA((c) =>
              c.query(
                `SELECT reserved_counters AS counters FROM core.governance_outcomes
                  WHERE request_id = $1 AND hook = 'pre-llm'`,
                [requestId],
              ),
            )
          ).rows[0]?.['counters'];
        expect((await usdCall('pre-llm', 'n1-big', { tokens: 1_000_000_000 })).outcome).toBe(
          'allow',
        );
        expect(await heldBy('n1-big')).toEqual([]);
        const w1 = await systemUsd(`clock_timestamp() - interval '1 hour'`);
        expect((await usdCall('pre-llm', 'n1-b1', { tokens: 50_000 }, ctxB)).outcome).toBe('allow');
        expect(await usdReserved(w1)).toBe(50_000);
        // Tenant A settles its empty reservation: tenant B's reservation stays held.
        const drained = await usdCall(
          'post-llm',
          'n1-big:settle',
          { tokens: 1_000_000_000, actualTokens: 0 },
          ctxA,
          { reservationRequestId: 'n1-big' },
        );
        expect(drained.outcome).toBe('allow');
        expect(await usdReserved(w1)).toBe(50_000);
        const overB = await usdCall('pre-llm', 'n1-b2', { tokens: 100_000 }, ctxB);
        expect(overB).toMatchObject({ outcome: 'deny', reason: 'budget_exceeded' });
        expect(await usdReserved(w1)).toBe(50_000);
        // Window rollover: tenant A reserves in window 1, window 2 starts, tenant B reserves there,
        // and tenant A's settle releases window 1 only.
        expect((await usdCall('pre-llm', 'n1-roll', { tokens: 1_000 })).outcome).toBe('allow');
        expect(await heldBy('n1-roll')).toEqual([{ counterId: w1, tokens: 1_000, costMicros: 0 }]);
        expect(await usdReserved(w1)).toBe(51_000);
        await withTenantGucTransaction(seedPool, platform, (c) =>
          c.query(
            `UPDATE core.usage_budget_counters SET window_end = clock_timestamp()
              WHERE counter_id = $1`,
            [w1],
          ),
        );
        const w2 = await systemUsd('clock_timestamp()');
        expect((await usdCall('pre-llm', 'n1-b3', { tokens: 5_000 }, ctxB)).outcome).toBe('allow');
        expect(await usdReserved(w2)).toBe(5_000);
        const rolled = await usdCall(
          'post-llm',
          'n1-roll:settle',
          { tokens: 1_000, actualTokens: 0 },
          ctxA,
          { reservationRequestId: 'n1-roll' },
        );
        expect(rolled.outcome).toBe('allow');
        expect(await usdReserved(w1)).toBe(50_000);
        expect(await usdReserved(w2)).toBe(5_000);
        // The legitimate path: a reserve on window 2 settles there and releases what it held.
        expect((await usdCall('pre-llm', 'n1-own', { tokens: 2_000 })).outcome).toBe('allow');
        expect(await usdReserved(w2)).toBe(7_000);
        const own = await usdCall(
          'post-llm',
          'n1-own:settle',
          { tokens: 2_000, actualTokens: 1_500 },
          ctxA,
          { reservationRequestId: 'n1-own' },
        );
        expect(own.outcome).toBe('allow');
        expect(await usdReserved(w2)).toBe(5_000);
        expect(await heldBy('n1-own')).toEqual([]);

        // A client has no attempt cleanup. Even a partial release closes the hold once.
        const clientBalance = async () =>
          (
            await withTenantGucTransaction(seedPool, platform, (c) =>
              c.query(
                `SELECT tokens_reserved::int AS reserved, cost_reserved_micros::int AS held,
                           tokens_used::int AS used, cost_used_micros::int AS cost
                      FROM core.usage_budget_counters WHERE counter_id = $1`,
                [w2],
              ),
            )
          ).rows[0];
        expect(
          (await usdCall('pre-llm', 'partial', { tokens: 100, costMicros: 200 })).outcome,
        ).toBe('allow');
        expect(await clientBalance()).toEqual({ reserved: 5100, held: 200, used: 1500, cost: 0 });
        for (const [field, usage] of [
          ['tokens', { tokens: -1, costMicros: 0 }],
          ['cost', { tokens: 0, costMicros: -1 }],
        ] as const) {
          await expect(
            usdCall('post-llm', 'partial:negative-' + field, { ...usage, actualTokens: 0 }, ctxA, {
              reservationRequestId: 'partial',
            }),
          ).rejects.toMatchObject({ code: 'validation_failed' });
          expect(await clientBalance()).toEqual({ reserved: 5100, held: 200, used: 1500, cost: 0 });
        }
        const settleClient = (id: string) =>
          usdCall(
            'post-llm',
            id,
            { tokens: 40, costMicros: 80, actualTokens: 35, actualCostMicros: 70 },
            ctxA,
            { reservationRequestId: 'partial' },
          );
        const settledClient = await settleClient('partial:settle');
        expect(settledClient.outcome).toBe('allow');
        expect(await heldBy('partial')).toEqual([]);
        expect(await settleClient('partial:settle')).toEqual({ ...settledClient, replayed: true });
        await expect(settleClient('partial:again')).rejects.toMatchObject({
          code: 'invalid_transition',
        });
        expect(await clientBalance()).toEqual({ reserved: 5000, held: 0, used: 1535, cost: 70 });

        await expect(hook('mid-llm', { requestId: 'x' })).rejects.toMatchObject({
          code: 'validation_failed',
        });
      } finally {
        await seedPool.end();
        await pool.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
