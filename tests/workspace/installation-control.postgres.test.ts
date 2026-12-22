import {
  createCommandPort,
  bootstrapLocalTestAdmin,
  createWorkerResolver,
  createApiRequestUnitOfWork,
  withQueueTransaction,
} from '../../packages/database/src/index.ts';
import {
  loadDeploymentConfig,
  createPoolWorkerCredentialVerifier,
} from '../../packages/deployment/src/index.ts';
import { moduleControlRuntime } from '../../services/agentdb/src/wiring/module-control.ts';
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
import { dispatchInstallationControlCommand } from '../../packages/database/src/commands/installation-control.ts';
import {
  parseInstallationSuccessorRequest,
  parsePublishModelPriceRequest,
} from '../../packages/contracts/src/installation-control.ts';
import {
  planWorkerRotation,
  hashWorkerToken,
} from '../../packages/deployment/src/installations/index.ts';

/**
 * Slice 2B on a migrated PG17 as agentdb_api: model price publication and atomic
 * single-queue installation successor. Set AGENTDB_TEST_EXTERNAL_PG_PORT to reuse an
 * already running server instead of starting the Docker image.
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

type Row = Record<string, unknown>;

describe('PG17 admin model prices and atomic installation successor (2B)', () => {
  it('publishes prices and rotates an installation atomically on the single logical queue', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const containerName = `agentdb-2b-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(containerName);
      await adminSql([
        ...provisionRoleStatements(env),
        'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;',
      ]);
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
      await Promise.all([bootstrapLocalTestAdmin(pool), bootstrapLocalTestAdmin(pool)]);
      const { rows } = await pool.query(`SELECT principal_id FROM core.principal_identities
        WHERE issuer = 'agentdb.local' AND subject = 'platform-admin'`);
      expect(rows).toHaveLength(1);
      const listener = new pg.Client(roleConfig('agentdb_api'));
      await listener.connect();
      const notices: Row[] = [];
      listener.on('notification', (m) => {
        if (m.channel === 'agentdb_revocation' && m.payload) notices.push(JSON.parse(m.payload));
      });
      await listener.query('LISTEN agentdb_revocation');
      try {
        const tenant = randomUUID();
        const agentA = randomUUID();
        const workerP1 = randomUUID();
        const workerP2 = randomUUID();
        const [publisher, definition, versionOld, instOld, poolId] = Array.from({ length: 5 }, () =>
          randomUUID(),
        );
        const items = [randomUUID(), randomUUID(), randomUUID()];
        const platform = { scope: 'platform' as const };
        const ctx = { scope: 'tenant' as const, tenantId: tenant, principalId: agentA };
        const run = (name: string, input: Record<string, unknown>) =>
          withTenantGucTransaction(pool, ctx, (client) => {
            const r = dispatchInstallationControlCommand(client, name, input);
            if (!r) throw new Error(`unhandled ${name}`);
            return r as Promise<Row>;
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
        const p1 = await withTenantGucTransaction(
          pool,
          platform,
          (c) =>
            dispatchInstallationControlCommand(
              c,
              'admin.model-prices.publish',
              price,
            ) as Promise<Row>,
        );
        expect(p1['deduplicated']).toBe(false);
        const p2 = await withTenantGucTransaction(
          pool,
          platform,
          (c) =>
            dispatchInstallationControlCommand(
              c,
              'admin.model-prices.publish',
              price,
            ) as Promise<Row>,
        );
        expect(p2).toMatchObject({ deduplicated: true, contentSha256: p1['contentSha256'] });
        await expect(
          withTenantGucTransaction(
            pool,
            platform,
            (c) =>
              dispatchInstallationControlCommand(c, 'admin.model-prices.publish', {
                ...price,
                rates: { 'model-x': { inputPerMillionTokens: '9', outputPerMillionTokens: '9' } },
              }) as Promise<Row>,
          ),
        ).rejects.toThrow();
        const usd = await withTenantGucTransaction(
          pool,
          platform,
          (c) =>
            dispatchInstallationControlCommand(c, 'admin.model-prices.publish', {
              ...price,
              priceVersion: `${price.priceVersion}-usd`,
              currency: 'USD',
            }) as Promise<Row>,
        );
        expect(usd['currency']).toBe('USD');
        expect(() => parsePublishModelPriceRequest({ ...price, currency: 'GBP' })).toThrow();

        // --- seed installation ---------------------------------------------------------
        const oldTok = planWorkerRotation(['w1', 'w2']);
        await withTenantGucTransaction(seedPool, platform, async (c) => {
          await c.query(
            `INSERT INTO core.tenants (tenant_id, slug, display_name) VALUES ($1,$2,'T 2B')`,
            [tenant, `t-2b-${tenant.slice(0, 8)}`],
          );
          await c.query(
            `INSERT INTO core.principals (principal_id, kind, display_name)
             VALUES ($1,'agent','Agent A'), ($2,'service','Worker 1'), ($3,'service','Worker 2')`,
            [agentA, workerP1, workerP2],
          );
          await c.query(
            `INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name) VALUES ($1,$2,'pub-2b','Pub')`,
            [tenant, publisher],
          );
          await c.query(
            `INSERT INTO core.agent_definitions (tenant_id, definition_id, publisher_id, slug, display_name, queue_name) VALUES ($1,$2,$3,'svc','Svc','svc.2b.queue')`,
            [tenant, definition, publisher],
          );
          await c.query(
            `INSERT INTO core.agent_versions (tenant_id, version_id, definition_id, semantic_version) VALUES ($1,$2,$3,'1.0.0')`,
            [tenant, versionOld, definition],
          );
          await c.query(
            `INSERT INTO core.agent_installations (tenant_id, installation_id, definition_id, version_id, principal_id) VALUES ($1,$2,$3,$4,$5)`,
            [tenant, instOld, definition, versionOld, agentA],
          );
          await c.query(
            `INSERT INTO core.deployment_pools (tenant_id, pool_id, slug, display_name) VALUES ($1,$2,'pool-2b','Pool')`,
            [tenant, poolId],
          );
          await c.query(
            `INSERT INTO core.agent_deployments (tenant_id, definition_id, installation_id, pool_id, queue_name) VALUES ($1,$2,$3,$4,'svc.2b.queue')`,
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
          await c.query(
            `INSERT INTO core.capability_grants (tenant_id, principal_id, capability) VALUES ($1,$2,'artifacts.write'), ($1,$2,'cases.read')`,
            [tenant, agentA],
          );
          await c.query(
            `INSERT INTO core.usage_budget_counters
               (scope_type, tenant_id, scope_id, window_kind, window_start, window_end, currency, token_limit, tokens_used)
             VALUES ('agent',$1,$2,'monthly', now() - interval '1 day', now() + interval '29 days','EUR',1000000,4242)`,
            [tenant, instOld],
          );
          const states = ['queued', 'retry', 'processing'];
          for (let i = 0; i < items.length; i += 1)
            await c.query(
              `INSERT INTO core.processing_items (tenant_id, processing_id, definition_id, installation_id, queue_name, external_key, state)
               VALUES ($1,$2,$3,$4,'svc.2b.queue',$5,$6)`,
              [tenant, items[i], definition, instOld, `k-${i}`, states[i]],
            );
        });

        // --- invalid rotation sets are rejected and leave everything untouched -----------
        const next = planWorkerRotation(['w1', 'w2']);
        const digest = `sha256:${'a'.repeat(64)}`;
        const body = (workerTokens: unknown) =>
          parseInstallationSuccessorRequest(instOld, {
            semanticVersion: '2.0.0',
            policySetDigest: digest,
            hookSpecDigest: `sha256:${'b'.repeat(64)}`,
            modelId: 'model-x',
            promptDigest: `sha256:${'c'.repeat(64)}`,
            workerTokens,
          });
        await expect(
          run('admin.installations.successor', { tenantId: tenant, ...body([next.rotation[0]]) }),
        ).rejects.toThrow();
        const unchanged = await withTenantGucTransaction(pool, ctx, (c) =>
          c.query(`SELECT count(*)::int AS n FROM core.agent_installations WHERE tenant_id=$1`, [
            tenant,
          ]),
        );
        expect(unchanged.rows[0]).toEqual({ n: 1 });
        expect(() => body([next.rotation[0], next.rotation[0]])).toThrow();

        // --- successor -----------------------------------------------------------------
        notices.length = 0;
        const result = await run('admin.installations.successor', {
          tenantId: tenant,
          ...body(next.rotation),
        });
        const instNew = result['installationId'] as string;
        expect(instNew).not.toBe(instOld);
        expect(result).toMatchObject({
          predecessorInstallationId: instOld,
          queueName: 'svc.2b.queue',
          rotatedWorkers: ['w1', 'w2'],
          handedOffProcessingItems: 2,
          carriedGrants: 2,
          carriedBudgetCounters: 1,
          predecessorLifecycle: 'draining',
        });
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

        const state = await withTenantGucTransaction(pool, ctx, async (c) => ({
          deployments: (
            await c.query(
              `SELECT installation_id, lifecycle, queue_name FROM core.agent_deployments WHERE tenant_id=$1 AND definition_id=$2 ORDER BY created_at`,
              [tenant, definition],
            )
          ).rows,
          installs: (
            await c.query(
              `SELECT installation_id, lifecycle, successor_of_installation_id FROM core.agent_installations WHERE tenant_id=$1 ORDER BY created_at`,
              [tenant],
            )
          ).rows,
          items: (
            await c.query(
              `SELECT external_key, state, installation_id, queue_name FROM core.processing_items WHERE tenant_id=$1 ORDER BY external_key`,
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
        // single logical queue: exactly one active deployment, same queue name
        expect(state.deployments.filter((d) => d['lifecycle'] === 'active')).toEqual([
          { installation_id: instNew, lifecycle: 'active', queue_name: 'svc.2b.queue' },
        ]);
        expect(state.installs).toEqual([
          { installation_id: instOld, lifecycle: 'draining', successor_of_installation_id: null },
          { installation_id: instNew, lifecycle: 'active', successor_of_installation_id: instOld },
        ]);
        // unclaimed handed off; the in-flight item stays with the draining predecessor
        expect(state.items).toEqual([
          {
            external_key: 'k-0',
            state: 'queued',
            installation_id: instNew,
            queue_name: 'svc.2b.queue',
          },
          {
            external_key: 'k-1',
            state: 'retry',
            installation_id: instNew,
            queue_name: 'svc.2b.queue',
          },
          {
            external_key: 'k-2',
            state: 'processing',
            installation_id: instOld,
            queue_name: 'svc.2b.queue',
          },
        ]);
        expect(state.budget).toEqual([{ scope_id: instNew, used: 4242, lim: 1000000 }]);
        // token rotation: new hashes live, old hashes gone
        expect(state.workers.map((w) => w['h'])).toEqual(next.rotation.map((r) => r.tokenSha256));
        expect(
          state.workers.some((w) => oldTok.rotation.some((o) => o.tokenSha256 === w['h'])),
        ).toBe(false);
        expect(hashWorkerToken(next.tokens['w1']!)).toBe(state.workers[0]!['h']);
        expect(state.version[0]!['config_fingerprint']).toMatchObject({ model_id: 'model-x' });
        // revocation NOTIFY for each rotated worker principal
        await new Promise((r) => setTimeout(r, 300));
        expect(notices.map((n) => n['principalId']).sort()).toEqual([workerP1, workerP2].sort());
        expect(
          notices.every((n) => n['table'] === 'pool_workers' && n['tenantId'] === tenant),
        ).toBe(true);

        // The grant carry runs once, inside the succession. A later call is refused, and a
        // call in a transaction that touches the successor adds nothing and does not restore
        // a grant revoked on the successor.
        const successorGrants = `SELECT g.capability, g.revoked_at IS NOT NULL AS revoked
            FROM core.capability_grants g JOIN core.agent_installations i
              ON i.tenant_id = g.tenant_id AND i.principal_id = g.principal_id
           WHERE g.tenant_id = $1 AND i.installation_id = $2 ORDER BY g.capability`;
        await seedPool.query(
          `UPDATE core.capability_grants g SET revoked_at = clock_timestamp()
             FROM core.agent_installations i
            WHERE i.tenant_id = g.tenant_id AND i.principal_id = g.principal_id
              AND g.tenant_id = $1 AND i.installation_id = $2 AND g.capability = 'cases.read'`,
          [tenant, instNew],
        );
        await expect(
          withTenantGucTransaction(pool, ctx, (c) =>
            c.query('SELECT core.carry_installation_capability_grants($1, $2)', [tenant, instNew]),
          ),
        ).rejects.toThrow(/not_found/);
        const again = await withTenantGucTransaction(pool, ctx, async (c) => {
          await c.query(
            `UPDATE core.agent_installations SET updated_at = clock_timestamp()
              WHERE tenant_id = $1 AND installation_id = $2`,
            [tenant, instNew],
          );
          return (
            await c.query<{ n: number }>(
              'SELECT core.carry_installation_capability_grants($1, $2) AS n',
              [tenant, instNew],
            )
          ).rows[0]?.n;
        });
        expect(again).toBe(0);
        expect((await seedPool.query(successorGrants, [tenant, instNew])).rows).toEqual([
          { capability: 'artifacts.write', revoked: false },
          { capability: 'cases.read', revoked: true },
        ]);

        // predecessor is no longer active: cannot be succeeded twice
        await expect(
          run('admin.installations.successor', {
            tenantId: tenant,
            ...parseInstallationSuccessorRequest(instOld, {
              semanticVersion: '3.0.0',
              policySetDigest: digest,
              hookSpecDigest: digest,
              modelId: 'model-x',
              promptDigest: digest,
              workerTokens: planWorkerRotation(['w1', 'w2']).rotation,
            }),
          }),
        ).rejects.toThrow();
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
  it('provisions through command ports, applies a module and authenticates a rotated worker', async () => {
    const containerName = 'agentdb-deploy-' + randomUUID().slice(0, 8);
    const pool = new pg.Pool(roleConfig('agentdb_api'));
    // Fixture rows of the authority tables are seeded by the superuser: the runtime roles
    // cannot write them directly.
    const seedPool = new pg.Pool({
      ...roleConfig('agentdb_local', 'replace-me-local-only'),
      max: 2,
    });
    seedPool.on('error', () => undefined);
    const queue = new pg.Pool(roleConfig('agentdb_queue_api'));
    try {
      if (!external) await startEphemeralPostgres(containerName);
      await adminSql([
        ...provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }),
        'GRANT CREATE ON DATABASE agentdb TO agentdb_owner',
      ]);
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
      const tenantId = randomUUID(),
        actorPrincipalId = randomUUID(),
        agentPrincipalId = randomUUID(),
        principalId = randomUUID();
      const platform = { scope: 'platform' as const, principalId: actorPrincipalId, tenantId };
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
      const config = loadDeploymentConfig({
        env: { AGENTDB_PG_HOST: '127.0.0.1', POSTGRES_HOST_PORT: testPort, POSTGRES_DB: 'agentdb' },
      }).config;
      const moduleControl = moduleControlRuntime(config, {
        AGENTDB_DEPLOYMENT_MODE: 'test',
        AGENTDB_PASSWORD_agentdb_migrator: CANARY,
      });
      const command = (name: string, input: Row, key = randomUUID()) =>
        withTenantGucTransaction(
          pool,
          platform,
          (c) =>
            createCommandPort(c, { moduleControl }).execute({
              name: 'admin.' + name,
              input: { ...input, idempotencyKey: key },
            }) as Promise<Row>,
        );
      const pub = { slug: 'sample', displayName: 'Sample' };
      const key = randomUUID();
      const { publisherId } = await command('publishers.create', pub, key);
      expect(await command('publishers.create', pub, key)).toMatchObject({ publisherId });
      const { definitionId } = await command('definitions.create', {
        publisherId,
        stableKey: 'sample',
        displayName: 'Sample',
      });
      const { versionId } = await command('versions.create', {
        definitionId,
        versionLabel: '1',
        executableSha256: 'a'.repeat(64),
        manifestSha256: 'b'.repeat(64),
      });
      const { installationId } = await command('installations.create', {
        tenantId,
        definitionId,
        versionId,
        agentPrincipalId,
      });
      const { poolId } = await command('pools.create', { definitionId, versionId, name: 'sample' });
      const { workerId } = await command('pool_workers.create', { poolId, principalId });
      await command('deployments.create', { tenantId, installationId, poolId });
      expect(
        await command('modules.apply', {
          tenantId,
          actorPrincipalId,
          moduleKey: 'sample',
          version: '1',
          sql: 'CREATE VIEW sample AS SELECT 1 AS n',
          installationIds: [installationId],
        }),
      ).toMatchObject({ status: 'applied' });
      const rotation = planWorkerRotation(['cogit-worker']);
      const digest = 'sha256:' + 'c'.repeat(64);
      const successor = await command('installations.successor', {
        installationId,
        semanticVersion: '2',
        policySetDigest: digest,
        hookSpecDigest: digest,
        promptDigest: digest,
        modelId: 'disabled',
        workerTokens: rotation.rotation,
      });
      const verifier = createPoolWorkerCredentialVerifier(
        { credential: randomUUID(), workerPrincipalId: randomUUID() },
        createWorkerResolver(pool),
      );
      const verify = (token: string) =>
        verifier.verify({
          authorizationHeader: 'Bearer ' + token,
          requestId: randomUUID(),
          correlationId: randomUUID(),
        });
      await expect(verify(randomUUID())).rejects.toThrow();
      const token = rotation.tokens['cogit-worker']!;
      const worker = await verify(token);
      expect(worker).toMatchObject({
        workerPrincipalId: principalId,
        binding: { tenantId, poolId, workerId },
      });
      const identity = {
        scope: 'worker' as const,
        principalId,
        tenantId,
        workerId: String(workerId),
        requestId: randomUUID(),
        correlationId: randomUUID(),
      };
      const readiness = await createApiRequestUnitOfWork(pool).runReadOnly(identity, (s) =>
        s.queries.execute({
          name: 'module.readiness',
          input: { installationId: successor['installationId'] },
        }),
      );
      expect(readiness).toMatchObject({
        ready: true,
        poolId,
        databasePackages: [{ moduleKey: 'sample' }],
      });
      await withQueueTransaction(queue, identity, async ({ client }) => {
        expect(
          (await client.query('SELECT core.worker_queue_names($1) AS names', [poolId])).rows[0]
            .names,
        ).toHaveLength(1);
        expect(
          (
            await client.query('SELECT core.queue_replay_claim($1,$2) AS claim', [
              key,
              Buffer.alloc(32),
            ])
          ).rows[0].claim,
        ).toBeNull();
      });
      const runId = randomUUID(),
        workId = randomUUID(),
        jobId = randomUUID();
      await withTenantGucTransaction(pool, platform, async (c) => {
        await c.query(
          `INSERT INTO core.runs(tenant_id,run_id,installation_id,definition_id,version_id)
          VALUES($1,$2,$3,$4,$5)`,
          [tenantId, runId, successor['installationId'], definitionId, successor['versionId']],
        );
        await c.query(
          `INSERT INTO core.work_items(tenant_id,work_item_id,run_id,definition_id,queue_name,job_id)
          VALUES($1,$2,$3,$4,$5,$6)`,
          [tenantId, workId, runId, definitionId, successor['queueName'], jobId],
        );
      });
      const claim = await withQueueTransaction(
        queue,
        identity,
        async ({ client }) =>
          (
            await client.query('SELECT core.queue_claim_delivery($1,$2,0,$3,$4) AS result', [
              workId,
              jobId,
              key,
              Buffer.alloc(32),
            ])
          ).rows[0].result,
      );
      expect(claim).toMatchObject({ workItemId: workId, runId, generation: 1 });
      const attempt = { ...identity, attemptId: claim.attemptId, attemptToken: claim.token };
      const step = (name: string, extra: Row = {}) =>
        createApiRequestUnitOfWork(pool).run(
          attempt,
          (s) =>
            s.commands.execute({
              name: 'worker.' + name,
              input: {
                attemptId: claim.attemptId,
                generation: 1,
                idempotencyKey: randomUUID(),
                ...extra,
              },
            }) as Promise<Row>,
        );
      expect(await step('heartbeat')).toMatchObject({ alive: true });
      const execution = await step('executions.start');
      expect(
        await step('executions.finish', {
          executionId: execution['executionId'],
          lifecycle: 'succeeded',
        }),
      ).toMatchObject({ lifecycle: 'succeeded' });
      expect(await step('complete', { resultSha256: 'c'.repeat(64) })).toMatchObject({
        lifecycle: 'completed',
      });
      const cohort = {
        tenantId,
        installationId: successor['installationId'],
        deploymentId: successor['deploymentId'],
      };
      expect(await command('cohorts.retain', cohort)).toMatchObject({ status: 'retained' });
      await expect(verify(token)).rejects.toThrow();
      expect(await command('cohorts.retire', cohort)).toMatchObject({ status: 'disabled' });
    } finally {
      await seedPool.end();
      await pool.end();
      await queue.end();
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180000);

  it('keeps the runtime roles from writing authority tables directly', async () => {
    const env = { ...process.env, [ROLE_CANARY_ENV]: CANARY };
    const containerName = `agentdb-authority-${randomUUID().slice(0, 8)}`;
    try {
      if (!external) await startEphemeralPostgres(containerName);
      await adminSql([
        ...provisionRoleStatements(env),
        'GRANT CREATE ON DATABASE agentdb TO agentdb_owner;',
      ]);
      await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
      const admin = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
      const apiPool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 1 });
      apiPool.on('error', () => undefined);
      await admin.connect();
      try {
        await bootstrapLocalTestAdmin(apiPool);
        const operator = '11111111-1111-4111-8111-111111111111';
        const [tenant, member, forged] = [randomUUID(), randomUUID(), randomUUID()];
        await admin.query(
          "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,'direct-dml','D')",
          [tenant],
        );
        await admin.query(
          "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'user','Member')",
          [member],
        );
        await admin.query(
          "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'member')",
          [tenant, member],
        );
        const revoked = (
          await admin.query<{ grant_id: string }>(
            `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope,revoked_at)
             VALUES($1,$2,'messages.read','{"recipientId":"ceo"}',clock_timestamp())
             RETURNING grant_id`,
            [tenant, member],
          )
        ).rows[0]!.grant_id;
        const api = await apiPool.connect();
        // One API transaction in the given request context; returns the SQLSTATE or 'ok'.
        const attempt = async (scope: string, sql: string, params: unknown[] = []) => {
          await api.query('BEGIN');
          try {
            await api.query(
              'SELECT core.begin_request($1,$2,$3,gen_random_uuid(),gen_random_uuid())',
              [scope, scope === 'tenant' ? tenant : null, scope === 'tenant' ? member : operator],
            );
            await api.query(sql, params);
            return 'ok';
          } catch (error) {
            const e = error as { code?: string; message?: string };
            return e.code === 'P0001' ? String(e.message) : String(e.code);
          } finally {
            await api.query('ROLLBACK');
          }
        };
        try {
          expect(
            await attempt(
              'platform',
              "INSERT INTO core.principals(principal_id,kind,display_name) VALUES($1,'platform_admin','x')",
              [forged],
            ),
          ).toBe('42501');
          expect(
            await attempt(
              'platform',
              `INSERT INTO core.principal_identities(principal_id,issuer,subject,key_id,key_algorithm)
               VALUES($1,'https://issuer.invalid','me','k1','ML-DSA-65')`,
              [member],
            ),
          ).toBe('42501');
          expect(
            await attempt(
              'platform',
              'UPDATE core.tenants SET lifecycle=lifecycle WHERE tenant_id=$1',
              [tenant],
            ),
          ).toBe('42501');
          expect(
            await attempt(
              'tenant',
              "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'tenant_admin')",
              [tenant, member],
            ),
          ).toBe('42501');
          expect(
            await attempt(
              'tenant',
              `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
               VALUES($1,$2,'messages.read','{"recipientId":"ceo"}')`,
              [tenant, member],
            ),
          ).toBe('42501');
          expect(
            await attempt(
              'tenant',
              'UPDATE core.capability_grants SET revoked_at=NULL WHERE grant_id=$1',
              [revoked],
            ),
          ).toBe('42501');
        } finally {
          api.release();
        }
        const after = await admin.query(
          `SELECT (SELECT count(*) FROM core.principals WHERE principal_id=$1)::int AS forged,
                  (SELECT count(*) FROM core.capability_grants
                    WHERE principal_id=$2 AND revoked_at IS NULL)::int AS live_grants`,
          [forged, member],
        );
        expect(after.rows[0]).toEqual({ forged: 0, live_grants: 0 });
      } finally {
        await admin.end();
        await apiPool.end();
      }
    } finally {
      if (!external)
        await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
    }
  }, 180000);
});
