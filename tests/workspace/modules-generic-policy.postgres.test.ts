import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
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
  evaluateGovernanceHook,
  scanGovernanceAblation,
} from '../../packages/database/src/commands/governance-hooks.ts';

/**
 * Slice 3A: six lifecycle hooks, dual-effect signal obligations, adaptive audit sampling,
 * ablation immunity for walls, and hierarchical token/EUR budget caps against a real PostgreSQL
 * (zero Redis). Set AGENTDB_EXTERNAL_PG=1 to use an already running server on the test port.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_modules_generic_pg17_do_not_print';
const testPort = process.env['AGENTDB_MODULES_GENERIC_TEST_PORT'] ?? '55449';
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

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

async function walkIfPresent(dir: string): Promise<string[]> {
  return walk(dir).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
}

describe('universal policy is generic: no invoice-hardcoded policy logic', () => {
  it('keeps invoice.approve out of migrations/** and modules/** (CONTEXT 3.3)', async () => {
    // The v1 cogit.universal-policy / cogit.runtime-policy bundles are gone: their behaviour is
    // the four-plane engine in 20261218020000, keyed by a generic enforcement_point.
    const files = [
      ...(await walkIfPresent(join(repoRoot, 'migrations'))),
      ...(await walkIfPresent(join(repoRoot, 'modules'))),
    ];
    expect(
      files.some((f) => f.endsWith('20261218020000__governance_hooks_and_business_rules.sql')),
    ).toBe(true);
    for (const f of files) {
      if (!/\.(sql|json|ts|mjs|js|md)$/.test(f)) continue;
      const text = await readFile(f, 'utf8');
      expect(text, f).not.toContain('invoice.approve');
      expect(text, f).not.toMatch(/enforcement_point\s*=\s*'invoice/i);
    }
    for (const bundle of ['cogit-universal-policy', 'cogit-runtime-policy'])
      expect(await walkIfPresent(join(repoRoot, 'modules', bundle)), bundle).toEqual([]);
    const governance = await readFile(
      join(
        repoRoot,
        'migrations',
        'core',
        '20261218020000__governance_hooks_and_business_rules.sql',
      ),
      'utf8',
    );
    expect(governance).not.toMatch(/invoice/i);
    expect(governance.startsWith('SET LOCAL check_function_bodies = off;')).toBe(true);
  });
});

describe('PG generic lifecycle policy (domain-agnostic)', () => {
  it('runs all six hooks, shadow signal effects and wall-immune expiry/ablation', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const name = `agentdb-modgen-${randomUUID().slice(0, 8)}`;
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
        const tenant = randomUUID();
        const agent = randomUUID();
        const ctx = { scope: 'tenant' as const, tenantId: tenant, principalId: agent };
        const inT = <T>(fn: (c: pg.PoolClient) => Promise<T>) =>
          withTenantGucTransaction(pool, ctx, fn);
        await withTenantGucTransaction(seedPool, { scope: 'platform' as const }, async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'gen-a', 'Gen A')`,
            [tenant],
          );
          // Publishing rules needs governance.publish (CONTEXT 3.3).
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, 'agent', 'Publisher')`,
            [agent],
          );
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability)
             VALUES ($1, $2, 'governance.publish')`,
            [tenant, agent],
          );
        });

        // 1. Every hook enforces a rule keyed on generic facts, not on any business action.
        await inT((c) =>
          createGovernanceRule(c, {
            ruleId: 'generic.review-publish',
            scopeLevel: 'tenant',
            hookPoints: [...GOVERNANCE_HOOK_NAMES],
            match: { action: 'document.publish' },
            effect: 'require_review',
            rationale: 'generic review gate',
          }),
        );
        for (const h of GOVERNANCE_HOOK_NAMES) {
          const res = await inT((c) =>
            evaluateGovernanceHook(c, h, {
              requestId: `gen-${h}`,
              agentId: agent,
              facts: { action: 'document.publish' },
            }),
          );
          expect(res.outcome).toBe('require_review');
          expect(res.winningRuleId).toBe('generic.review-publish');
        }
        const unrelated = await inT((c) =>
          evaluateGovernanceHook(c, 'pre-tool', {
            requestId: 'gen-other',
            agentId: agent,
            facts: { action: 'invoice.approve' },
          }),
        );
        expect(unrelated.outcome).toBe('allow');
        expect(unrelated.matchedRules).toHaveLength(0);

        // 2. Shadow (trial) policy yields a signal, never a block.
        await inT((c) =>
          createGovernanceRule(c, {
            ruleId: 'generic.shadow-deny',
            scopeLevel: 'tenant',
            hookPoints: ['post-llm'],
            match: { kind: 'export' },
            effect: 'deny',
            status: 'trial',
            rationale: 'shadow only',
          }),
        );
        await inT((c) =>
          createGovernanceRule(c, {
            ruleId: 'generic.signal',
            scopeLevel: 'tenant',
            hookPoints: ['post-llm'],
            match: { kind: 'export' },
            effect: 'signal',
            rationale: 'report exports',
            emitSignals: [
              {
                typeKey: 'coding.hook_feedback',
                severity: 'low',
                consumerPlanes: ['coding_agent'],
              },
            ],
          }),
        );
        const shadow = await inT((c) =>
          evaluateGovernanceHook(c, 'post-llm', {
            requestId: 'gen-shadow',
            agentId: agent,
            facts: { kind: 'export' },
          }),
        );
        expect(shadow.outcome).toBe('allow');
        expect(shadow.signals.map((s) => s.typeKey).sort()).toEqual([
          'coding.hook_feedback',
          'policy.shadow_hit',
        ]);

        // 3. Expiry/unused ablation never touches is_wall rules.
        await inT((c) =>
          createGovernanceRule(c, {
            ruleId: 'generic.expired',
            scopeLevel: 'tenant',
            hookPoints: ['pre-agent'],
            match: { never: true },
            effect: 'deny',
            rationale: 'temporary',
            expiresAt: '2020-01-01T00:00:00Z',
          }),
        );
        await inT((c) =>
          createGovernanceRule(c, {
            ruleId: 'generic.wall-idle',
            scopeLevel: 'tenant',
            hookPoints: ['pre-agent'],
            match: { never: true },
            effect: 'deny',
            rationale: 'wall',
            isWall: true,
            ablationIdleDays: 7,
          }),
        );
        await inT((c) =>
          c.query(
            `UPDATE core.governance_rules SET created_at = clock_timestamp() - interval '90 days'
              WHERE rule_id = 'generic.wall-idle'`,
          ),
        );
        const ab = await inT((c) => scanGovernanceAblation(c, { requestId: 'gen-ablate' }));
        const byRule = Object.fromEntries(
          ab
            .filter((s) => s.typeKey === 'policy.ablation_candidate')
            .map((s) => [s.ruleId, s.reason]),
        );
        expect(byRule['generic.expired']).toBe('expired');
        expect(byRule['generic.wall-idle']).toBeUndefined();
        await expect(
          inT((c) =>
            c.query(
              `UPDATE core.governance_rules SET status = 'retired' WHERE rule_id = 'generic.wall-idle'`,
            ),
          ),
        ).rejects.toThrow(/immutable/);
        await expect(
          inT((c) =>
            createGovernanceRule(c, {
              ruleId: 'generic.wall-expiring',
              scopeLevel: 'tenant',
              hookPoints: ['pre-tool'],
              effect: 'deny',
              rationale: 'bad',
              isWall: true,
              expiresAt: '2030-01-01T00:00:00Z',
            }),
          ),
        ).rejects.toThrow();
      } finally {
        await seedPool.end();
        await pool.end();
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
