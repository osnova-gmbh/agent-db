import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../../packages/db-core/src/migration/index.ts';
import {
  appendCoreEvent,
  computeMerkleRoot,
  createExperiment,
  createLearning,
  createPgMerkleSealerBackend,
  createPgSignalNotificationSubscriber,
  createPgWaitContinuationBackend,
  getSignalByIdForRole,
  ingestSignal,
  listExperiments,
  listLearnings,
  listSignalsForRole,
  updateLearning,
  WAIT_CONTINUATION_KEY,
  withReadOnlyTenantGucTransaction,
  withTenantGucTransaction,
} from '../../../packages/database/src/signals.ts';
import {
  createAsyncMerkleSealer,
  createSignalContinuationController,
  mapRecoverability,
  type SignalNotificationEvent,
} from '../../../services/coordinator/src/main.ts';

const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const CANARY = 'CANARY_signals_ws4_pg17_do_not_print';
const testPort = process.env['AGENTDB_SIGNALS_TEST_PORT'] ?? '55439';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

async function startEphemeralPostgres(containerName: string): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = [
    'run',
    '-d',
    '--rm',
    '--name',
    containerName,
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
  if (extraLabel) {
    args.push('--label', extraLabel);
  }
  args.push(
    pgImage,
    'postgres',
    '-c',
    'statement_timeout=30s',
    '-c',
    'idle_in_transaction_session_timeout=60s',
    '-c',
    'max_connections=100',
  );
  await execFileAsync(dockerBin, args);

  const deadline = Date.now() + 45_000;
  while (Date.now() < deadline) {
    const ready = await execFileAsync(dockerBin, [
      'exec',
      containerName,
      'pg_isready',
      '-h',
      '127.0.0.1',
      '-U',
      'agentdb_local',
      '-d',
      'agentdb',
    ])
      .then(() => true)
      .catch(() => false);
    if (ready) {
      // Confirm TCP port accepts a real connection from host.
      const probe = new pg.Client({
        host: '127.0.0.1',
        port: Number(testPort),
        user: 'agentdb_local',
        password: 'replace-me-local-only',
        database: 'agentdb',
        connectionTimeoutMillis: 2_000,
      });
      const ok = await probe
        .connect()
        .then(async () => {
          await probe.end();
          return true;
        })
        .catch(async () => {
          await probe.end().catch(() => undefined);
          return false;
        });
      if (ok) return;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`PostgreSQL 17 container ${containerName} did not become ready in time`);
}

async function execAdminSql(containerName: string, sql: string): Promise<void> {
  await execFileAsync(dockerBin, [
    'exec',
    containerName,
    'psql',
    '-v',
    'ON_ERROR_STOP=1',
    '-U',
    'agentdb_local',
    '-d',
    'agentdb',
    '-c',
    sql,
  ]);
}

function roleConfig(user: string): pg.ClientConfig {
  return {
    host: '127.0.0.1',
    port: Number(testPort),
    connectionTimeoutMillis: 5_000,
    user,
    password: CANARY,
    database: 'agentdb',
  };
}

async function waitFor(predicate: () => Promise<boolean>, timeoutMs = 4_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`timed out after ${timeoutMs}ms waiting for condition`);
}

describe('PG17 core.signals, asymmetric views, evolution walls, Merkle sealer, and WS4 continuation', () => {
  it('proves dedup, supersession, anti-Goodhart views, is_wall refusal, 100ms Merkle sealing, and timer||signal race', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const containerName = `agentdb-signals-ws4-${randomUUID().slice(0, 8)}`;
    try {
      await startEphemeralPostgres(containerName);
      for (const sql of provisionRoleStatements(env)) {
        await execAdminSql(containerName, sql);
      }
      await execAdminSql(containerName, 'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;');
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });

      const apiPool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 8 });
      // Fixture rows of the authority tables are seeded by the superuser: the runtime roles
      // cannot write them directly.
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local'),
        password: 'replace-me-local-only',
        max: 2,
      });
      seedPool.on('error', () => undefined);
      const coordPool = new pg.Pool({ ...roleConfig('agentdb_coordinator'), max: 8 });
      apiPool.on('error', () => undefined);
      coordPool.on('error', () => undefined);

      try {
        const tenantA = randomUUID();
        const tenantB = randomUUID();
        const principalA = randomUUID();
        const publisherA = randomUUID();
        const defA = randomUUID();
        const verA = randomUUID();
        const instA = randomUUID();

        await withTenantGucTransaction(seedPool, { scope: 'platform' }, async (client) => {
          await client.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name)
             VALUES ($1, 'sig-tenant-a', 'Signal Tenant A'),
                    ($2, 'sig-tenant-b', 'Signal Tenant B')`,
            [tenantA, tenantB],
          );
          await client.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1, 'agent', 'Signal Agent A')`,
            [principalA],
          );
          await client.query(
            `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name)
             VALUES ($1, $2, 'osnova-sig', 'Osnova Signals')`,
            [tenantA, publisherA],
          );
          await client.query(
            `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name)
             VALUES ($1, $2, $3, 'sig-worker', 'Signal Worker')`,
            [tenantA, defA, publisherA],
          );
          await client.query(
            `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version)
             VALUES ($1, $2, $3, '1.0.0')`,
            [tenantA, verA, defA],
          );
          await client.query(
            `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [tenantA, instA, defA, verA, principalA],
          );
        });

        const tenantACtx = { scope: 'tenant' as const, tenantId: tenantA, principalId: principalA };
        const tenantBCtx = { scope: 'tenant' as const, tenantId: tenantB, principalId: principalA };

        // ------------------------------------------------------------------
        // 1. Signal ingestion (v1 & v2), dedup, supersession & NOTIFY
        // ------------------------------------------------------------------
        const receivedNotifications: SignalNotificationEvent[] = [];
        const rawSubscriber = createPgSignalNotificationSubscriber(
          roleConfig('agentdb_coordinator'),
        );
        await rawSubscriber.start((msg) => {
          receivedNotifications.push(msg);
        });

        try {
          const fingerprint = {
            policy_set_digest: 'sha256:pol-1',
            hook_spec_digest: 'sha256:hook-1',
            agent_version_id: verA,
            model_id: 'gpt-5.4-codex',
            prompt_digest: 'sha256:prompt-1',
          };

          const first = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            ingestSignal(client, {
              tenantId: tenantA,
              actorPrincipalId: principalA,
              contractVersion: 'agentdb.signal-instance.v1',
              sourceIdentity: 'hook:ci:case-1',
              signalTypeKey: 'coding.hook_feedback',
              severity: 'medium',
              recoverability: 'agent_replan',
              consumerPlanes: ['coding_agent'],
              normalizedCode: 'typecheck_failed',
              requestId: 'req-sig-1',
              ruleId: 'rule-gate-1',
              configFingerprint: fingerprint,
              details: { hint: 'missing return type on handler' },
            }),
          );
          expect(first.deduplicated).toBe(false);
          expect(first.supersededSignalId).toBeNull();
          expect(first.signal.contractVersion).toBe('agentdb.signal-instance.v1');
          expect(first.signal.normalizedCode).toBe('TYPECHECK_FAILED');
          expect(first.signal.configFingerprint).toEqual(fingerprint);
          expect(first.eventId).toBeTruthy();

          // Exact duplicate (same sourceIdentity + outputHash) deduplicates idempotently.
          const dup = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            ingestSignal(client, {
              tenantId: tenantA,
              actorPrincipalId: principalA,
              contractVersion: 'agentdb.signal-instance.v1',
              sourceIdentity: 'hook:ci:case-1',
              signalTypeKey: 'coding.hook_feedback',
              severity: 'medium',
              recoverability: 'agent_replan',
              consumerPlanes: ['coding_agent'],
              normalizedCode: 'typecheck_failed',
              requestId: 'req-sig-1',
              ruleId: 'rule-gate-1',
              configFingerprint: fingerprint,
              details: { hint: 'missing return type on handler' },
            }),
          );
          expect(dup.deduplicated).toBe(true);
          expect(dup.signal.signalId).toBe(first.signal.signalId);

          // Supersession: new output on same sourceIdentity supersedes first signal cleanly.
          const second = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            ingestSignal(client, {
              tenantId: tenantA,
              actorPrincipalId: principalA,
              contractVersion: 'agentdb.signal-instance.v2',
              sourceIdentity: 'hook:ci:case-1',
              signalTypeKey: 'coding.hook_feedback',
              severity: 'low',
              recoverability: 'automatic_retry',
              consumerPlanes: ['coding_agent'],
              normalizedCode: 'TYPECHECK_PASSED',
              requestId: 'req-sig-2',
              ruleId: 'rule-gate-1',
              configFingerprint: fingerprint,
              details: { hint: 'typecheck clean' },
            }),
          );
          expect(second.deduplicated).toBe(false);
          expect(second.supersededSignalId).toBe(first.signal.signalId);
          expect(second.signal.supersededSignalId).toBe(first.signal.signalId);
          expect(second.signal.status).toBe('active');

          const oldRow = await withReadOnlyTenantGucTransaction(apiPool, tenantACtx, (client) =>
            getSignalByIdForRole(client, {
              tenantId: tenantA,
              signalId: first.signal.signalId,
              role: 'owner',
            }),
          );
          expect(oldRow?.status).toBe('superseded');
          if (oldRow?.viewRole === 'owner') {
            expect(oldRow.supersededBySignalId).toBe(second.signal.signalId);
          }

          await waitFor(
            async () =>
              receivedNotifications.some(
                (n) => n.signalId === second.signal.signalId && n.event === 'inserted',
              ) &&
              receivedNotifications.some(
                (n) => n.signalId === first.signal.signalId && n.event === 'superseded',
              ),
          );
        } finally {
          await rawSubscriber.stop();
        }

        // ------------------------------------------------------------------
        // 2. Anti-Goodhart Asymmetric Role Visibility (zero-XID read-only)
        // ------------------------------------------------------------------
        const pacing = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
          ingestSignal(client, {
            tenantId: tenantA,
            sourceIdentity: 'budget:pacing:1',
            signalTypeKey: 'budget.pacing_tight',
            severity: 'medium',
            recoverability: 'agent_replan',
            consumerPlanes: ['performance', 'controller'],
            visibilityTier: 'worker', // caller attempts downgrade -> must be raised to orchestrator
            normalizedCode: 'BUDGET_85_PCT',
            requestId: 'req-pacing-1',
            details: { utilizationPct: 85 },
          }),
        );
        expect(pacing.signal.visibilityTier).toBe('orchestrator');

        const auditSample = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
          ingestSignal(client, {
            tenantId: tenantA,
            sourceIdentity: 'audit:sample:1',
            signalTypeKey: 'decision.audit_sample',
            severity: 'low',
            recoverability: 'requires_operator',
            consumerPlanes: ['policy_audit'],
            visibilityTier: 'worker', // caller attempts downgrade -> must be forced to owner_audit
            normalizedCode: 'AUDIT_SAMPLE_SCHEDULE',
            requestId: 'req-audit-1',
            ruleId: 'audit-rule-9',
            details: { auditSampleRate: 0.15, checkerScoreboard: { workerA: 0.92 } },
          }),
        );
        expect(auditSample.signal.visibilityTier).toBe('owner_audit');

        const workerList = await withReadOnlyTenantGucTransaction(apiPool, tenantACtx, (client) =>
          listSignalsForRole(client, { tenantId: tenantA, role: 'worker', status: 'active' }),
        );
        expect(workerList.map((s) => s.signalTypeKey)).toEqual(['coding.hook_feedback']);
        expect('ruleId' in workerList[0]!).toBe(false);
        expect('configFingerprint' in workerList[0]!).toBe(false);

        // Worker direct ID lookup for audit signal must return undefined.
        const workerDirectAudit = await withReadOnlyTenantGucTransaction(
          apiPool,
          tenantACtx,
          (client) =>
            getSignalByIdForRole(client, {
              tenantId: tenantA,
              signalId: auditSample.signal.signalId,
              role: 'worker',
            }),
        );
        expect(workerDirectAudit).toBeUndefined();

        const orchestratorList = await withReadOnlyTenantGucTransaction(
          apiPool,
          tenantACtx,
          (client) =>
            listSignalsForRole(client, {
              tenantId: tenantA,
              role: 'orchestrator',
              status: 'active',
            }),
        );
        expect(orchestratorList.map((s) => s.signalTypeKey).sort()).toEqual([
          'budget.pacing_tight',
          'coding.hook_feedback',
        ]);

        const ownerList = await withReadOnlyTenantGucTransaction(apiPool, tenantACtx, (client) =>
          listSignalsForRole(client, { tenantId: tenantA, role: 'owner', status: 'active' }),
        );
        expect(ownerList.map((s) => s.signalTypeKey).sort()).toEqual([
          'budget.pacing_tight',
          'coding.hook_feedback',
          'decision.audit_sample',
        ]);

        // Cross-tenant RLS isolation: Tenant B sees zero Tenant A signals even as owner.
        const tenantBList = await withReadOnlyTenantGucTransaction(apiPool, tenantBCtx, (client) =>
          listSignalsForRole(client, { tenantId: tenantA, role: 'owner' }),
        );
        expect(tenantBList).toEqual([]);

        // ------------------------------------------------------------------
        // 3. Evolution Learnings & Experiments + Immutable is_wall = true refusal
        // ------------------------------------------------------------------
        const learning = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
          createLearning(client, {
            tenantId: tenantA,
            proposalKey: 'prompt-refinement-v1',
            targetSurface: 'worker_prompt_template',
            tier: 1,
            rationale: 'Reduce typecheck failures by adding strict return type guidance',
            evidenceSignalIds: [pacing.signal.signalId],
            proposedDiff: { promptPatch: '+Always annotate exported function return types' },
            proposedByPrincipalId: principalA,
          }),
        );
        expect(learning.isWall).toBe(false);
        expect(learning.status).toBe('proposed');

        const experiment = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
          createExperiment(client, {
            tenantId: tenantA,
            learningId: learning.learningId,
            experimentKind: 'paired_ablation',
            controlFingerprint: { prompt_digest: 'sha256:old' },
            treatmentFingerprint: { prompt_digest: 'sha256:new' },
            metrics: { passRateDelta: 0.12 },
            actorPrincipalId: principalA,
          }),
        );
        expect(experiment.learningId).toBe(learning.learningId);

        const listedLearnings = await withReadOnlyTenantGucTransaction(
          apiPool,
          tenantACtx,
          (client) => listLearnings(client, { tenantId: tenantA }),
        );
        expect(listedLearnings).toHaveLength(1);
        const listedExperiments = await withReadOnlyTenantGucTransaction(
          apiPool,
          tenantACtx,
          (client) =>
            listExperiments(client, { tenantId: tenantA, learningId: learning.learningId }),
        );
        expect(listedExperiments).toHaveLength(1);

        // Refuse is_wall = true on core.learnings INSERT via PG trigger.
        await expect(
          withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            createLearning(client, {
              tenantId: tenantA,
              proposalKey: 'forbidden-wall-insert',
              targetSurface: 'worker_prompt_template',
              isWall: true,
              tier: 1,
              rationale: 'Must be blocked by learnings_wall_guard',
            }),
          ),
        ).rejects.toMatchObject({ code: 'policy_denied' });

        // Refuse tier = 3 wall boundary on core.learnings INSERT.
        await expect(
          withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            createLearning(client, {
              tenantId: tenantA,
              proposalKey: 'forbidden-tier3-insert',
              targetSurface: 'worker_prompt_template',
              isWall: false,
              tier: 3,
              rationale: 'Must be blocked by learnings_wall_boundary_check',
            }),
          ),
        ).rejects.toMatchObject({ code: 'policy_denied' });

        // Refuse disguised immutable wall targetSurface ('pq_auth').
        await expect(
          withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            createLearning(client, {
              tenantId: tenantA,
              proposalKey: 'forbidden-pq-auth',
              targetSurface: 'pq_auth',
              isWall: false,
              tier: 1,
              rationale: 'Must never mutate PQ auth wall',
            }),
          ),
        ).rejects.toMatchObject({ code: 'policy_denied' });

        // Refuse UPDATE flipping is_wall = true on existing learning.
        await expect(
          withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            updateLearning(client, {
              tenantId: tenantA,
              learningId: learning.learningId,
              isWall: true,
            }),
          ),
        ).rejects.toMatchObject({ code: 'policy_denied' });

        // Refuse is_wall = true on core.experiments INSERT.
        await expect(
          withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            createExperiment(client, {
              tenantId: tenantA,
              experimentKind: 'shadow_trial',
              isWall: true,
            }),
          ),
        ).rejects.toMatchObject({ code: 'policy_denied' });

        // ------------------------------------------------------------------
        // 4. 100 ms Async Merkle Batch Sealer of core.events
        // ------------------------------------------------------------------
        const sealer = createAsyncMerkleSealer({
          backend: createPgMerkleSealerBackend(coordPool),
          intervalMs: 100,
        });
        await sealer.start();
        try {
          // Wait for existing unsealed events from steps 1-3 to be sealed into batch 1.
          await waitFor(async () => {
            const unsealed = await withTenantGucTransaction(
              coordPool,
              { scope: 'platform' },
              async (client) => {
                const r = await client.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM core.events WHERE tenant_id = $1 AND merkle_batch_id IS NULL`,
                  [tenantA],
                );
                return r.rows[0]?.n ?? 1;
              },
            );
            return unsealed === 0;
          });

          // Append fresh events so a second chained batch is sealed 100 ms later.
          await withTenantGucTransaction(apiPool, tenantACtx, async (client) => {
            await appendCoreEvent(client, {
              tenantId: tenantA,
              eventType: 'audit.merkle_probe',
              payload: { seqProbe: 1 },
            });
            await appendCoreEvent(client, {
              tenantId: tenantA,
              eventType: 'audit.merkle_probe',
              payload: { seqProbe: 2 },
            });
          });

          await waitFor(async () => {
            const count = await withTenantGucTransaction(
              coordPool,
              { scope: 'platform' },
              async (client) => {
                const r = await client.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM core.event_merkle_batches WHERE tenant_id = $1`,
                  [tenantA],
                );
                return r.rows[0]?.n ?? 0;
              },
            );
            return count >= 2;
          });
        } finally {
          await sealer.stop();
        }

        // Independently recompute and verify Merkle roots and chain linkage.
        await withTenantGucTransaction(coordPool, { scope: 'platform' }, async (client) => {
          const batches = await client.query<{
            batch_id: string;
            first_seq: string;
            last_seq: string;
            event_count: number;
            merkle_root: Buffer;
            previous_batch_root: Buffer | null;
          }>(
            `SELECT batch_id::text, first_seq::text, last_seq::text, event_count, merkle_root, previous_batch_root
               FROM core.event_merkle_batches
              WHERE tenant_id = $1
              ORDER BY batch_id ASC`,
            [tenantA],
          );
          expect(batches.rows.length).toBeGreaterThanOrEqual(2);
          for (let i = 0; i < batches.rows.length; i++) {
            const batch = batches.rows[i]!;
            if (i === 0) {
              expect(batch.previous_batch_root).toBeNull();
            } else {
              expect(batch.previous_batch_root?.equals(batches.rows[i - 1]!.merkle_root)).toBe(
                true,
              );
            }
            const evs = await client.query<{
              seq: string;
              event_id: string;
              payload_sha256: Buffer;
            }>(
              `SELECT seq::text, event_id, payload_sha256
                 FROM core.events
                WHERE merkle_batch_id = $1::bigint
                ORDER BY seq ASC`,
              [batch.batch_id],
            );
            expect(evs.rows).toHaveLength(batch.event_count);
            const expectedRoot = computeMerkleRoot(
              evs.rows.map((e) => ({
                seq: e.seq,
                eventId: e.event_id,
                payloadSha256: e.payload_sha256,
              })),
            );
            expect(batch.merkle_root.equals(expectedRoot)).toBe(true);
          }
        });

        // ------------------------------------------------------------------
        // 5A. WS4-T04..T05 NOTIFY-driven Signal Wait Continuation (no /resume)
        // ------------------------------------------------------------------
        const runNotify = randomUUID();
        const workNotify = randomUUID();
        const waitNotify = randomUUID();

        await withTenantGucTransaction(apiPool, tenantACtx, async (client) => {
          await client.query(
            `INSERT INTO core.runs (tenant_id, run_id, installation_id, definition_id, version_id, lifecycle)
             VALUES ($1, $2, $3, $4, $5, 'waiting')`,
            [tenantA, runNotify, instA, defA, verA],
          );
          await client.query(
            `INSERT INTO core.queue
               (tenant_id, item_id, definition_id, installation_id, kind, run_id, generation, state, payload)
             VALUES ($1, $2, $3, $4, 'work', $5, 1, 'parked', '{"step":"await-gate"}'::jsonb)`,
            [tenantA, workNotify, defA, instA, runNotify],
          );
          await client.query(
            `INSERT INTO core.waits
               (tenant_id, wait_id, run_id, work_item_id, wait_kind, predicate, status)
             VALUES ($1, $2, $3, $4, 'signal', $5::jsonb, 'waiting')`,
            [
              tenantA,
              waitNotify,
              runNotify,
              workNotify,
              JSON.stringify({
                signalTypeKey: 'coding.hook_feedback',
                normalizedCode: 'GATE_GREEN',
                detailsMatch: { gate: 'ci' },
              }),
            ],
          );
        });

        const continuationBackend = createPgWaitContinuationBackend(coordPool, {
          resolveControllerAction: (r) => mapRecoverability(r),
        });
        const continuationController = createSignalContinuationController({
          backend: continuationBackend,
          subscriber: createPgSignalNotificationSubscriber(roleConfig('agentdb_coordinator')),
          sweepIntervalMs: 60_000, // Long sweep interval proves NOTIFY drives continuation immediately
        });
        await continuationController.start();
        try {
          const triggeringSignal = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
            ingestSignal(client, {
              tenantId: tenantA,
              sourceIdentity: 'gate:ci:run-notify',
              signalTypeKey: 'coding.hook_feedback',
              severity: 'low',
              recoverability: 'automatic_retry',
              consumerPlanes: ['coding_agent', 'controller'],
              normalizedCode: 'GATE_GREEN',
              details: { gate: 'ci', passed: true },
            }),
          );

          await waitFor(async () => {
            const count = await withTenantGucTransaction(
              coordPool,
              { scope: 'platform' },
              async (client) => {
                const r = await client.query<{ n: number }>(
                  `SELECT count(*)::int AS n FROM core.queue WHERE tenant_id = $1 AND parent_item_id = $2`,
                  [tenantA, workNotify],
                );
                return r.rows[0]?.n ?? 0;
              },
            );
            return count === 1;
          });

          await withTenantGucTransaction(coordPool, { scope: 'platform' }, async (client) => {
            // The parked predecessor is settled; its successor records that it was continued.
            const pred = await client.query<{ state: string }>(
              `SELECT state FROM core.queue WHERE tenant_id = $1 AND item_id = $2`,
              [tenantA, workNotify],
            );
            expect(pred.rows[0]).toEqual({ state: 'done' });

            const succ = await client.query<{
              work_item_id: string;
              generation: number;
              state: string;
              root_item_id: string;
              payload: Record<string, unknown>;
            }>(
              `SELECT item_id AS work_item_id, generation, state, root_item_id, payload
                 FROM core.queue
                WHERE tenant_id = $1 AND parent_item_id = $2`,
              [tenantA, workNotify],
            );
            expect(succ.rows).toHaveLength(1);
            expect(succ.rows[0]).toMatchObject({
              generation: 2,
              state: 'ready',
              root_item_id: workNotify,
              payload: {
                step: 'await-gate',
                continuation: {
                  waitId: waitNotify,
                  continuationKey: WAIT_CONTINUATION_KEY,
                  triggerKind: 'signal',
                  predecessorWorkItemId: workNotify,
                  predecessorGeneration: 1,
                },
              },
            });

            const settledWait = await client.query<{
              status: string;
              satisfied_by_signal_id: string;
              continuation_work_item_id: string;
              continuation_key: string;
            }>(
              `SELECT status, satisfied_by_signal_id, continuation_work_item_id, continuation_key
                 FROM core.waits
                WHERE tenant_id = $1 AND wait_id = $2`,
              [tenantA, waitNotify],
            );
            expect(settledWait.rows[0]).toEqual({
              status: 'satisfied',
              satisfied_by_signal_id: triggeringSignal.signal.signalId,
              continuation_work_item_id: succ.rows[0]!.work_item_id,
              continuation_key: WAIT_CONTINUATION_KEY,
            });

            // The continuation is a lifecycle change of the wait and of the run: both carry a
            // new version, as every SQL wait and run transition does (cmd_resume_task,
            // queue_continue), so a client holding the old version is fenced.
            const runState = await client.query<{ lifecycle: string; version: number }>(
              `SELECT lifecycle, version::int AS version FROM core.runs
                WHERE tenant_id = $1 AND run_id = $2`,
              [tenantA, runNotify],
            );
            expect(runState.rows[0]).toEqual({ lifecycle: 'queued', version: 2 });
            const waitVersion = await client.query<{ version: number; touched: boolean }>(
              `SELECT version::int AS version, updated_at > created_at AS touched FROM core.waits
                WHERE tenant_id = $1 AND wait_id = $2`,
              [tenantA, waitNotify],
            );
            expect(waitVersion.rows[0]).toEqual({ version: 2, touched: true });
          });
        } finally {
          await continuationController.stop();
        }

        // ------------------------------------------------------------------
        // 5B. timer || signal Concurrent Race -> EXACTLY 1 Successor
        // ------------------------------------------------------------------
        const runRace = randomUUID();
        const workRace = randomUUID();
        const waitComposite = randomUUID();
        const waitSiblingTimer = randomUUID();

        await withTenantGucTransaction(apiPool, tenantACtx, async (client) => {
          await client.query(
            `INSERT INTO core.runs (tenant_id, run_id, installation_id, definition_id, version_id, lifecycle)
             VALUES ($1, $2, $3, $4, $5, 'waiting')`,
            [tenantA, runRace, instA, defA, verA],
          );
          await client.query(
            `INSERT INTO core.queue
               (tenant_id, item_id, definition_id, installation_id, kind, run_id, generation, state, payload)
             VALUES ($1, $2, $3, $4, 'work', $5, 1, 'parked', '{"step":"race"}'::jsonb)`,
            [tenantA, workRace, defA, instA, runRace],
          );
          // Composite wait with BOTH due wake_at AND matching signal predicate.
          await client.query(
            `INSERT INTO core.waits
               (tenant_id, wait_id, run_id, work_item_id, wait_kind, predicate, wake_at, status)
             VALUES ($1, $2, $3, $4, 'composite', $5::jsonb, core.now_utc() - interval '1 second', 'waiting')`,
            [
              tenantA,
              waitComposite,
              runRace,
              workRace,
              JSON.stringify({
                mode: 'timer_or_signal',
                signal: { signalTypeKey: 'coding.hook_feedback', normalizedCode: 'RACE_SIGNAL' },
              }),
            ],
          );
          // Also attach a competing sibling pure timer wait on the exact same parked work item.
          await client.query(
            `INSERT INTO core.waits
               (tenant_id, wait_id, run_id, work_item_id, wait_kind, predicate, wake_at, status)
             VALUES ($1, $2, $3, $4, 'timer', '{}'::jsonb, core.now_utc() - interval '1 second', 'waiting')`,
            [tenantA, waitSiblingTimer, runRace, workRace],
          );
        });

        const raceSignal = await withTenantGucTransaction(apiPool, tenantACtx, (client) =>
          ingestSignal(client, {
            tenantId: tenantA,
            sourceIdentity: 'race:signal:1',
            signalTypeKey: 'coding.hook_feedback',
            severity: 'low',
            recoverability: 'automatic_retry',
            consumerPlanes: ['controller'],
            normalizedCode: 'RACE_SIGNAL',
          }),
        );

        // Fire 6 concurrent racers across signal evaluation, timer sweep, and signal sweep.
        const raceResults = await Promise.all([
          continuationBackend.evaluateSignal({
            tenantId: tenantA,
            signalId: raceSignal.signal.signalId,
          }),
          continuationBackend.sweepDueTimers(),
          continuationBackend.evaluateSignal({
            tenantId: tenantA,
            signalId: raceSignal.signal.signalId,
          }),
          continuationBackend.sweepDueTimers(),
          continuationBackend.sweepSignalWaits(),
          continuationBackend.sweepDueTimers(),
        ]);

        const continuedOutcomes = raceResults.flat().filter((o) => o.continued);
        expect(continuedOutcomes).toHaveLength(1);
        expect(continuedOutcomes[0]?.continuationKey).toBe(WAIT_CONTINUATION_KEY);
        expect(continuedOutcomes[0]?.successorGeneration).toBe(2);

        // Verify in PG17 that EXACTLY 1 generation-2 successor exists and predecessor is settled/continued.
        await withTenantGucTransaction(coordPool, { scope: 'platform' }, async (client) => {
          const successors = await client.query<{
            work_item_id: string;
            generation: number;
            state: string;
            payload: Record<string, unknown>;
          }>(
            `SELECT item_id AS work_item_id, generation, state, payload
               FROM core.queue
              WHERE tenant_id = $1 AND parent_item_id = $2`,
            [tenantA, workRace],
          );
          expect(successors.rows).toHaveLength(1);
          expect(successors.rows[0]).toMatchObject({
            generation: 2,
            state: 'ready',
            payload: {
              continuation: {
                continuationKey: WAIT_CONTINUATION_KEY,
                predecessorWorkItemId: workRace,
                predecessorGeneration: 1,
              },
            },
          });

          const pred = await client.query<{ state: string }>(
            `SELECT state FROM core.queue WHERE tenant_id = $1 AND item_id = $2`,
            [tenantA, workRace],
          );
          expect(pred.rows[0]).toEqual({ state: 'done' });

          const waitsAfter = await client.query<{
            wait_id: string;
            status: string;
            continuation_work_item_id: string | null;
            continuation_key: string | null;
          }>(
            `SELECT wait_id, status, continuation_work_item_id, continuation_key
               FROM core.waits
              WHERE tenant_id = $1 AND work_item_id = $2`,
            [tenantA, workRace],
          );
          expect(waitsAfter.rows.filter((w) => w.status === 'waiting')).toHaveLength(0);
          expect(waitsAfter.rows.filter((w) => w.continuation_work_item_id !== null)).toHaveLength(
            1,
          );
          expect(
            waitsAfter.rows.find((w) => w.continuation_work_item_id !== null)?.continuation_key,
          ).toBe(WAIT_CONTINUATION_KEY);
          // Six racers, one continuation: the continued wait and the cancelled sibling each
          // moved once (version 2), and the run moved once (version 2).
          const versions = await client.query<{ wait_id: string; version: number }>(
            `SELECT wait_id, version::int AS version FROM core.waits
              WHERE tenant_id = $1 AND work_item_id = $2 ORDER BY wait_id`,
            [tenantA, workRace],
          );
          expect(versions.rows.map((w) => w.version)).toEqual([2, 2]);
          const raceRun = await client.query<{ lifecycle: string; version: number }>(
            `SELECT lifecycle, version::int AS version FROM core.runs
              WHERE tenant_id = $1 AND run_id = $2`,
            [tenantA, runRace],
          );
          expect(raceRun.rows[0]).toEqual({ lifecycle: 'queued', version: 2 });
        });
      } finally {
        await seedPool.end();
        await apiPool.end();
        await coordPool.end();
      }
    } finally {
      await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);
});
