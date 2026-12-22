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
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';

/**
 * Action release goes through the four-plane check (000600 approval trigger calling
 * core.governance_may_release_action), and governance decisions can be neither forged nor
 * self-resolved through core.record_governance_decision (020000).
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_governance_release_gate_pg17_do_not_print';
const testPort = process.env['AGENTDB_RELEASE_GATE_TEST_PORT'] ?? '55453';
const external = process.env['AGENTDB_EXTERNAL_PG'] === '1';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const PAY = 'action.acme.pay';
const NOTIFY = 'action.acme.notify';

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
  const args = ['run', '-d', '--rm', '--name', name, '--cpus', '1', '--memory', '1g'];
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
    const ok = await admin('SELECT 1')
      .then(() => true)
      .catch(() => false);
    if (ok) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL container ${name} did not become ready in time`);
}

type Ctx = { scope: 'tenant' | 'platform'; tenantId?: string; principalId?: string };
type Row = Record<string, unknown>;
const sha = (text: string) => createHash('sha256').update(text).digest();

interface GateDb {
  tenant: string;
  ids: Record<'publisher' | 'agent' | 'reviewer' | 'outsider' | 'delegate' | 'user', string>;
  as: (principalId: string) => Ctx;
  q: (ctx: Ctx, sql: string, values?: unknown[]) => Promise<Row[]>;
  seed: (sql: string, values?: unknown[]) => Promise<Row[]>;
  seedAs: (principalId: string, sql: string, values?: unknown[]) => Promise<Row[]>;
  hook: (input: Row, ctx?: Ctx) => Promise<Row>;
  decide: (ctx: Ctx, input: Row) => Promise<Row>;
  transition: (principalId: string, actionId: string, lifecycle: string) => Promise<Row>;
  newAction: (policyDecision?: Row) => Promise<string>;
  lifecycleOf: (actionId: string) => Promise<string>;
  receipt: () => Promise<string>;
}

/** One cold PostgreSQL 17 with the full chain, one tenant and the principals of the cases. */
async function withGateDb(label: string, body: (db: GateDb) => Promise<void>): Promise<void> {
  const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
  const name = `agentdb-${label}-${randomUUID().slice(0, 8)}`;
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
      const ids = {
        publisher: randomUUID(),
        agent: randomUUID(), // the acting principal recorded on every action
        reviewer: randomUUID(), // named reviewer
        outsider: randomUUID(), // holds action.approve but is in no eligible set
        delegate: randomUUID(), // eligible only through a delegated capability grant
        user: randomUUID(), // the user the agent acts for
      };
      const as = (principalId: string): Ctx => ({ scope: 'tenant', tenantId: tenant, principalId });
      const q = (ctx: Ctx, sql: string, values: unknown[] = []) =>
        withTenantGucTransaction(
          pool,
          ctx as never,
          async (c) => (await c.query(sql, values)).rows,
        );
      const seed = (sql: string, values: unknown[] = [], ctx: Ctx = { scope: 'platform' }) =>
        withTenantGucTransaction(
          seedPool,
          ctx as never,
          async (c) => (await c.query(sql, values)).rows,
        );
      await seed(
        `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1, 'gate', 'Gate')`,
        [tenant],
      );
      for (const id of Object.values(ids)) {
        await seed(
          `INSERT INTO core.principals (principal_id, kind, display_name) VALUES ($1, 'user', 'P')`,
          [id],
        );
        await seed(
          `INSERT INTO core.memberships (tenant_id, principal_id, role_name) VALUES ($1, $2, 'member')`,
          [tenant, id],
        );
      }
      await seed(
        `INSERT INTO core.capability_grants (tenant_id, principal_id, capability) VALUES
           ($1, $2, 'governance.publish'), ($1, $3, 'action.approve'), ($1, $4, 'action.approve'),
           ($1, $5, 'action.approve'), ($1, $6, 'action.approve')`,
        [tenant, ids.publisher, ids.agent, ids.reviewer, ids.outsider, ids.delegate],
      );
      const pub = as(ids.publisher);
      const review = {
        review: {
          eligible: { principals: [ids.reviewer], capabilities: ['acme.payer'] },
          exclude_actor: true,
        },
        evidence: [{ kind: 'receipt', artifact_required: true }],
      };
      for (const [point, ruleId, effect, obligations] of [
        [PAY, 'acme.pay-review', 'require_review', review],
        [NOTIFY, 'acme.notify-decision', 'require_decision', {}],
      ] as const) {
        await q(
          pub,
          `INSERT INTO core.governance_enforcement_points (tenant_id, enforcement_point, requires_coverage)
           VALUES (core.current_tenant_id(), $1, true)`,
          [point],
        );
        await q(
          pub,
          `INSERT INTO core.governance_rules (tenant_id, rule_id, scope_level, hook_points,
             enforcement_points, effect, obligations, rationale)
           VALUES (core.current_tenant_id(), $1, 'tenant', ARRAY['pre-tool'], ARRAY[$2], $3, $4::jsonb,
             'release gate fixture')`,
          [ruleId, point, effect, JSON.stringify(obligations)],
        );
      }
      const db: GateDb = {
        tenant,
        ids,
        as,
        q,
        seed,
        seedAs: (principalId, sql, values = []) => seed(sql, values, as(principalId)),
        hook: async (input, ctx = as(ids.agent)) =>
          (
            await q(ctx, 'SELECT core.evaluate_governance_hook($1, $2::jsonb) AS r', [
              'pre-tool',
              JSON.stringify({ agentId: ids.agent, userId: ids.user, facts: {}, ...input }),
            ])
          )[0]!['r'] as Row,
        decide: async (ctx, input) =>
          (
            await q(ctx, 'SELECT core.record_governance_decision($1::jsonb) AS r', [
              JSON.stringify(input),
            ])
          )[0]!['r'] as Row,
        transition: async (principalId, actionId, lifecycle) =>
          (
            await q(
              as(principalId),
              `SELECT core.cmd_transition_action($1::uuid, version, $2, $3, $4) AS r
                 FROM core.actions WHERE action_id = $1::uuid`,
              [actionId, lifecycle, randomUUID(), sha(randomUUID())],
            )
          )[0]!['r'] as Row,
        newAction: async (policyDecision = {}) => {
          const id = randomUUID();
          await seed(
            `INSERT INTO core.actions (tenant_id, action_id, action_type, idempotency_key, intent,
               intent_sha256, lifecycle, policy_decision)
             VALUES ($1, $2, 'provider.operation', $3, $4::jsonb, $5, 'review_required', $6::jsonb)`,
            [
              tenant,
              id,
              'key-' + id,
              JSON.stringify({ provider: 'acme', operation: 'pay', actorPrincipalId: ids.agent }),
              sha(id),
              JSON.stringify(policyDecision),
            ],
          );
          return id;
        },
        lifecycleOf: async (actionId) =>
          String(
            (await seed('SELECT lifecycle FROM core.actions WHERE action_id = $1', [actionId]))[0]![
              'lifecycle'
            ],
          ),
        receipt: async () => {
          const id = randomUUID();
          await seed(
            `INSERT INTO core.artifacts (tenant_id, artifact_id, content_sha256, byte_size,
               storage_handle, status, finalized_at, metadata)
             VALUES ($1, $2, $3, 10, $4, 'finalized', now(), '{"kind":"receipt"}')`,
            [tenant, id, sha(id), 'h/' + id],
          );
          return id;
        },
      };
      await body(db);
    } finally {
      await pool.end();
      await seedPool.end();
    }
  } finally {
    if (!external) await execFileAsync(dockerBin, ['rm', '-f', name]).catch(() => undefined);
  }
}

describe('PG action release through the four-plane check (H1)', () => {
  it('refuses ineligible reviewers, the actor and missing evidence; releases eligible and plain actions', async () => {
    await withGateDb('release-h1', async (db) => {
      const { ids } = db;
      const gate = async (actionId: string, requestId = randomUUID()) => {
        const r = await db.hook({ requestId, enforcementPoint: PAY, subjectId: actionId });
        expect(r['outcome']).toBe('require_review');
        return String((r['decisions'] as Row[])[0]!['decisionId']);
      };
      const approve = (decisionId: string, evidence: string[]) => ({
        decisionId,
        humanResolution: { answer: 'approve' },
        evidenceArtifactIds: evidence,
      });

      // Eligible approve succeeds: the named reviewer resolves with evidence and releases.
      const paid = randomUUID();
      const held = await db.newAction();
      const decision = await gate(held, paid);
      await expect(db.transition(ids.reviewer, held, 'approved')).rejects.toThrow(
        /permission_denied/,
      ); // still pending
      const receipt = await db.receipt();
      await db.decide(db.as(ids.reviewer), approve(decision, [receipt]));

      // Ineligible reviewer refused: action.approve alone does not release a reviewed action.
      await expect(db.transition(ids.outsider, held, 'approved')).rejects.toThrow(
        /permission_denied/,
      );
      // The actor itself refused, even holding action.approve.
      await expect(db.transition(ids.agent, held, 'approved')).rejects.toThrow(/permission_denied/);
      // A direct dispatch of the held action passes the same gate.
      await expect(
        db.seedAs(
          ids.outsider,
          `UPDATE core.actions SET lifecycle = 'dispatched' WHERE action_id = $1`,
          [held],
        ),
      ).rejects.toThrow(/permission_denied/);
      expect(await db.lifecycleOf(held)).toBe('review_required');
      const released = await db.transition(ids.reviewer, held, 'approved');
      expect(released).toMatchObject({ actionId: held, lifecycle: 'approved', version: 2 });

      // Delegation is a binding of the eligible set: the delegate releases only with the grant.
      const delegated = await db.newAction();
      const delegatedDecision = await gate(delegated);
      await expect(
        db.decide(db.as(ids.delegate), approve(delegatedDecision, [receipt])),
      ).rejects.toThrow(/permission_denied/);
      await db.seed(
        `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
         VALUES ($1, $2, 'acme.payer', $3::jsonb)`,
        [db.tenant, ids.delegate, JSON.stringify({ enforcementPoint: PAY })],
      );
      await db.decide(db.as(ids.delegate), approve(delegatedDecision, [receipt]));
      expect(await db.transition(ids.delegate, delegated, 'approved')).toMatchObject({
        lifecycle: 'approved',
      });

      // Missing evidence refused: a resolution that does not cite the required finalized
      // evidence never releases (here written past the decisions endpoint, which refuses it).
      const bare = await db.newAction();
      const bareDecision = await gate(bare);
      await expect(db.decide(db.as(ids.reviewer), approve(bareDecision, []))).rejects.toThrow(
        /validation_failed/,
      );
      await db.seed(
        `UPDATE core.governance_decisions SET status = 'resolved', human_resolution = '{"answer":"approve"}',
           resolved_by = $2, resolved_at = now() WHERE decision_id = $1`,
        [bareDecision, ids.reviewer],
      );
      await expect(db.transition(ids.reviewer, bare, 'approved')).rejects.toThrow(
        /permission_denied/,
      );
      expect(await db.lifecycleOf(bare)).toBe('review_required');

      // Plain allow: no gating decision holds the action, so an action.approve holder
      // releases it exactly as before (and a held marker without a decision stays held).
      const plain = await db.newAction();
      expect(await db.transition(ids.outsider, plain, 'approved')).toMatchObject({
        lifecycle: 'approved',
      });
      const marked = await db.newAction({ gate: 'require_review' });
      await expect(db.transition(ids.outsider, marked, 'approved')).rejects.toThrow(
        /policy_denied/,
      );
      await expect(db.transition(ids.agent, await db.newAction(), 'approved')).rejects.toThrow(
        /permission_denied/,
      );
    });
  }, 180_000);
});

describe('PG governance decisions cannot be forged or self-resolved (H2)', () => {
  it('ignores forged decisions, refuses pre-seeded receipts and actor resolutions', async () => {
    await withGateDb('release-h2', async (db) => {
      const { ids } = db;
      const agentCtx = db.as(ids.agent);

      // A forged free-standing decision does not release: the endpoint refuses a gate effect,
      // and the require_decision row it may create (no policy_set_digest) never counts.
      const held = await db.newAction({ gate: 'require_review' });
      const forged = { requestId: 'forged-1', ruleId: 'acme.pay-review', enforcementPoint: PAY };
      await expect(
        db.decide(agentCtx, { ...forged, subjectId: held, gateEffect: 'require_review' }),
      ).rejects.toThrow(/validation_failed/);
      const free = await db.decide(agentCtx, { ...forged, subjectId: held });
      expect(free).toMatchObject({ status: 'pending', policySetDigest: null });
      // It takes its rule's review obligation: an outsider never resolves it, and even the named
      // reviewer's resolution with evidence does not release.
      await expect(
        db.decide(db.as(ids.outsider), {
          decisionId: free['decisionId'],
          humanResolution: { answer: 'approve' },
        }),
      ).rejects.toThrow(/permission_denied/);
      await db.decide(db.as(ids.reviewer), {
        decisionId: free['decisionId'],
        humanResolution: { answer: 'approve' },
        evidenceArtifactIds: [await db.receipt()],
      });
      const [stored] = await db.seed(
        'SELECT gate_effect, policy_set_digest FROM core.governance_decisions WHERE decision_id = $1',
        [free['decisionId']],
      );
      expect(stored).toEqual({ gate_effect: 'require_decision', policy_set_digest: null });
      await expect(db.transition(ids.outsider, held, 'approved')).rejects.toThrow(/policy_denied/);
      expect(await db.lifecycleOf(held)).toBe('review_required');

      // A pre-seeded row on the hook's key with other obligations makes the hook fail closed.
      const seeded = await db.newAction();
      await db.decide(agentCtx, { ...forged, requestId: 'pre-1', subjectId: seeded });
      await expect(
        db.hook({ requestId: 'pre-1', enforcementPoint: PAY, subjectId: seeded }),
      ).rejects.toThrow(/idempotency_conflict/);
      const [{ n }] = (await db.seed(
        `SELECT count(*)::int AS n FROM core.governance_decisions WHERE request_id = 'pre-1'`,
      )) as Array<{ n: number }>;
      expect(n).toBe(1);
      // The actor cannot resolve its own decision without a review obligation.
      const notify = await db.newAction();
      const gate = await db.hook({
        requestId: 'notify-1',
        enforcementPoint: NOTIFY,
        subjectId: notify,
      });
      expect(gate['outcome']).toBe('require_decision');
      const decisionId = (gate['decisions'] as Row[])[0]!['decisionId'];
      for (const actor of [ids.agent, ids.user])
        await expect(
          db.decide(db.as(actor), { decisionId, humanResolution: { answer: 'approve' } }),
        ).rejects.toThrow(/permission_denied/);

      // resolved_by equal to an actor does not count, even when written past the endpoint.
      await db.seed(
        `UPDATE core.governance_decisions SET status = 'resolved', human_resolution = '{"answer":"approve"}',
           resolved_by = $2, resolved_at = now() WHERE decision_id = $1`,
        [decisionId, ids.agent],
      );
      await expect(db.transition(ids.outsider, notify, 'approved')).rejects.toThrow(
        /permission_denied/,
      );
      await db.seed(
        `UPDATE core.governance_decisions SET resolved_by = $2 WHERE decision_id = $1`,
        [decisionId, ids.reviewer],
      );
      expect(await db.transition(ids.outsider, notify, 'approved')).toMatchObject({
        lifecycle: 'approved',
      });

      // Every write to governance_decisions goes through owner functions; the receipt writer
      // is not callable by the runtime roles.
      const [acl] = await db.seed(
        `SELECT p.prosecdef AS definer, has_function_privilege('agentdb_api', p.oid, 'EXECUTE') AS api
           FROM pg_proc p WHERE p.oid = 'core.governance_gate_receipt'::regproc`,
      );
      expect(acl).toEqual({ definer: true, api: false });
      const definers = await db.seed(
        `SELECT bool_and(prosecdef) AS all FROM pg_proc WHERE oid IN ('core.evaluate_governance_hook'::regproc,
           'core.record_governance_decision'::regproc, 'core.governance_may_release_action'::regproc)`,
      );
      expect(definers[0]).toEqual({ all: true });
    });
  }, 180_000);
});
