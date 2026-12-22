import { verifyDeploymentIdentity } from './deployment-identity.helpers.ts';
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
import {
  parseInstallationSuccessorRequest,
  parsePublishModelPriceRequest,
} from '../../packages/contracts/src/installation-control.ts';
import {
  planWorkerRotation,
  hashWorkerToken,
} from '../../packages/deployment/src/installations/index.ts';

/**
 * Spec 3 (20261218000300) on a migrated PG17: model price publication, the publication
 * commands, pool worker credentials and the atomic installation successor
 * (core.cmd_succeed_installation) on the single core.queue, including the grant carry that
 * runs only inside the succession. Set AGENTDB_TEST_EXTERNAL_PG_PORT to reuse an already
 * running server instead of starting the Docker image.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_installation_control_pg17_do_not_print';
const external = process.env['AGENTDB_TEST_EXTERNAL_PG_PORT'];
const testPort = external ?? process.env['AGENTDB_INSTALLATION_TEST_PORT'] ?? '55448';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';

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

async function adminSql(statements: readonly string[]): Promise<void> {
  const admin = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
  await admin.connect();
  try {
    for (const sql of statements) await admin.query(sql);
  } finally {
    await admin.end();
  }
}

async function migratedDatabase(containerName: string): Promise<void> {
  if (!external) await startEphemeralPostgres(containerName);
  await adminSql([
    ...provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }),
    'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;',
  ]);
  await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
}

type Row = Record<string, unknown>;
type Ctx = Parameters<typeof withTenantGucTransaction>[1];

const SUCCEED = 'SELECT core.cmd_succeed_installation($1,$2,$3::jsonb,$4,$5) AS r';
const CARRY = 'SELECT core.carry_installation_capability_grants($1,$2) AS n';

describe('PG17 definitions, installations, pools and succession (spec 3)', () => {
  it('publishes prices and succeeds an installation atomically on the single queue', async () => {
    const containerName = `agentdb-s2-${randomUUID().slice(0, 8)}`;
    try {
      await migratedDatabase(containerName);
      const pool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
      // Fixture rows of the authority tables are seeded by the superuser: the runtime roles
      // cannot write them directly.
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      seedPool.on('error', () => undefined);
      pool.on('error', () => undefined);
      const listener = new pg.Client(roleConfig('agentdb_api'));
      await listener.connect();
      const notices: Row[] = [];
      listener.on('notification', (m) => {
        if (m.channel === 'agentdb_revocation' && m.payload) notices.push(JSON.parse(m.payload));
      });
      await listener.query('LISTEN agentdb_revocation');
      try {
        const tenant = randomUUID();
        const [admin, agentA, agentB, workerP1, workerP2] = Array.from({ length: 5 }, () =>
          randomUUID(),
        );
        const [publisher, definition, versionOld, instOld, poolId] = Array.from({ length: 5 }, () =>
          randomUUID(),
        );
        const items = Array.from({ length: 5 }, () => randomUUID());
        const platform: Ctx = { scope: 'platform', principalId: admin, tenantId: tenant };
        const tenantCtx: Ctx = { scope: 'tenant', tenantId: tenant, principalId: admin };
        const succeed = (
          ctx: Ctx,
          inst: string,
          request: Row,
          key: string = randomUUID(),
        ): Promise<Row> =>
          withTenantGucTransaction(pool, ctx, async (c) => {
            const r = await c.query<{ r: Row }>(SUCCEED, [
              tenant,
              inst,
              JSON.stringify(request),
              key,
              Buffer.alloc(32, key.length),
            ]);
            return r.rows[0]!.r;
          });

        // --- model prices ---------------------------------------------------------------
        const price = parsePublishModelPriceRequest({
          priceVersion: `2026-12-eur-${randomUUID().slice(0, 8)}`,
          currency: 'EUR',
          reviewedBy: 'finance@example.test',
          rates: {
            'model-x': { inputPerMillionTokens: '2.50', outputPerMillionTokens: '10' },
          },
        });
        // Price versions are written by the platform command only (runtime roles: SELECT).
        const publish = (input: ReturnType<typeof parsePublishModelPriceRequest>) =>
          withTenantGucTransaction(pool, { scope: 'platform' }, async (c) => {
            const r = await c.query<{ r: Row }>(
              'SELECT core.cmd_publish_model_price($1, $2, $3::jsonb, $4) AS r',
              [input.priceVersion, input.currency, JSON.stringify(input.rates), input.reviewedBy],
            );
            return r.rows[0]!.r;
          });
        const p1 = await publish(price);
        expect(p1['deduplicated']).toBe(false);
        // Same canonical content digest as the TypeScript canonical JSON (sorted keys).
        expect(p1['contentSha256']).toBe(
          createHash('sha256')
            .update(JSON.stringify({ currency: price.currency, rates: price.rates }))
            .digest('hex'),
        );
        const p2 = await publish(price);
        expect(p2).toMatchObject({ deduplicated: true, contentSha256: p1['contentSha256'] });
        await expect(
          publish({
            ...price,
            rates: { 'model-x': { inputPerMillionTokens: '9', outputPerMillionTokens: '9' } },
          }),
        ).rejects.toThrow();
        const usd = await publish({
          ...price,
          priceVersion: `${price.priceVersion}-usd`,
          currency: 'USD',
        });
        expect(usd['currency']).toBe('USD');
        expect(() => parsePublishModelPriceRequest({ ...price, currency: 'GBP' })).toThrow();

        // --- seed installation ---------------------------------------------------------
        const oldTok = planWorkerRotation(['w1', 'w2']);
        await withTenantGucTransaction(seedPool, platform, async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1,$2,'T S2')`,
            [tenant, `t-s2-${tenant.slice(0, 8)}`],
          );
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1,'platform_admin','Admin'), ($2,'agent','Agent A'), ($3,'agent','Agent B'),
                    ($4,'service','Worker 1'), ($5,'service','Worker 2')`,
            [admin, agentA, agentB, workerP1, workerP2],
          );
          await c.query(
            `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name) VALUES ($1,$2,'pub-s2','Pub')`,
            [tenant, publisher],
          );
          await c.query(
            `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name) VALUES ($1,$2,$3,'svc','Svc')`,
            [tenant, definition, publisher],
          );
          await c.query(
            `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version, config_fingerprint)
             VALUES ($1,$2,$3,'1.0.0',jsonb_build_object('manifestSha256',repeat('d',64)))`,
            [tenant, versionOld, definition],
          );
          await c.query(
            `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id) VALUES ($1,$2,$3,$4,$5)`,
            [tenant, instOld, definition, versionOld, agentA],
          );
          await c.query(
            `INSERT INTO core.deployment_pools (tenant_id, pool_id, slug, display_name) VALUES ($1,$2,'pool-s2','Pool')`,
            [tenant, poolId],
          );
          await c.query(
            `INSERT INTO core.agent_deployments (tenant_id, definition_id, installation_id, pool_id) VALUES ($1,$2,$3,$4)`,
            [tenant, definition, instOld, poolId],
          );
          await c.query(
            `INSERT INTO core.pool_workers (tenant_id, pool_id, principal_id, worker_name, token_sha256)
             VALUES ($1,$2,$3,'w1',decode($5,'hex')), ($1,$2,$4,'w2',decode($6,'hex'))`,
            [
              tenant,
              poolId,
              workerP1,
              workerP2,
              oldTok.rotation[0]!.tokenSha256,
              oldTok.rotation[1]!.tokenSha256,
            ],
          );
          // Agent A holds three live grants. Agent B, the successor principal, already holds a
          // revoked messages.read for the same scope: that grant must stay revoked.
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope, revoked_at)
             VALUES ($1,$2,'artifacts.write','{}',NULL), ($1,$2,'cases.read','{}',NULL),
                    ($1,$2,'messages.read','{"recipientId":"ops"}',NULL),
                    ($1,$3,'messages.read','{"recipientId":"ops"}',clock_timestamp())`,
            [tenant, agentA, agentB],
          );
          await c.query(
            `INSERT INTO core.usage_budget_counters
               (scope_type, tenant_id, scope_id, window_kind, window_start, window_end, currency, token_limit, tokens_used)
             VALUES ('agent',$1,$2,'monthly', now() - interval '1 day', now() + interval '29 days','EUR',1000000,4242)`,
            [tenant, instOld],
          );
          const states = ['ready', 'held', 'claimed', 'parked', 'done'];
          for (let i = 0; i < items.length; i += 1)
            await c.query(
              `INSERT INTO core.queue (tenant_id, item_id, definition_id, installation_id, kind, external_key, state, hold_reason)
               VALUES ($1,$2,$3,$4,'work',$5,$6,$7)`,
              [
                tenant,
                items[i],
                definition,
                instOld,
                `k-${i}`,
                states[i],
                states[i] === 'held' ? 'fixture hold' : null,
              ],
            );
        });

        // --- invalid requests are rejected and leave everything untouched ----------------
        const next = planWorkerRotation(['w1', 'w2']);
        const digest = `sha256:${'a'.repeat(64)}`;
        const body = (workerTokens: unknown, extra: Row = {}): Row => {
          const parsed = parseInstallationSuccessorRequest(instOld, {
            semanticVersion: '2.0.0',
            policySetDigest: digest,
            hookSpecDigest: `sha256:${'b'.repeat(64)}`,
            modelId: 'model-x',
            promptDigest: `sha256:${'c'.repeat(64)}`,
            workerTokens,
            ...extra,
          }) as unknown as Row;
          return parsed;
        };
        await expect(succeed(platform, instOld, body([next.rotation[0]]))).rejects.toThrow(
          /validation_failed/,
        );
        await expect(succeed(tenantCtx, instOld, body(next.rotation))).rejects.toThrow(
          /permission_denied/,
        );
        const unchanged = await seedPool.query(
          `SELECT count(*)::int AS n FROM core.agent_installations WHERE tenant_id=$1`,
          [tenant],
        );
        expect(unchanged.rows[0]).toEqual({ n: 1 });
        expect(() => body([next.rotation[0], next.rotation[0]])).toThrow();

        // --- successor -----------------------------------------------------------------
        notices.length = 0;
        const key = randomUUID();
        const request = body(next.rotation, { principalId: agentB });
        const result = await succeed(platform, instOld, request, key);
        const instNew = result['installationId'] as string;
        expect(instNew).not.toBe(instOld);
        expect(result).toMatchObject({
          predecessorInstallationId: instOld,
          definitionId: definition,
          rotatedWorkers: ['w1', 'w2'],
          handedOffQueueItems: 2,
          carriedGrants: 2,
          carriedBudgetCounters: 1,
          predecessorLifecycle: 'draining',
        });
        expect(result).not.toHaveProperty('queueName');
        // A replay with the same key returns the original result and changes nothing.
        expect(await succeed(platform, instOld, request, key)).toEqual(result);
        const fp = result['configFingerprint'] as Row;
        expect(Object.keys(fp).sort()).toEqual([
          'agent_version_id',
          'hook_spec_digest',
          'model_id',
          'policy_set_digest',
          'prompt_digest',
          'released_at',
        ]);
        expect(fp['agent_version_id']).toBe(result['versionId']);

        const state = await withTenantGucTransaction(pool, tenantCtx, async (c) => ({
          deployments: (
            await c.query(
              `SELECT installation_id, lifecycle, pool_id FROM core.agent_deployments WHERE tenant_id=$1 AND definition_id=$2 ORDER BY created_at`,
              [tenant, definition],
            )
          ).rows,
          installs: (
            await c.query(
              `SELECT installation_id, lifecycle, successor_of_installation_id, principal_id FROM core.agent_installations WHERE tenant_id=$1 ORDER BY created_at`,
              [tenant],
            )
          ).rows,
          items: (
            await c.query(
              `SELECT external_key, state, installation_id FROM core.queue WHERE tenant_id=$1 ORDER BY external_key`,
              [tenant],
            )
          ).rows,
          budget: (
            await c.query(
              `SELECT scope_id, tokens_used::int AS used, token_limit::int AS lim FROM core.usage_budget_counters WHERE tenant_id=$1`,
              [tenant],
            )
          ).rows,
          workers: (
            await c.query(
              `SELECT worker_name, encode(token_sha256,'hex') AS h, status FROM core.pool_workers WHERE tenant_id=$1 ORDER BY worker_name`,
              [tenant],
            )
          ).rows,
          version: (
            await c.query(
              `SELECT config_fingerprint FROM core.agent_versions WHERE version_id=$1 AND tenant_id=$2`,
              [result['versionId'], tenant],
            )
          ).rows,
        }));
        // one queue: exactly one active deployment, on the same pool
        expect(state.deployments).toEqual([
          { installation_id: instOld, lifecycle: 'retired', pool_id: poolId },
          { installation_id: instNew, lifecycle: 'active', pool_id: poolId },
        ]);
        expect(state.installs).toEqual([
          {
            installation_id: instOld,
            lifecycle: 'draining',
            successor_of_installation_id: null,
            principal_id: agentA,
          },
          {
            installation_id: instNew,
            lifecycle: 'active',
            successor_of_installation_id: instOld,
            principal_id: agentB,
          },
        ]);
        // unclaimed rows are handed off by installation_id; claimed and parked rows stay with
        // the draining predecessor, finished rows are not touched
        expect(state.items).toEqual([
          { external_key: 'k-0', state: 'ready', installation_id: instNew },
          { external_key: 'k-1', state: 'held', installation_id: instNew },
          { external_key: 'k-2', state: 'claimed', installation_id: instOld },
          { external_key: 'k-3', state: 'parked', installation_id: instOld },
          { external_key: 'k-4', state: 'done', installation_id: instOld },
        ]);
        expect(state.budget).toEqual([{ scope_id: instNew, used: 4242, lim: 1000000 }]);
        // token rotation: new hashes live, old hashes gone
        expect(state.workers.map((w) => w['h'])).toEqual(next.rotation.map((r) => r.tokenSha256));
        expect(
          state.workers.some((w) => oldTok.rotation.some((o) => o.tokenSha256 === w['h'])),
        ).toBe(false);
        expect(hashWorkerToken(next.tokens['w1']!)).toBe(state.workers[0]!['h']);
        expect(state.version[0]!['config_fingerprint']).toMatchObject({
          model_id: 'model-x',
          manifestSha256: 'd'.repeat(64),
        });
        // revocation NOTIFY for each rotated worker principal
        await new Promise((r) => setTimeout(r, 300));
        const workerNotices = notices.filter((n) => n['table'] === 'pool_workers');
        expect(workerNotices.map((n) => n['principalId']).sort()).toEqual(
          [workerP1, workerP2].sort(),
        );
        expect(workerNotices.every((n) => n['tenantId'] === tenant)).toBe(true);
        // the only other notices are the grant inserts for the successor principal
        expect(
          notices
            .filter((n) => n['table'] !== 'pool_workers')
            .every((n) => n['table'] === 'capability_grants' && n['principalId'] === agentB),
        ).toBe(true);

        // --- the grant carry runs once, inside the succession (H1) ------------------------
        const successorGrants = `SELECT capability, scope, revoked_at IS NOT NULL AS revoked
            FROM core.capability_grants WHERE tenant_id = $1 AND principal_id = $2
           ORDER BY capability`;
        expect((await seedPool.query(successorGrants, [tenant, agentB])).rows).toEqual([
          { capability: 'artifacts.write', scope: {}, revoked: false },
          { capability: 'cases.read', scope: {}, revoked: false },
          { capability: 'messages.read', scope: { recipientId: 'ops' }, revoked: true },
        ]);
        await seedPool.query(
          `UPDATE core.capability_grants SET revoked_at = clock_timestamp()
            WHERE tenant_id = $1 AND principal_id = $2 AND capability = 'cases.read'`,
          [tenant, agentB],
        );
        for (const role of ['agentdb_api', 'agentdb_coordinator', 'agentdb_queue_api']) {
          const { rows } = await seedPool.query(
            `SELECT has_function_privilege($1,
               'core.carry_installation_capability_grants(uuid,uuid)', 'EXECUTE') AS ok`,
            [role],
          );
          expect(rows[0]).toEqual({ ok: false });
        }
        // 1. a later call is refused: no runtime role may execute it, and even the owner
        //    path refuses outside the transaction that created the successor
        await expect(
          withTenantGucTransaction(pool, platform, (c) => c.query(CARRY, [tenant, instNew])),
        ).rejects.toThrow(/permission denied/);
        await expect(
          withTenantGucTransaction(seedPool, platform, (c) => c.query(CARRY, [tenant, instNew])),
        ).rejects.toThrow(/not_found/);
        // 2. a call from another transaction that touches the successor row carries 0 grants
        const again = await withTenantGucTransaction(seedPool, platform, async (c) => {
          await c.query(
            `UPDATE core.agent_installations SET updated_at = clock_timestamp()
              WHERE tenant_id = $1 AND installation_id = $2`,
            [tenant, instNew],
          );
          return (await c.query<{ n: number }>(CARRY, [tenant, instNew])).rows[0]?.n;
        });
        expect(again).toBe(0);
        // 3. the grant revoked on the successor after the handover stays revoked
        expect((await seedPool.query(successorGrants, [tenant, agentB])).rows).toEqual([
          { capability: 'artifacts.write', scope: {}, revoked: false },
          { capability: 'cases.read', scope: {}, revoked: true },
          { capability: 'messages.read', scope: { recipientId: 'ops' }, revoked: true },
        ]);

        // predecessor is no longer active: cannot be succeeded twice
        await expect(
          succeed(
            platform,
            instOld,
            body(planWorkerRotation(['w1', 'w2']).rotation, { semanticVersion: '3.0.0' }),
          ),
        ).rejects.toThrow(/invalid_transition/);
        // the successor with the same principal keeps its grants and counts the live ones
        const third = await succeed(
          platform,
          instNew,
          body(planWorkerRotation(['w1', 'w2']).rotation, { semanticVersion: '3.0.0' }),
        );
        expect(third).toMatchObject({
          predecessorInstallationId: instNew,
          carriedGrants: 1,
          handedOffQueueItems: 2,
          predecessorLifecycle: 'retired',
        });
      } finally {
        await listener.end().catch(() => undefined);
        await seedPool.end();
        await pool.end();
      }
    } finally {
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);

  it('publishes through the platform commands and authenticates a rotated worker', async () => {
    const containerName = 'agentdb-s2-publish-' + randomUUID().slice(0, 8);
    try {
      await migratedDatabase(containerName);
      const pool = new pg.Pool(roleConfig('agentdb_api'));
      const seedPool = new pg.Pool({
        ...roleConfig('agentdb_local', 'replace-me-local-only'),
        max: 2,
      });
      seedPool.on('error', () => undefined);
      try {
        const tenantId = randomUUID(),
          actorPrincipalId = randomUUID(),
          agentPrincipalId = randomUUID(),
          principalId = randomUUID();
        const platform: Ctx = { scope: 'platform', principalId: actorPrincipalId, tenantId };
        await withTenantGucTransaction(seedPool, platform, async (c) => {
          await c.query(
            "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,$2,'Deployment')",
            [tenantId, 'test-' + tenantId],
          );
          await c.query(
            "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'platform_admin','Admin'),($2,'agent','Agent'),($3,'service','Worker')",
            [actorPrincipalId, agentPrincipalId, principalId],
          );
        });
        const call = (fn: string, args: unknown[], key = randomUUID(), ctx: Ctx = platform) =>
          withTenantGucTransaction(pool, ctx, async (c) => {
            const params = [...args, key, Buffer.alloc(32, 7)];
            const placeholders = params.map((_, i) => `$${i + 1}`).join(',');
            return (await c.query<{ r: Row }>(`SELECT core.${fn}(${placeholders}) AS r`, params))
              .rows[0]!.r;
          });

        const publisherId = randomUUID();
        const key = randomUUID();
        const pub = await call('cmd_create_publisher', [publisherId, 'sample', 'Sample'], key);
        expect(pub).toMatchObject({ publisherId, slug: 'sample', status: 'active' });
        expect(await call('cmd_create_publisher', [publisherId, 'sample', 'Sample'], key)).toEqual(
          pub,
        );
        await expect(
          call('cmd_create_publisher', [randomUUID(), 'sample', 'Sample']),
        ).rejects.toThrow(/conflict/);
        await expect(
          call('cmd_create_publisher', [randomUUID(), 'other', 'Other'], randomUUID(), {
            scope: 'tenant',
            tenantId,
            principalId: actorPrincipalId,
          }),
        ).rejects.toThrow(/permission_denied/);

        // A stable key that starts with a digit keeps its value; the slug gets a prefix.
        const definitionId = randomUUID();
        const stableKey = '7e0c2a4e-sample';
        expect(
          await call('cmd_create_agent_definition', [
            definitionId,
            publisherId,
            stableKey,
            'Sample',
          ]),
        ).toMatchObject({ definitionId, stableKey });
        const versionId = randomUUID();
        await call('cmd_create_agent_version', [
          versionId,
          definitionId,
          '1',
          'a'.repeat(64),
          'b'.repeat(64),
        ]);
        await expect(
          call('cmd_create_agent_version', [
            randomUUID(),
            definitionId,
            '2',
            'not-a-digest',
            'b'.repeat(64),
          ]),
        ).rejects.toThrow(/validation_failed/);
        const installationId = randomUUID();
        await call('cmd_create_installation', [
          installationId,
          tenantId,
          definitionId,
          versionId,
          agentPrincipalId,
        ]);
        await expect(
          call('cmd_create_installation', [
            randomUUID(),
            tenantId,
            definitionId,
            versionId,
            principalId,
          ]),
        ).rejects.toThrow(/not_found/);
        const poolId = randomUUID();
        await call('cmd_create_pool', [poolId, definitionId, versionId, 'sample']);
        const workerId = randomUUID();
        await call('cmd_create_pool_worker', [workerId, poolId, principalId]);
        const deploymentId = randomUUID();
        expect(
          await call('cmd_create_deployment', [deploymentId, tenantId, installationId, poolId]),
        ).toMatchObject({ deploymentId, installationId, poolId, status: 'active' });
        await expect(
          call('cmd_create_deployment', [randomUUID(), tenantId, installationId, poolId]),
        ).rejects.toThrow(/conflict/);

        const catalog = await seedPool.query(
          `SELECT d.slug, d.stable_key, p.definition_id, p.version_id, w.worker_name,
                  dep.definition_id AS deployed_definition
             FROM core.agent_definitions d
             JOIN core.deployment_pools p USING (tenant_id, definition_id)
             JOIN core.pool_workers w USING (tenant_id, pool_id)
             JOIN core.agent_deployments dep USING (tenant_id, pool_id)
            WHERE d.tenant_id = $1`,
          [tenantId],
        );
        expect(catalog.rows).toEqual([
          {
            slug: `id-${stableKey}`,
            stable_key: stableKey,
            definition_id: definitionId,
            version_id: versionId,
            worker_name: 'cogit-worker',
            deployed_definition: definitionId,
          },
        ]);

        // The created worker has no usable bearer until the first successor installs one.
        const resolve = async (token: string) =>
          (
            await pool.query<{ r: Row | null }>(
              `SELECT core.resolve_worker_credential(decode($1,'hex')) AS r`,
              [hashWorkerToken(token)],
            )
          ).rows[0]!.r;
        expect(await resolve(randomUUID())).toBeNull();
        const rotation = planWorkerRotation(['cogit-worker']);
        const digest = 'sha256:' + 'c'.repeat(64);
        const successor = await call('cmd_succeed_installation', [
          tenantId,
          installationId,
          JSON.stringify({
            semanticVersion: '2',
            policySetDigest: digest,
            hookSpecDigest: digest,
            promptDigest: digest,
            modelId: 'disabled',
            workerTokens: rotation.rotation,
          }),
        ]);
        expect(successor).toMatchObject({
          predecessorInstallationId: installationId,
          rotatedWorkers: ['cogit-worker'],
          predecessorLifecycle: 'retired',
        });
        const token = rotation.tokens['cogit-worker']!;
        expect(await resolve(token)).toEqual({
          workerPrincipalId: principalId,
          tenantId,
          workerId,
          poolId,
        });
        const accepts = async () =>
          (
            await seedPool.query(
              `SELECT core.deployment_accepts_work($1, deployment_id) AS ok
                 FROM core.agent_deployments WHERE tenant_id = $1 ORDER BY created_at`,
              [tenantId],
            )
          ).rows.map((r) => r['ok']);
        expect(await accepts()).toEqual([false, true]);
        // An active deployment of a retired installation accepts no work.
        await seedPool.query(
          `UPDATE core.agent_installations SET lifecycle = 'retired'
            WHERE tenant_id = $1 AND installation_id = $2`,
          [tenantId, successor['installationId']],
        );
        expect(await accepts()).toEqual([false, false]);
        expect(await resolve(token)).toBeNull();
        await seedPool.query(
          `UPDATE core.agent_installations SET lifecycle = 'active'
            WHERE tenant_id = $1 AND installation_id = $2`,
          [tenantId, successor['installationId']],
        );
        expect(await resolve(token)).not.toBeNull();
        // Without an active deployment on its pool the worker does not authenticate.
        await seedPool.query(
          `UPDATE core.agent_deployments SET lifecycle = 'retired' WHERE tenant_id = $1`,
          [tenantId],
        );
        expect(await resolve(token)).toBeNull();
      } finally {
        await seedPool.end();
        await pool.end();
      }
    } finally {
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);

  it('keeps no queue name and no cohort state in the spec 3 schema', async () => {
    const containerName = 'agentdb-s2-schema-' + randomUUID().slice(0, 8);
    try {
      await migratedDatabase(containerName);
      const admin = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
      await admin.connect();
      try {
        const columns = await admin.query(
          `SELECT table_name FROM information_schema.columns
            WHERE table_schema = 'core' AND column_name = 'queue_name'
              AND table_name IN ('agent_definitions', 'agent_deployments')`,
        );
        expect(columns.rows).toEqual([]);
        const cohort = await admin.query(
          `SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'core'
              AND p.proname IN ('cmd_transition_agent_cohort', 'retain_agent_cohort',
                                'retire_agent_cohort', 'transition_agent_cohort_rows',
                                'worker_queue_names')`,
        );
        expect(cohort.rows).toEqual([]);
        const lifecycles = await admin.query(
          `SELECT conrelid::regclass::text AS t, pg_get_constraintdef(oid) AS def
             FROM pg_constraint
            WHERE conname IN ('agent_installations_lifecycle_check',
                              'agent_deployments_lifecycle_check')
            ORDER BY 1`,
        );
        expect(lifecycles.rows).toEqual([
          {
            t: 'core.agent_deployments',
            def: "CHECK ((lifecycle = ANY (ARRAY['active'::text, 'retired'::text])))",
          },
          {
            t: 'core.agent_installations',
            def: "CHECK ((lifecycle = ANY (ARRAY['active'::text, 'draining'::text, 'retired'::text])))",
          },
        ]);
      } finally {
        await admin.end();
      }
    } finally {
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180_000);
});

it(
  'uses an explicit active administrator for real module transactions and local setup',
  verifyDeploymentIdentity,
  120_000,
);
