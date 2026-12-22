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
import { recordGovernanceDecision } from '../../packages/database/src/commands/governance-hooks.ts';

/**
 * Attack suite for the governance decision read (follow-ups 5 and 6) on a real PostgreSQL 17:
 * the stored humanResolution and resolvedAt reach only the principal that recorded the
 * decision or the one that resolved it, never another tenant or another principal of the same
 * tenant; the private body is not callable by the API roles; nobody approves their own
 * decision or rewrites a resolution; a waitId cannot re-link another principal's decision.
 * Set AGENTDB_EXTERNAL_PG=1 to use an already running server on the test port.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_governance_decision_read_pg17_do_not_print';
const testPort = process.env['AGENTDB_DECISION_READ_TEST_PORT'] ?? '55491';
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

async function admin(sql: string, params: unknown[] = []): Promise<pg.QueryResult> {
  const client = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
}

async function startEphemeralPostgres(name: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', name, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const e of [
    'POSTGRES_USER=agentdb_local',
    'POSTGRES_PASSWORD=replace-me-local-only',
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', e);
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

describe('PG governance decision read: disclosure, definer wrapper and fail-closed resolution', () => {
  it('serves the resolution only to its parties and refuses every attack path', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const name = `agentdb-decision-read-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(name);
      for (const sql of provisionRoleStatements(env)) await admin(sql);
      await admin('GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
      const api = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      const coordinator = new pg.Pool({ ...roleConfig('agentdb_coordinator'), max: 2 });
      api.on('error', () => undefined);
      coordinator.on('error', () => undefined);
      try {
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const recorder = randomUUID(); // the worker principal that records and later reads
        const reviewer = randomUUID();
        const outsider = randomUUID(); // another active principal (or worker) of tenant A
        await admin(
          `INSERT INTO core.tenants (tenant_id, slug, display_name)
           VALUES ($1, 'read-a', 'Read A'), ($2, 'read-b', 'Read B')`,
          [tenantA, tenantB],
        );
        await admin(
          `INSERT INTO core.principals (principal_id, kind, display_name)
           VALUES ($1, 'agent', 'Recorder'), ($2, 'user', 'Reviewer'), ($3, 'user', 'Outsider')`,
          [recorder, reviewer, outsider],
        );
        const as = (principalId: string, tenantId = tenantA, pool = api) => ({
          decide: (input: Record<string, unknown>) =>
            withTenantGucTransaction(pool, { scope: 'tenant', tenantId, principalId }, (c) =>
              recordGovernanceDecision(c, input as never),
            ),
          sql: <T extends pg.QueryResultRow>(text: string, params: unknown[] = []) =>
            withTenantGucTransaction(pool, { scope: 'tenant', tenantId, principalId }, (c) =>
              c.query<T>(text, params),
            ),
        });
        const stored = async (decisionId: string) =>
          (
            await admin(
              `SELECT status, human_resolution, resolved_by, resolved_at, wait_id, predicted_answer
                 FROM core.governance_decisions WHERE decision_id = $1`,
              [decisionId],
            )
          ).rows[0];
        const signalCount = async () =>
          Number((await admin('SELECT count(*)::int AS n FROM core.signals')).rows[0]?.['n']);

        // A decision without a hook receipt names an active gating rule of its tenant.
        await admin(
          `BEGIN; SET LOCAL agentdb.scope = 'platform';
           INSERT INTO core.governance_rules (tenant_id, rule_id, scope_level, hook_points, effect, rationale)
           VALUES ('${tenantA}', 'rule.read', 'tenant', ARRAY['post-agent'], 'require_decision', 'read'),
             ('${tenantA}', 'rule.other', 'tenant', ARRAY['post-agent'], 'require_decision', 'other'),
             ('${tenantB}', 'rule.read', 'tenant', ARRAY['post-agent'], 'require_decision', 'read');
           COMMIT;`,
        );

        // --- The recorder opens a pending decision bound to its own wait. ---
        const waitId = randomUUID();
        const pending = await as(recorder).decide({
          requestId: 'req-read-1',
          ruleId: 'rule.read',
          waitId,
        });
        expect(pending).toMatchObject({
          status: 'pending',
          humanResolution: null,
          resolvedAt: null,
        });
        const decisionId = pending.decisionId;

        // --- Self-approval: the recorder is an actor and may not resolve its own decision. ---
        await expect(
          as(recorder).decide({ decisionId, humanResolution: { answer: 'approve' } }),
        ).rejects.toThrow('permission_denied');
        // Neither through the request identity instead of the decisionId.
        await expect(
          as(recorder).decide({
            requestId: 'req-read-1',
            ruleId: 'rule.read',
            humanResolution: { answer: 'approve' },
          }),
        ).rejects.toThrow('permission_denied');
        // Unknown principals cannot resolve, nor another tenant's principal through tenant B.
        await expect(
          as(randomUUID()).decide({ decisionId, humanResolution: { answer: 'approve' } }),
        ).rejects.toThrow('permission_denied');
        await expect(
          as(reviewer, tenantB).decide({ decisionId, humanResolution: { answer: 'approve' } }),
        ).rejects.toThrow('not_found');
        expect(await stored(decisionId)).toMatchObject({
          status: 'pending',
          human_resolution: null,
        });

        // --- Wait re-link: another principal cannot move the decision onto a wait of its own. ---
        const foreignWait = randomUUID();
        await expect(as(outsider).decide({ decisionId, waitId: foreignWait })).rejects.toThrow(
          'invalid_transition',
        );
        await expect(
          as(outsider).decide({
            requestId: 'req-read-1',
            ruleId: 'rule.read',
            waitId: foreignWait,
          }),
        ).rejects.toThrow('invalid_transition');
        // Nor can the recorder re-link its decision to a different wait once linked.
        await expect(as(recorder).decide({ decisionId, waitId: foreignWait })).rejects.toThrow(
          'invalid_transition',
        );
        expect((await stored(decisionId))?.['wait_id']).toBe(waitId);
        // A replay of the recorder's own call (same wait) stays idempotent.
        expect(
          await as(recorder).decide({ requestId: 'req-read-1', ruleId: 'rule.read', waitId }),
        ).toMatchObject({ decisionId, status: 'pending', humanResolution: null });

        // --- Unresolved read: null for both fields, for every caller. ---
        for (const p of [recorder, outsider, reviewer]) {
          expect(await as(p).decide({ decisionId })).toMatchObject({
            status: 'pending',
            humanResolution: null,
            resolvedAt: null,
          });
        }

        // --- An eligible reviewer approves. ---
        const approved = await as(reviewer).decide({
          decisionId,
          humanResolution: { answer: 'approve', note: 'confidential reviewer note' },
        });
        expect(approved).toMatchObject({
          status: 'resolved',
          humanResolution: { answer: 'approve', note: 'confidential reviewer note' },
        });
        expect(typeof approved.resolvedAt).toBe('string');

        // --- The recorder (the continuation) and the resolver read it back. ---
        const before = await signalCount();
        for (const p of [recorder, reviewer]) {
          const read = await as(p).decide({ decisionId });
          expect(read).toMatchObject({
            decisionId,
            status: 'resolved',
            humanResolution: { answer: 'approve', note: 'confidential reviewer note' },
            signals: [],
          });
          expect(read.resolvedAt).toBe(approved.resolvedAt);
        }
        // Replay of the read is stable and emits nothing.
        expect(await as(recorder).decide({ decisionId })).toEqual(
          await as(recorder).decide({ decisionId }),
        );
        expect(await signalCount()).toBe(before);

        // --- Wrong principal: another principal of the same tenant learns nothing. ---
        for (const input of [
          { decisionId },
          { requestId: 'req-read-1', ruleId: 'rule.read' },
          { decisionId, predictedAnswer: 'approve' },
        ]) {
          const peek = await as(outsider).decide(input);
          expect(peek.humanResolution).toBeNull();
          expect(peek.resolvedAt).toBeNull();
          expect(JSON.stringify(peek)).not.toContain('confidential reviewer note');
        }
        // A principal that is unknown to the directory learns nothing either.
        expect((await as(randomUUID()).decide({ decisionId })).humanResolution).toBeNull();
        // The coordinator role without a party principal is no party.
        const viaCoordinator = await as(outsider, tenantA, coordinator).decide({ decisionId });
        expect(viaCoordinator.humanResolution).toBeNull();

        // --- Wrong tenant: the same principal through tenant B gets not_found. ---
        await expect(as(recorder, tenantB).decide({ decisionId })).rejects.toThrow('not_found');
        await expect(as(reviewer, tenantB).decide({ decisionId })).rejects.toThrow('not_found');
        // The request identity in tenant B opens a separate, pending decision there.
        const other = await as(recorder, tenantB).decide({
          requestId: 'req-read-1',
          ruleId: 'rule.read',
        });
        expect(other.decisionId).not.toBe(decisionId);
        expect(other).toMatchObject({ status: 'pending', humanResolution: null, resolvedAt: null });

        // --- Changed payload: a resolution is final and cannot be smuggled into a read. ---
        await expect(
          as(reviewer).decide({ decisionId, humanResolution: { answer: 'reject' } }),
        ).rejects.toThrow('invalid_transition');
        await expect(
          as(outsider).decide({ decisionId, humanResolution: { answer: 'approve' } }),
        ).rejects.toThrow('invalid_transition');
        expect(await stored(decisionId)).toMatchObject({
          status: 'resolved',
          human_resolution: { answer: 'approve', note: 'confidential reviewer note' },
          resolved_by: reviewer,
        });

        // --- Wrong rule: the same request under another rule is a different, pending decision. ---
        const wrongRule = await as(recorder).decide({
          requestId: 'req-read-1',
          ruleId: 'rule.other',
        });
        expect(wrongRule.decisionId).not.toBe(decisionId);
        expect(wrongRule).toMatchObject({ status: 'pending', humanResolution: null });
        // An unknown decisionId is not_found, never a fresh row.
        await expect(as(recorder).decide({ decisionId: randomUUID() })).rejects.toThrow(
          'not_found',
        );

        // --- Reject: the read returns 'reject', never an approval. ---
        const rejected = await as(recorder).decide({
          requestId: 'req-read-2',
          ruleId: 'rule.read',
        });
        await as(reviewer).decide({
          decisionId: rejected.decisionId,
          humanResolution: { answer: 'reject' },
        });
        expect(
          (await as(recorder).decide({ decisionId: rejected.decisionId })).humanResolution,
        ).toEqual({ answer: 'reject' });

        // --- Direct body call: the private body is not callable by the API roles. ---
        for (const pool of [api, coordinator]) {
          await expect(
            as(reviewer, tenantA, pool).sql(
              `SELECT core.record_governance_decision_body($1::jsonb)`,
              [JSON.stringify({ decisionId })],
            ),
          ).rejects.toMatchObject({ code: '42501' });
        }
        // Catalog: both functions are owner-owned definers with a pinned search_path; only the
        // wrapper is executable by the API roles, and PUBLIC holds nothing.
        const acl = await admin(
          `SELECT p.proname, pg_get_userbyid(p.proowner) AS owner, p.prosecdef AS definer,
                  p.proconfig AS config,
                  has_function_privilege('agentdb_api', p.oid, 'EXECUTE') AS api,
                  has_function_privilege('agentdb_coordinator', p.oid, 'EXECUTE') AS coordinator,
                  EXISTS (SELECT FROM aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) a
                           WHERE a.grantee = 0) AS public
             FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'core'
              AND p.proname IN ('record_governance_decision', 'record_governance_decision_body')
            ORDER BY p.proname`,
        );
        expect(acl.rows).toEqual([
          {
            proname: 'record_governance_decision',
            owner: 'agentdb_owner',
            definer: true,
            config: ['search_path=pg_catalog, pg_temp'],
            api: true,
            coordinator: true,
            public: false,
          },
          {
            proname: 'record_governance_decision_body',
            owner: 'agentdb_owner',
            definer: true,
            config: ['search_path=pg_catalog, pg_temp'],
            api: false,
            coordinator: false,
            public: false,
          },
        ]);
        // No other role (worker, queue, signals, health ...) can execute the body; only the
        // owner and the roles that inherit it (the migrator) hold it.
        const bodyCallers = await admin(
          `SELECT r.rolname FROM pg_roles r
            WHERE r.rolname LIKE 'agentdb%' AND NOT r.rolsuper
              AND NOT pg_has_role(r.oid, 'agentdb_owner', 'USAGE')
              AND has_function_privilege(r.oid, 'core.record_governance_decision_body(jsonb)', 'EXECUTE')`,
        );
        expect(bodyCallers.rows).toEqual([]);
        // The API roles cannot rewrite the decision table directly either.
        await expect(
          as(outsider).sql(
            `UPDATE core.governance_decisions SET human_resolution = '{"answer":"approve"}'
              WHERE decision_id = $1`,
            [rejected.decisionId],
          ),
        ).rejects.toMatchObject({ code: '42501' });
      } finally {
        await api.end().catch(() => undefined);
        await coordinator.end().catch(() => undefined);
      }
    } finally {
      if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
    }
  }, 180_000);
});
