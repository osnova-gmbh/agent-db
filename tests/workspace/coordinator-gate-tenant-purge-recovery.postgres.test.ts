import { execFile } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID, type KeyObject } from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CoordinatorCommandPort } from '../../packages/application/src/index.ts';
import {
  ROLE_CANARY_ENV,
  provisionRoleStatements,
} from '../../packages/db-core/src/roles/index.ts';
import { runCoreMigrations } from '../../packages/db-core/src/migration/index.ts';
import {
  bootstrapLocalTestAdmin,
  createApiRequestUnitOfWork,
  createCommandPort,
  createCoordinatorCommandPort,
} from '../../packages/database/src/index.ts';
import {
  createReceiptSigner,
  verifyReceipt,
} from '../../packages/database/src/messaging/receipts.ts';
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';
import { admitQueueWork } from '../../packages/database/src/queue-delivery/admission.ts';
import { planWorkerRotation } from '../../packages/deployment/src/installations/index.ts';
import {
  installQueueSchema,
  queueInstallPreludeStatements,
  queueOwnershipAndGrantStatements,
} from '../../packages/queue-boundary/src/install.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { createAdminHttpServer } from '../../services/api/src/main.ts';
import { purgeDeletingTenants } from '../../services/coordinator/src/tenant-purge.ts';
import { requireQueueCutoverReadiness } from '../../services/agentdb/src/wiring/queue-cutover-readiness.ts';
import {
  applyStartupRecoveryMode,
  readDispatchFrozenFromDb,
} from '../../services/agentdb/src/wiring/recovery-startup.ts';
import { createIntegrationTestAuthPorts } from './test-auth-helpers.ts';

/**
 * Coordinator start gate, tenant purge and recovery freeze on a migrated PG17, through the
 * release entry points: the production coordinator start gate, recoveryMode=freeze startup,
 * POST /v1/admin/recovery/unfreeze, POST/GET /v1/admin/tenants/{id}/purge (real HTTP server,
 * test bearer authentication against the principal directory) and the coordinator purge
 * runner over the coordinator's own SQL commands and the pg-boss maintenance queue.
 */
const execFileAsync = promisify(execFile);
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const CANARY = 'CANARY_purge_recovery_pg17_do_not_print';
const ADMIN = '11111111-1111-4111-8111-111111111111';
const testPort = process.env['AGENTDB_PURGE_RECOVERY_TEST_PORT'] ?? '55491';
const dockerBin = process.env['AGENTDB_DOCKER_BIN'] ?? 'docker';
const pgImage = process.env['AGENTDB_POSTGRES_IMAGE'] ?? 'agentdb-postgres:17';
const containerName = `agentdb-purge-recovery-${randomUUID().slice(0, 8)}`;

type Row = Record<string, unknown>;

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

async function startEphemeralPostgres(): Promise<void> {
  await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  const args = ['run', '-d', '--rm', '--name', containerName, '--cpus', '1', '--memory', '1g'];
  args.push('-p', `127.0.0.1:${testPort}:5432`);
  for (const value of [
    'POSTGRES_USER=agentdb_local',
    'POSTGRES_PASSWORD=replace-me-local-only',
    'POSTGRES_DB=agentdb',
    'POSTGRES_INITDB_ARGS=--encoding=UTF8 --locale=C.UTF-8',
    'LANG=C.UTF-8',
    'LC_ALL=C.UTF-8',
  ])
    args.push('-e', value);
  const extraLabel = process.env['AGENTDB_DOCKER_LABEL'];
  if (extraLabel) args.push('--label', extraLabel);
  args.push(pgImage, 'postgres', '-c', 'statement_timeout=30s', '-c', 'max_connections=60');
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

describe('PG17 coordinator start gate, tenant purge and recovery freeze', () => {
  let admin: pg.Client;
  let apiPool: pg.Pool;
  let queuePool: pg.Pool;
  let coordinatorPool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;
  let server: ReturnType<typeof createAdminHttpServer>;
  let endpoint: string;

  const http = async (
    method: string,
    path: string,
    options: { token?: string; body?: Row; key?: string | null } = {},
  ): Promise<{ status: number; body: Row }> => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (options.token) headers['authorization'] = `Bearer ${options.token}`;
    if (options.key !== null && method === 'POST')
      headers['idempotency-key'] = options.key ?? randomUUID();
    const response = await fetch(`${endpoint}${path}`, {
      method,
      headers,
      ...(method === 'POST' ? { body: JSON.stringify(options.body ?? {}) } : {}),
    });
    const text = await response.text();
    return { status: response.status, body: text ? (JSON.parse(text) as Row) : {} };
  };
  const errorCode = (body: Row): unknown => body['code'];

  beforeAll(async () => {
    await startEphemeralPostgres();
    admin = new pg.Client(roleConfig('agentdb_local', 'replace-me-local-only'));
    await admin.connect();
    for (const sql of [
      ...provisionRoleStatements({ ...process.env, [ROLE_CANARY_ENV]: CANARY }),
      'GRANT CREATE ON DATABASE agentdb TO agentdb_owner',
    ])
      await admin.query(sql);
    await runCoreMigrations(repoRoot, roleConfig('agentdb_migrator'), { mode: 'up' });
    for (const sql of queueInstallPreludeStatements()) await admin.query(sql);
    await installQueueSchema(roleConfig('agentdb_queue_migrator') as never);
    for (const sql of queueOwnershipAndGrantStatements()) await admin.query(sql);

    apiPool = new pg.Pool({ ...roleConfig('agentdb_api'), max: 4 });
    queuePool = new pg.Pool({ ...roleConfig('agentdb_queue_api'), max: 2 });
    coordinatorPool = new pg.Pool({ ...roleConfig('agentdb_coordinator'), max: 2 });
    for (const pool of [apiPool, queuePool, coordinatorPool]) pool.on('error', () => undefined);
    adapters = createPgBossAdapters({
      host: '127.0.0.1',
      port: Number(testPort),
      user: 'agentdb_queue_coordinator',
      password: CANARY,
      database: 'agentdb',
    });
    await bootstrapLocalTestAdmin(apiPool);
    server = createAdminHttpServer({
      unitOfWork: createApiRequestUnitOfWork(apiPool),
      auth: createIntegrationTestAuthPorts(apiPool),
      port: 0,
      telemetry: { capability: 'redacted-telemetry', record: () => undefined },
    });
    await server.listen();
    endpoint = server.address()!;
  }, 240_000);

  afterAll(async () => {
    await server?.close().catch(() => undefined);
    await adapters?.stop().catch(() => undefined);
    for (const pool of [apiPool, queuePool, coordinatorPool])
      await pool?.end().catch(() => undefined);
    await admin?.end().catch(() => undefined);
    await execFileAsync(dockerBin, ['rm', '-f', containerName]).catch(() => undefined);
  }, 120_000);

  it('gates every production coordinator start on core.queue_cutover_readiness', async () => {
    // A fresh baseline install is ready.
    await expect(
      requireQueueCutoverReadiness(coordinatorPool, 'production'),
    ).resolves.toBeUndefined();
    const readiness = await coordinatorPool.query('SELECT core.queue_cutover_readiness() AS r');
    expect(readiness.rows[0].r).toEqual({
      ready: true,
      cutoverEnabled: true,
      unboundRunnableDispatches: 0,
      unboundActiveAttempts: 0,
      unboundActiveActionAttempts: 0,
      unboundRunnableActions: 0,
      pendingLegacyPublications: 0,
      unboundScheduledTimers: 0,
    });
    // Only the coordinator may read it; the API role and the queue roles may not.
    await expect(apiPool.query('SELECT core.queue_cutover_readiness()')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(queuePool.query('SELECT core.queue_cutover_readiness()')).rejects.toMatchObject({
      code: '42501',
    });
    await expect(
      coordinatorPool.query('UPDATE core.queue_cutover_state SET enabled=false'),
    ).rejects.toMatchObject({ code: '42501' });
    // An operator who clears the flag keeps production coordinators from starting.
    await admin.query('UPDATE core.queue_cutover_state SET enabled=false WHERE singleton');
    try {
      await expect(requireQueueCutoverReadiness(coordinatorPool, 'production')).rejects.toThrow(
        'pg-boss coordinator cutover is not ready',
      );
    } finally {
      await admin.query('UPDATE core.queue_cutover_state SET enabled=true WHERE singleton');
    }
    await expect(
      requireQueueCutoverReadiness(coordinatorPool, 'production'),
    ).resolves.toBeUndefined();
  });

  it('enters recovery freeze at startup and unfreezes only through the platform route', async () => {
    await applyStartupRecoveryMode(coordinatorPool, 'freeze');
    expect(await readDispatchFrozenFromDb(apiPool)).toBe(true);
    await applyStartupRecoveryMode(apiPool, 'freeze');
    expect(await readDispatchFrozenFromDb(coordinatorPool)).toBe(true);
    await expect(queuePool.query('SELECT core.enter_recovery_freeze()')).rejects.toMatchObject({
      code: '42501',
    });
    // The freeze blocks the coordinator purge runner.
    expect(
      await purgeDeletingTenants({
        commands: createCoordinatorCommandPort(coordinatorPool),
        artifacts: { deleteTenantPrefix: async () => 0, countTenantPrefix: async () => 0 },
        telemetry: { capability: 'redacted-telemetry', record: () => undefined },
        instanceId: 'freeze-check',
      }),
    ).toBe(0);

    const prior = process.env['AGENTDB_RECOVERY_MODE'];
    process.env['AGENTDB_RECOVERY_MODE'] = 'freeze';
    try {
      const anonymous = await http('POST', '/v1/admin/recovery/unfreeze');
      expect(anonymous.status).toBe(401);
      const keyless = await http('POST', '/v1/admin/recovery/unfreeze', {
        token: 'platform-admin',
        key: null,
      });
      expect(keyless.status).toBe(400);
      expect(await readDispatchFrozenFromDb(apiPool)).toBe(true);
      // The command itself refuses a caller without platform scope.
      await expect(
        withTenantGucTransaction(
          apiPool,
          { scope: 'tenant', tenantId: randomUUID(), principalId: ADMIN },
          (c) => c.query("SELECT core.cmd_recovery_unfreeze('k', '\\x00'::bytea)"),
        ),
      ).rejects.toMatchObject({ message: 'permission_denied' });
      // An action whose provider outcome is not known keeps the installation frozen.
      const heldTenant = randomUUID();
      const heldAction = randomUUID();
      await admin.query(
        "INSERT INTO core.tenants(tenant_id,slug,display_name) VALUES($1,'unfreeze-held','Held')",
        [heldTenant],
      );
      await admin.query(
        `INSERT INTO core.actions(tenant_id,action_id,action_type,idempotency_key,intent,intent_sha256,lifecycle)
         VALUES($1,$2,'provider.operation','held','{}'::jsonb,sha256('held'),'unknown')`,
        [heldTenant, heldAction],
      );
      const held = await http('POST', '/v1/admin/recovery/unfreeze', { token: 'platform-admin' });
      expect(held.status, JSON.stringify(held.body)).toBe(409);
      expect(errorCode(held.body)).toBe('action_reconciliation_required');
      expect(await readDispatchFrozenFromDb(apiPool)).toBe(true);
      await admin.query("UPDATE core.actions SET lifecycle='failed' WHERE action_id=$1", [
        heldAction,
      ]);
      const unfrozen = await http('POST', '/v1/admin/recovery/unfreeze', {
        token: 'platform-admin',
      });
      expect(unfrozen).toEqual({ status: 200, body: { mode: 'active' } });
      expect(await readDispatchFrozenFromDb(apiPool)).toBe(false);
      // Every freeze and unfreeze is recorded with its actor.
      const transitions = await admin.query(
        'SELECT mode, actor_principal_id::text AS actor FROM core.recovery_transitions ORDER BY created_at',
      );
      expect(transitions.rows.at(-1)).toEqual({ mode: 'active', actor: ADMIN });
      expect(transitions.rows.filter((r) => r.mode === 'freeze')).toHaveLength(2);
    } finally {
      if (prior === undefined) delete process.env['AGENTDB_RECOVERY_MODE'];
      else process.env['AGENTDB_RECOVERY_MODE'] = prior;
    }
  });

  it('purges a suspended tenant through the admin routes and the coordinator runner', async () => {
    // --- Tenant with a member, a published agent and one admitted query (pg-boss job). ---
    const created = await http('POST', '/v1/admin/tenants', {
      token: 'platform-admin',
      body: { slug: 'purge-trial', displayName: 'Purge trial' },
    });
    expect(created.status).toBe(201);
    const tenantId = created.body['tenantId'] as string;
    const activated = await http('POST', `/v1/admin/tenants/${tenantId}/activate`, {
      token: 'platform-admin',
      body: { expectedVersion: created.body['version'] },
    });
    expect(activated.status).toBe(200);
    const other = await http('POST', '/v1/admin/tenants', {
      token: 'platform-admin',
      body: { slug: 'purge-bystander', displayName: 'Purge bystander' },
    });
    const otherId = other.body['tenantId'] as string;
    await http('POST', `/v1/admin/tenants/${otherId}/activate`, {
      token: 'platform-admin',
      body: { expectedVersion: other.body['version'] },
    });

    const ada = await http('POST', '/v1/admin/principals/resolve', {
      token: 'platform-admin',
      body: { issuer: 'https://idp.example', subject: 'ada', kind: 'user', displayName: 'Ada' },
    });
    expect(ada.status).toBe(200);
    const membership = await http('POST', '/v1/admin/memberships', {
      token: 'platform-admin',
      body: { tenantId, principalId: ada.body['principalId'], role: 'tenant_admin' },
    });
    expect(membership.status).toBe(201);
    // Context items, manifests and snapshots of the tenant must go with the purge as well.
    const asAda = {
      scope: 'tenant' as const,
      principalId: String(ada.body['principalId']),
      tenantId,
    };
    const context = (name: string, input: Row) =>
      withTenantGucTransaction(
        apiPool,
        asAda,
        (c) =>
          createCommandPort(c).execute({
            name,
            input: { ...input, idempotencyKey: randomUUID() },
          }) as Promise<Row>,
      );
    const item = await context('context.items.create', {
      authorityClass: 'evidence',
      provenance: 'purge',
      classification: 'internal',
      content: 'purge me',
    });
    const contextManifest = await context('context.manifests.create', {
      maxClassification: 'internal',
      itemIds: [item['itemId']],
    });
    expect(contextManifest).toMatchObject({ itemCount: 1 });
    await context('context.manifests.compile', { manifestId: contextManifest['manifestId'] });

    const agent = randomUUID();
    const worker = randomUUID();
    const client = randomUUID();
    const platform = { scope: 'platform' as const, principalId: ADMIN, tenantId };
    // The runtime roles cannot write principals directly; the superuser seeds them.
    await admin.query(
      `INSERT INTO core.principals(principal_id,kind,display_name)
       VALUES($1,'agent','Agent'),($2,'service','Worker'),($3,'user','Client')`,
      [agent, worker, client],
    );
    const command = (name: string, input: Row) =>
      withTenantGucTransaction(
        apiPool,
        platform,
        (c) =>
          createCommandPort(c).execute({
            name: `admin.${name}`,
            input: { ...input, idempotencyKey: randomUUID() },
          }) as Promise<Row>,
      );
    const { publisherId } = await command('publishers.create', { slug: 'purge', displayName: 'P' });
    const { definitionId } = await command('definitions.create', {
      publisherId,
      stableKey: 'purge-agent',
      displayName: 'Purge agent',
    });
    const { versionId } = await command('versions.create', {
      definitionId,
      versionLabel: '1',
      executableSha256: 'a'.repeat(64),
      manifestSha256: createHash('sha256').update('manifest').digest('hex'),
    });
    const { installationId } = await command('installations.create', {
      tenantId,
      definitionId,
      versionId,
      agentPrincipalId: agent,
    });
    const { poolId } = await command('pools.create', { definitionId, versionId, name: 'purge' });
    await command('pool_workers.create', { poolId, principalId: worker });
    await command('deployments.create', { tenantId, installationId, poolId });
    const digest = `sha256:${'c'.repeat(64)}`;
    const successor = await command('installations.successor', {
      installationId,
      semanticVersion: '1+cohort',
      artifactDigest: 'd'.repeat(64),
      policySetDigest: digest,
      hookSpecDigest: digest,
      promptDigest: digest,
      modelId: 'disabled',
      workerTokens: planWorkerRotation(['cogit-worker']).rotation,
    });
    const transactionalQueue = adapters.createTransactionalApiQueue();
    await transactionalQueue.start();
    const accepted = (await admitQueueWork(
      queuePool,
      transactionalQueue,
      {
        scope: 'tenant',
        tenantId,
        principalId: client,
        requestId: randomUUID(),
        correlationId: randomUUID(),
      },
      'queries.accept',
      {
        installationId: successor['installationId'],
        inputText: '{"instruction":"purge me"}',
        inputAttachments: [],
      },
      'purge-query-1',
    )) as Row;
    expect(accepted).toMatchObject({ status: 'queued' });
    // Case, participant, task assignment, dependency and start template rows of the tenant.
    const tenantCommand = (name: string, input: Row) =>
      withTenantGucTransaction(
        apiPool,
        { scope: 'tenant', principalId: String(ada.body['principalId']), tenantId },
        (c) =>
          createCommandPort(c).execute({
            name,
            input: { ...input, idempotencyKey: randomUUID() },
          }) as Promise<Row>,
      );
    const { caseId } = await tenantCommand('cases.create', { title: 'Purge case' });
    await tenantCommand('cases.participants', { caseId, principalId: client, role: 'member' });
    const first = await tenantCommand('tasks.create', { caseId, title: 'first' });
    const second = await tenantCommand('tasks.create', { caseId, title: 'second' });
    await tenantCommand('tasks.assign', { taskId: first['taskId'], principalId: client });
    await tenantCommand('tasks.depend', {
      taskId: second['taskId'],
      predecessorTaskId: first['taskId'],
    });
    await tenantCommand('case_start_templates.create', {
      templateKey: 'purge.start',
      templateVersion: 1,
      tasks: [{ title: 'Intake' }],
    });
    const job = await admin.query(
      `SELECT j.id::text, j.name FROM pgboss.job j
         JOIN core.work_items w ON w.job_id = j.id WHERE w.tenant_id = $1`,
      [tenantId],
    );
    expect(job.rows).toHaveLength(1);

    // --- POST /v1/admin/tenants/{id}/purge: authorization, lifecycle and version checks. ---
    const purgePath = `/v1/admin/tenants/${tenantId}/purge`;
    const tenantVersion = async () =>
      Number(
        (await admin.query('SELECT version FROM core.tenants WHERE tenant_id=$1', [tenantId]))
          .rows[0].version,
      );
    expect((await http('POST', purgePath, { body: { expectedVersion: 2 } })).status).toBe(401);
    const asMember = await http('POST', purgePath, {
      token: 'ada',
      body: { expectedVersion: await tenantVersion() },
    });
    expect(asMember.status).toBe(403);
    const active = await http('POST', purgePath, {
      token: 'platform-admin',
      body: { expectedVersion: await tenantVersion() },
    });
    expect([active.status, errorCode(active.body)]).toEqual([409, 'invalid_transition']);
    const suspended = await http('POST', `/v1/admin/tenants/${tenantId}/suspend`, {
      token: 'platform-admin',
      body: { expectedVersion: await tenantVersion() },
    });
    expect(suspended.status).toBe(200);
    const stale = await http('POST', purgePath, {
      token: 'platform-admin',
      body: { expectedVersion: 1 },
    });
    expect([stale.status, errorCode(stale.body)]).toEqual([409, 'version_conflict']);
    expect(
      (
        await http('POST', purgePath, {
          token: 'ada',
          body: { expectedVersion: suspended.body['version'] },
        })
      ).status,
    ).toBe(403);
    const requested = await http('POST', purgePath, {
      token: 'platform-admin',
      body: { expectedVersion: suspended.body['version'] },
    });
    expect(requested.status).toBe(202);
    expect(requested.body).toMatchObject({
      tenantId,
      lifecycle: 'deleting',
      version: Number(suspended.body['version']) + 1,
      purge: { phase: 'queue' },
    });
    // A repeated request reports the current status.
    const again = await http('POST', purgePath, {
      token: 'platform-admin',
      body: { expectedVersion: suspended.body['version'] },
    });
    expect(again.status).toBe(202);
    expect(again.body).toMatchObject({
      tenantId,
      lifecycle: 'deleting',
      purge: { phase: 'queue' },
    });
    const status = await http('GET', purgePath, { token: 'platform-admin' });
    expect(status.status).toBe(200);
    expect(status.body).toMatchObject({
      tenantId,
      lifecycle: 'deleting',
      purge: { phase: 'queue', requestedBy: ADMIN, rowCounts: {}, jobCount: 0, receipt: null },
    });
    expect((await http('GET', purgePath, { token: 'ada' })).status).toBe(403);
    expect(
      (await http('GET', `/v1/admin/tenants/${otherId}/purge`, { token: 'platform-admin' })).status,
    ).toBe(404);

    // --- Coordinator-only purge commands refuse other roles and other tenants. ---
    await expect(
      apiPool.query('SELECT core.tenant_purge_rows($1::uuid, 10)', [tenantId]),
    ).rejects.toMatchObject({ code: '42501' });
    await expect(queuePool.query('SELECT core.tenant_purge_pending(10)')).rejects.toMatchObject({
      code: '42501',
    });
    const coordinator = createCoordinatorCommandPort(coordinatorPool, { instanceId: 'purge-test' });
    await expect(
      coordinator.execute({
        name: 'coordinator.tenants.purge_rows',
        input: { tenantId: otherId, limit: 10 },
        fence: 'tenant-purge',
      }),
    ).rejects.toMatchObject({ message: 'invalid_transition' });
    // Owner code outside a coordinator session gains no purge authority from the setting.
    await expect(
      admin.query(
        `BEGIN; SET LOCAL ROLE agentdb_owner;
         SELECT set_config('agentdb.scope', 'platform', true);
         SELECT set_config('agentdb.tenant_purge', '${tenantId}', true);
         DELETE FROM core.events WHERE tenant_id = '${tenantId}'; COMMIT`,
      ),
    ).rejects.toThrow();
    await admin.query('ROLLBACK').catch(() => undefined);

    // --- Coordinator runner. The maintenance claim fence (core.cmd_claim_maintenance and its
    // finish/fail) is another feature group's restore; this run holds the tenant alone. ---
    const calls: string[] = [];
    const commands: CoordinatorCommandPort = {
      capability: 'coordinator-command',
      async execute(cmd) {
        calls.push(cmd.name);
        if (cmd.name === 'coordinator.maintenance.claim')
          return { claimId: randomUUID(), generation: 1, token: 'single-runner' };
        if (cmd.name.startsWith('coordinator.maintenance.')) return { finished: true };
        return coordinator.execute(cmd);
      },
    };
    let objects = 2;
    const maintenance = adapters.createCoordinatorMaintenanceQueue();
    const { privateKey, publicKey } = generateKeyPairSync('ml-dsa-65' as 'ed25519') as {
      privateKey: KeyObject;
      publicKey: KeyObject;
    };
    const telemetry: Array<{ name: string; attributes: Row }> = [];
    const finished = await purgeDeletingTenants({
      commands,
      artifacts: {
        countTenantPrefix: async (id: string) => (id === tenantId ? objects : 0),
        deleteTenantPrefix: async (id: string) => {
          const deleted = id === tenantId ? objects : 0;
          if (id === tenantId) objects = 0;
          return deleted;
        },
      } as never,
      telemetry: {
        capability: 'redacted-telemetry',
        record: (name: string, attributes: Row = {}) => telemetry.push({ name, attributes }),
      } as never,
      jobs: { deleteJobs: (queue, ids) => maintenance.deleteJobs(queue, ids) },
      signer: createReceiptSigner({ kid: 'purge-test-1', privateKey }),
      instanceId: 'purge-test',
    });
    expect(finished).toBe(1);
    for (const name of [
      'coordinator.tenants.purge_pending',
      'coordinator.tenants.purge_status',
      'coordinator.tenants.purge_inventory',
      'coordinator.tenants.purge_job_batch',
      'coordinator.tenants.purge_advance',
      'coordinator.tenants.purge_rows',
      'coordinator.tenants.purge_receipt_fields',
      'coordinator.tenants.purge_finish',
    ])
      expect(calls).toContain(name);
    expect(telemetry.map((t) => t.attributes['phase'])).toEqual([
      'queue',
      'rows',
      'objects',
      'finishing',
    ]);

    // --- Result: signed receipt, tombstone, no tenant rows, no pg-boss job. ---
    const done = await http('GET', purgePath, { token: 'platform-admin' });
    expect(done.status).toBe(200);
    const purge = done.body['purge'] as Row;
    expect(done.body).toMatchObject({ tenantId, lifecycle: 'deleted' });
    expect(purge).toMatchObject({ phase: 'done', jobCount: 1, objectCount: 2 });
    const rowCounts = purge['rowCounts'] as Record<string, number>;
    for (const table of [
      'core.events',
      'core.memberships',
      'core.work_items',
      'core.runs',
      'core.workspaces',
      'core.idempotency_records',
      'core.agent_installations',
      'core.case_participants',
      'core.task_assignments',
      'core.task_dependencies',
      'core.case_start_templates',
    ])
      expect(rowCounts[table]).toBeGreaterThan(0);
    const receipt = purge['receipt'] as Row;
    expect(verifyReceipt(receipt, new Map([['purge-test-1', publicKey]]))).toMatchObject({
      type: 'agentdb.tenant-deletion-receipt',
      tenantId,
      requestedBy: ADMIN,
      jobCount: 1,
      objectCount: 2,
      rowCounts,
    });
    const tombstone = await admin.query(
      'SELECT slug, display_name, lifecycle FROM core.tenants WHERE tenant_id=$1',
      [tenantId],
    );
    expect(tombstone.rows[0]).toEqual({
      slug: `deleted-${tenantId.replaceAll('-', '')}`,
      display_name: 'deleted tenant',
      lifecycle: 'deleted',
    });
    const leftovers = await admin.query<{ rel: string; n: number }>(
      `SELECT c.oid::regclass::text AS rel FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='core' AND c.relkind IN ('r','p') AND NOT c.relispartition AND c.relname<>'tenants'
          AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attname='tenant_id')`,
    );
    for (const { rel } of leftovers.rows) {
      const rows = await admin.query(
        `SELECT ${rel === 'core.events' ? 'event_type' : '1 AS present'} FROM ${rel} WHERE tenant_id=$1`,
        [tenantId],
      );
      if (rel === 'core.events') {
        expect(rows.rows).toEqual([{ event_type: 'tenant.deleted' }]);
      } else {
        expect([rel, rows.rowCount]).toEqual([rel, 0]);
      }
    }
    const deletedEvent = await admin.query(
      'SELECT actor_principal_id::text AS actor, payload FROM core.events WHERE tenant_id=$1',
      [tenantId],
    );
    expect(deletedEvent.rows[0]).toMatchObject({ actor: ADMIN, payload: { tenantId, receipt } });
    expect(
      (await admin.query('SELECT 1 FROM pgboss.job WHERE id=$1', [job.rows[0].id])).rowCount,
    ).toBe(0);
    // The bystander tenant keeps its rows.
    expect(
      (await admin.query('SELECT 1 FROM core.workspaces WHERE tenant_id=$1', [otherId])).rowCount,
    ).toBe(1);
    // Nothing left to run; a finished purge replays its receipt and refuses further work.
    expect(
      await coordinator.execute({
        name: 'coordinator.tenants.purge_pending',
        input: { limit: 10 },
        fence: 'tenant-purge',
      }),
    ).toEqual([]);
    expect(
      await coordinator.execute({
        name: 'coordinator.tenants.purge_finish',
        input: { tenantId, receipt: { kid: 'x', alg: 'y', signature: 'z' } },
        fence: 'tenant-purge',
      }),
    ).toEqual(receipt);
    await expect(
      coordinator.execute({
        name: 'coordinator.tenants.purge_rows',
        input: { tenantId, limit: 10 },
        fence: 'tenant-purge',
      }),
    ).rejects.toMatchObject({ message: 'invalid_transition' });
    const replay = await http('POST', purgePath, {
      token: 'platform-admin',
      body: { expectedVersion: 1 },
    });
    expect(replay.status).toBe(202);
    expect(replay.body).toMatchObject({ tenantId, lifecycle: 'deleted', purge: { phase: 'done' } });
  }, 180_000);
});
