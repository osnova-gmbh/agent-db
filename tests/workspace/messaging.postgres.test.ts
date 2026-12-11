import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApiMessaging } from '../../packages/database/src/messaging/index.ts';
import { messageRetentionSeconds } from '../../packages/database/src/messaging/retention.ts';
import { createMessageOutbox } from '../../packages/database/src/messaging/outbound.ts';
import { createExternalMessageBackend } from '../../packages/database/src/messaging/external.ts';
import type { DeliveryAttempt } from '../../packages/database/src/messaging/delivery-observer.ts';
import {
  parseTraceparent,
  type MessageRequestContext,
} from '../../packages/application/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import {
  startGovernanceStack,
  migrateGovernanceFixture,
  type GovernanceStack,
} from './governance-postgres.helpers.ts';
import { installInvoicePackage } from './invoice-package-install.helpers.ts';
import { settingsValues } from './governance-settings.fixture.ts';
import { finalizeArtifactViaApi } from './artifact-finalize-required.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';
import { beginRequest } from '../../packages/database/src/commands/begin-request.ts';
import type {
  RequestIdentity,
  MessageIntent,
  MessageTask,
} from '../../packages/contracts/src/index.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
describe('durable message bindings and outbound delivery', () => {
  let stack: GovernanceStack;
  let pool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;
  let identity: RequestIdentity;
  let installation: string;
  const limits = {
    maxConcurrentAdmissions: 8,
    admissionTimeoutMs: 10000,
    maxPayloadBytes: 65536,
    maxPendingPerCaller: 20,
    maxTtlSeconds: 3600,
    retentionSeconds: 7200,
    maxPageSize: 20,
  };
  const intent = (messageId: string): MessageIntent => ({
    recipientId: 'fixture',
    messageId,
    operation: 'inspect.v1',
    input: { question: 'count' },
    expiresAt: new Date(Date.now() + 300000).toISOString(),
  });
  // Expiry is decided by the database clock; derive and await it there so a
  // host clock that differs from the database server cannot change the result.
  async function databaseExpiry(milliseconds: number): Promise<string> {
    const row = await pool.query<{ at: Date }>(
      "SELECT clock_timestamp()+$1::integer*interval '1 millisecond' AS at",
      [milliseconds],
    );
    return row.rows[0]!.at.toISOString();
  }
  async function waitForDatabaseExpiry(expiresAt: string): Promise<void> {
    const limit = performance.now() + 10000;
    for (;;) {
      const row = await pool.query<{ expired: boolean }>(
        'SELECT $1::timestamptz<=clock_timestamp() AS expired',
        [expiresAt],
      );
      if (row.rows[0]!.expired) return;
      if (performance.now() > limit) throw new Error('database clock did not reach expiry');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  async function scopedOwner(sql: string, values: unknown[]) {
    const client = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await client.connect();
    try {
      await client.query('SET ROLE agentdb_owner');
      await client.query('BEGIN');
      await beginRequest(client, identity);
      const result = await client.query(sql, values);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      await client.end();
    }
  }
  async function prepareQuery(_identity: RequestIdentity, request: MessageIntent) {
    const content = JSON.stringify(request);
    const artifact = await finalizeArtifactViaApi(stack, content, randomUUID(), {
      mediaType: 'application/json',
    });
    return {
      command: 'queries.accept' as const,
      input: { installationId: installation, input: { text: content, sha256: artifact.sha256 } },
    };
  }
  const make = () =>
    createApiMessaging(
      pool,
      adapters.createTransactionalApiQueue(),
      [
        {
          id: 'fixture',
          installationId: installation,
          operations: ['inspect.v1'],
          prepare: prepareQuery,
        },
      ],
      limits,
    );
  async function register(recipient: string, principal: string, command: string) {
    const admin = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_api' });
    const administrator = await stack.ownerQuery(
      "SELECT principal_id FROM core.principals WHERE kind='platform_admin' LIMIT 1",
    );
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await beginRequest(client, {
        scope: 'platform',
        principalId: String(administrator.rows[0]!.principal_id),
        requestId: randomUUID(),
        correlationId: randomUUID(),
      });
      await client.query(
        'SELECT core.register_message_recipient($1::uuid,$2,$3::uuid,$4::uuid,$5,true)',
        [identity.tenantId, recipient, installation, principal, command],
      );
      await client.query('COMMIT');
    } finally {
      await client.query('ROLLBACK');
      client.release();
      await admin.end();
    }
  }
  async function budget(tenantId: string, principalId: string) {
    await stack.ownerQuery(
      `INSERT INTO core.message_spend_budgets(tenant_id,budget_id,principal_id,period,currency,amount,updated_by)
       VALUES($1::uuid,gen_random_uuid(),$2::uuid,'month','USD','1000000',$2::uuid)
       ON CONFLICT DO NOTHING`,
      [tenantId, principalId],
    );
  }
  async function asTenant<T>(principalId: string, work: (client: pg.PoolClient) => Promise<T>) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await beginRequest(client, { ...identity, principalId, requestId: randomUUID() });
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }
  beforeAll(async () => {
    stack = await startGovernanceStack('msg_a2a', 18894, 199, {
      project: 'invoice-governance-owned-' + randomUUID().replaceAll('-', ''),
      port: await freeResourcePort(),
    });
    await installInvoicePackage(stack);
    await migrateGovernanceFixture(stack);
    installation = stack.ids.installationA!;
    identity = {
      scope: 'tenant',
      tenantId: stack.ids.tenantA!,
      principalId: stack.ids.ada!,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    };
    pool = new pg.Pool({
      ...stack.apiConnection,
      user: 'agentdb_queue_api',
      connectionTimeoutMillis: 10000,
    });
    adapters = createPgBossAdapters({
      ...stack.apiConnection,
      user: 'agentdb_queue_api',
    } as Parameters<typeof createPgBossAdapters>[0]);
    await register('fixture', identity.principalId, 'queries.accept');
    for (const capability of ['messages.send', 'messages.read', 'messages.cancel'])
      await stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1::uuid,gen_random_uuid(),$2::uuid,$3,\'{"recipientId":"fixture"}\'::jsonb)',
        [identity.tenantId, identity.principalId, capability],
      );
    // A caller without a message budget can spend nothing (migration 240).
    await budget(identity.tenantId!, identity.principalId);
    await budget(identity.tenantId!, stack.ids.cam!);
  }, 240000);
  afterAll(async () => {
    await adapters?.stop();
    await pool?.end();
    await stack?.stop();
  }, 120000);
  it('admits concurrently once, recovers after replacement, and rejects changed intent', async () => {
    const request = intent(randomUUID());
    const results = await Promise.all([
      make().accept(identity, request),
      make().accept(identity, request),
    ]);
    expect(results[0].taskId).toBe(results[1].taskId);
    const replay = await make().accept(identity, request);
    expect(replay.taskId).toBe(results[0].taskId);
    const rows = await withQueueTransaction(pool, identity, (tx) =>
      tx.client.query(
        'SELECT count(*)::int AS count FROM core.message_bindings WHERE message_id=$1',
        [request.messageId],
      ),
    );
    expect(rows.rows[0]?.count).toBe(1);
    await expect(
      make().accept(identity, { ...request, input: { question: 'changed' } }),
    ).rejects.toMatchObject({ code: 'idempotency_conflict' });
    const wrong = { ...identity, principalId: stack.ids.cam! };
    await expect(make().get(wrong, 'fixture', replay.taskId)).rejects.toMatchObject({
      code: 'permission_denied',
    });
    expect(
      (await make().list(identity, 'fixture', 20)).tasks.some((t) => t.taskId === replay.taskId),
    ).toBe(true);
  });
  it('retries uncertain outbound acceptance with the immutable identity after replacement', async () => {
    let sends = 0;
    const requests: string[] = [];
    const peer = {
      recipientId: 'fixture',
      destinationId: 'a'.repeat(64),
      deliver: async (request: MessageIntent) => {
        requests.push(request.messageId);
        sends++;
        if (sends === 1) throw new Error('response lost');
        return { accepted: true as const, receipt: { taskId: 'remote-fixed' } };
      },
    };
    const settings = {
      maxConcurrentAdmissions: 8,
      admissionTimeoutMs: 10000,
      retryLimit: 2,
      retryDelaySeconds: 1,
      timeoutMs: 1000,
      maxTtlSeconds: 3600,
      retentionSeconds: 7200,
      maxPayloadBytes: 65536,
      maxPending: 20,
    };
    const first = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [peer],
      settings,
    );
    const request = intent(randomUUID());
    const accepted = await first.enqueue(request);
    expect((await first.enqueue(request)).deliveryId).toBe(accepted.deliveryId);
    await first.runOne();
    await stack.ownerQuery(
      "UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second' WHERE data->>'deliveryId'=$1",
      [accepted.deliveryId],
    );
    let redirected = 0;
    const changed = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [
        {
          ...peer,
          destinationId: 'b'.repeat(64),
          deliver: async () => {
            redirected++;
            return { accepted: true as const, receipt: { taskId: 'wrong' } };
          },
        },
      ],
      settings,
    );
    await expect(changed.enqueue(request)).rejects.toMatchObject({ code: 'idempotency_conflict' });
    await expect(changed.runOne()).rejects.toMatchObject({ code: 'permission_denied' });
    expect(redirected).toBe(0);
    expect(await changed.inspect(accepted.deliveryId)).toMatchObject({
      outcome: 'pending',
      receipt: null,
    });
    const restarted = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [peer],
      settings,
    );
    await restarted.runOne();
    expect(requests).toEqual([request.messageId, request.messageId]);
    expect(await restarted.inspect(accepted.deliveryId)).toMatchObject({
      outcome: 'accepted',
      receipt: { taskId: 'remote-fixed' },
    });
  });
  it('pins initial sends and receipt polling, rejects legacy rows, and resumes only the original destination', async () => {
    const settings = {
      maxConcurrentAdmissions: 8,
      admissionTimeoutMs: 10000,
      retryLimit: 2,
      retryDelaySeconds: 1,
      timeoutMs: 1000,
      maxTtlSeconds: 3600,
      retentionSeconds: 7200,
      maxPayloadBytes: 65536,
      maxPending: 20,
    };
    const calls: unknown[] = [];
    const peer = {
      recipientId: 'fixture',
      destinationId: 'a'.repeat(64),
      waitForResult: true,
      deliver: async (
        _request: MessageIntent,
        _signal: AbortSignal,
        previous?: Record<string, unknown> | null,
      ) => {
        calls.push(previous);
        return {
          accepted: true as const,
          receipt: { taskId: 'same-task', state: previous ? 'completed' : 'running' },
        };
      },
    };
    const makeSender = (destinationId: string) =>
      createMessageOutbox(
        pool,
        adapters.createTransactionalApiQueue(),
        identity,
        [{ ...peer, destinationId }],
        settings,
      );
    const sender = makeSender(peer.destinationId);
    const request = intent(randomUUID());
    const accepted = await sender.enqueue(request);
    await expect(makeSender('b'.repeat(64)).runOne()).rejects.toMatchObject({
      code: 'permission_denied',
    });
    expect(calls).toHaveLength(0);
    await expect(
      scopedOwner('UPDATE core.message_outbound SET destination_id=$1 WHERE delivery_id=$2', [
        'b'.repeat(64),
        accepted.deliveryId,
      ]),
    ).rejects.toThrow();
    await sender.runOne();
    expect(calls).toEqual([null]);
    await stack.ownerQuery(
      "UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second' WHERE data->>'deliveryId'=$1",
      [accepted.deliveryId],
    );
    await expect(makeSender('b'.repeat(64)).runOne()).rejects.toMatchObject({
      code: 'permission_denied',
    });
    expect(calls).toHaveLength(1);
    await makeSender(peer.destinationId).runOne();
    expect(calls[1]).toMatchObject({ taskId: 'same-task', state: 'running' });
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({
      outcome: 'accepted',
      receipt: { state: 'completed' },
    });
    // Fixture-only owner inserts a pre-migration row; new enqueue API never permits NULL.
    const legacy = await sender.enqueue(intent(randomUUID()));
    await stack.ownerQuery('ALTER TABLE core.message_outbound DISABLE TRIGGER message_destination');
    try {
      await scopedOwner(
        'UPDATE core.message_outbound SET destination_id=NULL WHERE delivery_id=$1',
        [legacy.deliveryId],
      );
    } finally {
      await stack.ownerQuery(
        'ALTER TABLE core.message_outbound ENABLE TRIGGER message_destination',
      );
    }
    await expect(sender.runOne()).rejects.toMatchObject({ code: 'permission_denied' });
    expect(calls).toHaveLength(2);
    // Retire only this synthetic legacy obligation so it cannot consume later fixtures.
    await stack.ownerQuery("UPDATE pgboss.job SET state='cancelled' WHERE data->>'deliveryId'=$1", [
      legacy.deliveryId,
    ]);
    await sender.reconcile();
  });
  it('rejects stale outbound settlement after the delivery generation changes', async () => {
    let release!: () => void;
    let entered!: () => void;
    const ready = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const peer = {
      recipientId: 'fixture',
      destinationId: 'a'.repeat(64),
      deliver: async () => {
        entered();
        await blocked;
        return { accepted: true as const, receipt: { taskId: 'late' } };
      },
    };
    const sender = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [peer],
      {
        maxConcurrentAdmissions: 8,
        admissionTimeoutMs: 10000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 3600,
        retentionSeconds: 7200,
        maxPayloadBytes: 65536,
        maxPending: 20,
      },
    );
    const accepted = await sender.enqueue(intent(randomUUID()));
    const running = sender.runOne();
    await Promise.race([
      ready,
      running.then(() => {
        throw new Error('delivery ended before transport');
      }),
    ]);
    const row = await withQueueTransaction(pool, identity, (tx) =>
      tx.client.query('SELECT job_id FROM core.message_outbound WHERE delivery_id=$1::uuid', [
        accepted.deliveryId,
      ]),
    );
    await stack.ownerQuery('UPDATE pgboss.job SET retry_count=retry_count+1 WHERE id=$1::uuid', [
      row.rows[0]!.job_id,
    ]);
    release();
    await expect(running).rejects.toMatchObject({ code: 'stale_attempt' });
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({
      outcome: 'pending',
      receipt: null,
    });
  });
  it('expires an undelivered obligation without calling the peer', async () => {
    let calls = 0;
    const sender = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [
        {
          recipientId: 'fixture',
          destinationId: 'a'.repeat(64),
          deliver: async () => {
            calls++;
            return { accepted: true as const, receipt: { taskId: 'unexpected' } };
          },
        },
      ],
      {
        maxConcurrentAdmissions: 8,
        admissionTimeoutMs: 10000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 3600,
        retentionSeconds: 7200,
        maxPayloadBytes: 65536,
        maxPending: 20,
      },
    );
    const expiresAt = await databaseExpiry(1000);
    const accepted = await sender.enqueue({ ...intent(randomUUID()), expiresAt });
    await waitForDatabaseExpiry(expiresAt);
    await sender.runOne();
    expect(calls).toBe(0);
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({ outcome: 'expired' });
  });
  it('keeps acceptance and short delivery independent from an occupied native work pool', async () => {
    const work = await make().accept(identity, intent(randomUUID()));
    const dispatch = await stack.ownerQuery(
      'SELECT dispatch_id FROM core.work_items w JOIN core.queue_dispatches d USING(tenant_id,work_item_id) WHERE w.run_id=$1::uuid',
      [work.nativeWorkId],
    );
    const active = await stack.withOnlyFixtureDispatch(String(dispatch.rows[0]!.dispatch_id), () =>
      stack.post('/v1/worker/claims', {}, stack.worker('worker-1', 'message-heavy-claim')),
    );
    expect(active.status, JSON.stringify(active.body)).toBe(201);
    const sender = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [
        {
          recipientId: 'fixture',
          destinationId: 'a'.repeat(64),
          deliver: async () => ({ accepted: true as const, receipt: { taskId: 'short-delivery' } }),
        },
      ],
      {
        maxConcurrentAdmissions: 8,
        admissionTimeoutMs: 10000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 3600,
        retentionSeconds: 7200,
        maxPayloadBytes: 65536,
        maxPending: 20,
      },
    );
    const start = performance.now();
    const accepted = await sender.enqueue(intent(randomUUID()));
    const acceptanceMs = performance.now() - start;
    const pickupStart = performance.now();
    await sender.runOne();
    const pickupAndDeliveryMs = performance.now() - pickupStart;
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({ outcome: 'accepted' });
    console.info(
      JSON.stringify({ fixture: 'message-heavy-pool', acceptanceMs, pickupAndDeliveryMs }),
    );
  });
  it('admits a governed invoice for a non-operator without granting settings or native run access', async () => {
    const saved = await stack.post(
      '/v1/agent-settings',
      {
        installationId: installation,
        settingsKey: 'invoice.processor',
        schemaKey: 'invoice.processor.v1',
        expectedVersion: 0,
        values: settingsValues(stack),
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const snapshot = await stack.post(
      '/v1/governance/snapshots',
      {
        installationId: installation,
        settingsKey: 'invoice.processor',
        expectedSettingsVersion: 1,
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(snapshot.status, JSON.stringify(snapshot.body)).toBe(201);
    const source = await finalizeArtifactViaApi(stack, 'synthetic invoice', randomUUID(), {
      mediaType: 'application/pdf',
    });
    const envelope = await finalizeArtifactViaApi(
      stack,
      JSON.stringify({ sourceArtifactId: source.artifactId }),
      randomUUID(),
    );
    const admission = {
      namespace: 'invoice:test-account',
      sourceArtifactId: source.artifactId,
      contentSha256: source.sha256,
      configurationSha256: saved.body['contentSha256'],
      installationId: installation,
      governanceSnapshotId: snapshot.body['snapshotId'],
      inputAttachments: [
        {
          artifactId: source.artifactId,
          sha256: source.sha256,
          byteLength: source.byteLength,
          mediaType: source.mediaType,
        },
      ],
      intake: {
        source: 'test',
        externalEventId: randomUUID(),
        artifactId: envelope.artifactId,
        artifact: {
          sha256: envelope.sha256,
          byteLength: envelope.byteLength,
          mediaType: envelope.mediaType,
          classification: envelope.classification,
        },
        sourceType: 'test.document',
      },
    };
    expect(
      (await stack.post('/v1/processing-items/admit', admission, stack.cam(randomUUID()))).status,
    ).toBe(403);
    const peer = { ...identity, principalId: stack.ids.cam! };
    await register('invoice', stack.ids['a2-mailbox-admin']!, 'processing.admit');
    for (const capability of ['messages.send', 'messages.read'])
      await stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1::uuid,gen_random_uuid(),$2::uuid,$3,\'{"recipientId":"invoice"}\'::jsonb)',
        [peer.tenantId, peer.principalId, capability],
      );
    const backend = createApiMessaging(
      pool,
      adapters.createTransactionalApiQueue(),
      [
        {
          id: 'invoice',
          installationId: installation,
          operations: ['invoice.submit.v1'],
          prepare: async () => ({ command: 'processing.admit', input: admission }),
        },
      ],
      limits,
    );
    const request: MessageIntent = {
      recipientId: 'invoice',
      messageId: randomUUID(),
      operation: 'invoice.submit.v1',
      input: { artifactId: source.artifactId },
      expiresAt: new Date(Date.now() + 300000).toISOString(),
    };
    const accepted = await backend.accept(peer, request);
    expect(accepted.state).toBe('queued');
    expect(await backend.get(peer, 'invoice', accepted.taskId)).toMatchObject({
      taskId: accepted.taskId,
      state: 'queued',
    });
    const stored = await withQueueTransaction(pool, peer, (tx) =>
      tx.client.query(
        'SELECT principal_id,admission_principal_id,run_id FROM core.message_bindings WHERE message_id=$1',
        [request.messageId],
      ),
    );
    expect(stored.rows[0]).toMatchObject({
      principal_id: peer.principalId,
      admission_principal_id: stack.ids['a2-mailbox-admin'],
    });
    expect(
      (await stack.get('/v1/runs/' + stored.rows[0]!.run_id, stack.cam(randomUUID()))).status,
    ).toBe(404);
    const audit = await stack.ownerQuery(
      "SELECT payload FROM core.events WHERE type_key='message.accepted' AND payload->>'messageId'=$1",
      [request.messageId],
    );
    expect(audit.rows[0]!.payload).toMatchObject({
      callerPrincipalId: peer.principalId,
      admissionPrincipalId: stack.ids['a2-mailbox-admin'],
    });
  });
  it('keeps continuation context and version checks before native admission', async () => {
    const queue = adapters.createTransactionalApiQueue();
    const prepare = prepareQuery;
    const backend = createApiMessaging(
      pool,
      queue,
      [
        {
          id: 'fixture',
          installationId: installation,
          operations: ['inspect.v1'],
          prepare,
          continue: prepare,
        },
      ],
      limits,
    );
    const first = await backend.accept(identity, intent(randomUUID()));
    // Controlled native-state fixture; queue wait/park execution has its own native tests.
    await stack.ownerQuery(
      "UPDATE core.runs SET lifecycle='waiting',version=version+1 WHERE run_id=$1::uuid",
      [first.nativeWorkId],
    );
    const waiting = await backend.get(identity, 'fixture', first.taskId);
    const next = {
      ...intent(randomUUID()),
      taskId: first.taskId,
      contextId: first.contextId,
      expectedVersion: waiting.version,
    };
    await expect(backend.accept(identity, { ...next, contextId: 'wrong' })).rejects.toMatchObject({
      code: 'idempotency_conflict',
    });
    await expect(
      backend.accept(identity, { ...next, expectedVersion: waiting.version - 1 }),
    ).rejects.toMatchObject({ code: 'version_conflict' });
    const continued = await backend.accept(identity, next);
    expect(continued.taskId).toBe(first.taskId);
    expect(continued.contextId).toBe(first.contextId);
    expect(continued.version).toBeGreaterThan(waiting.version);
    expect((await backend.accept(identity, next)).nativeWorkId).toBe(continued.nativeWorkId);
  });
  it('rechecks peer cancellation authority inside the effect transaction and preserves actor', async () => {
    const peer = { ...identity, principalId: stack.ids.cam! };
    for (const capability of ['messages.send', 'messages.read', 'messages.cancel'])
      await stack.ownerQuery(
        'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1::uuid,gen_random_uuid(),$2::uuid,$3,\'{"recipientId":"fixture"}\'::jsonb)',
        [peer.tenantId, peer.principalId, capability],
      );
    let racing = false;
    let connections = 0;
    const proxy = new Proxy(pool, {
      get(target, key) {
        if (key === 'connect')
          return async () => {
            if (racing && ++connections === 2) {
              racing = false;
              await stack.ownerQuery(
                "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE principal_id=$1::uuid AND capability='messages.cancel' AND scope->>'recipientId'='fixture'",
                [peer.principalId],
              );
            }
            return target.connect();
          };
        const value = Reflect.get(target, key);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
    const backend = createApiMessaging(
      proxy,
      adapters.createTransactionalApiQueue(),
      [
        {
          id: 'fixture',
          installationId: installation,
          operations: ['inspect.v1'],
          prepare: prepareQuery,
        },
      ],
      limits,
    );
    const task = await backend.accept(peer, intent(randomUUID()));
    racing = true;
    await expect(backend.cancel(peer, 'fixture', task.taskId, randomUUID())).rejects.toMatchObject({
      code: 'permission_denied',
    });
    expect((await backend.get(peer, 'fixture', task.taskId)).state).toBe('queued');
    await stack.ownerQuery(
      'INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1::uuid,gen_random_uuid(),$2::uuid,\'messages.cancel\',\'{"recipientId":"fixture"}\'::jsonb)',
      [peer.tenantId, peer.principalId],
    );
    expect((await backend.cancel(peer, 'fixture', task.taskId, randomUUID())).state).toBe(
      'cancelled',
    );
    const audit = await stack.ownerQuery(
      "SELECT payload FROM core.events WHERE type_key='message.cancel_requested' AND payload->>'taskId'=$1",
      [task.taskId],
    );
    expect(audit.rows[0]!.payload).toMatchObject({
      callerPrincipalId: peer.principalId,
      admissionPrincipalId: identity.principalId,
    });
  });
  it('recovers a missing broker job with the same immutable delivery identity', async () => {
    const received: string[] = [];
    const sender = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [
        {
          recipientId: 'fixture',
          destinationId: 'a'.repeat(64),
          deliver: async (request) => {
            received.push(request.messageId);
            return { accepted: true as const, receipt: { taskId: 'restored' } };
          },
        },
      ],
      {
        maxConcurrentAdmissions: 8,
        admissionTimeoutMs: 10000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 3600,
        retentionSeconds: 7200,
        maxPayloadBytes: 65536,
        maxPending: 20,
      },
    );
    const request = intent(randomUUID());
    const accepted = await sender.enqueue(request);
    await stack.queueFixtureQuery("DELETE FROM pgboss.job WHERE data->>'deliveryId'=$1", [
      accepted.deliveryId,
    ]);
    expect(await sender.reconcile()).toBe(1);
    await sender.runOne();
    expect(received).toEqual([request.messageId]);
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({ outcome: 'accepted' });
  });
  it('refuses a new message at the backlog limit but still answers a replay', async () => {
    // Earlier tests may leave this principal's messages pending: set the limit above them.
    const before = await withQueueTransaction(pool, identity, (tx) =>
      tx.client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM core.message_outbound WHERE outcome='pending'",
      ),
    );
    const sender = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [
        {
          recipientId: 'fixture',
          destinationId: 'a'.repeat(64),
          deliver: async () => ({ accepted: true as const, receipt: {} }),
        },
      ],
      {
        maxConcurrentAdmissions: 8,
        admissionTimeoutMs: 10000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 3600,
        retentionSeconds: 7200,
        maxPayloadBytes: 65536,
        maxPending: Number(before.rows[0]!.count) + 2,
      },
    );
    const first = intent(randomUUID());
    const accepted = await sender.enqueue(first);
    await sender.enqueue(intent(randomUUID()));
    await expect(sender.enqueue(intent(randomUUID()))).rejects.toMatchObject({
      code: 'overloaded',
    });
    expect(await sender.enqueue(first)).toMatchObject({
      deliveryId: accepted.deliveryId,
      replay: true,
    });
  });
  it('expires missing jobs and retains tombstones through their configured horizon', async () => {
    let calls = 0;
    const sender = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [
        {
          recipientId: 'fixture',
          destinationId: 'a'.repeat(64),
          deliver: async () => {
            calls++;
            return { accepted: true as const, receipt: {} };
          },
        },
      ],
      {
        maxConcurrentAdmissions: 8,
        admissionTimeoutMs: 10000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 1,
        retentionSeconds: 2,
        maxPayloadBytes: 65536,
        maxPending: 20,
      },
    );
    const expiresAt = await databaseExpiry(900);
    const accepted = await sender.enqueue({ ...intent(randomUUID()), expiresAt });
    await stack.queueFixtureQuery("DELETE FROM pgboss.job WHERE data->>'deliveryId'=$1", [
      accepted.deliveryId,
    ]);
    await waitForDatabaseExpiry(expiresAt);
    await sender.reconcile();
    expect(calls).toBe(0);
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({ outcome: 'expired' });
    await new Promise((resolve) => setTimeout(resolve, 2600));
    // Reconcile no longer purges; the scheduled purge removes the tombstone.
    await sender.reconcile();
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({ outcome: 'expired' });
    await sender.purgeRetention();
    await expect(sender.inspect(accepted.deliveryId)).rejects.toMatchObject({ code: 'not_found' });
  });
  it('keeps delivered messages and receipts for the retention window, then purges them', async () => {
    const outbox = (retentionSeconds: number, maxTtlSeconds: number) =>
      createMessageOutbox(
        pool,
        adapters.createTransactionalApiQueue(),
        identity,
        [
          {
            recipientId: 'fixture',
            destinationId: 'a'.repeat(64),
            deliver: async () => ({
              accepted: true as const,
              receipt: { state: 'completed', nativeWorkId: 'w-' + randomUUID() },
            }),
          },
        ],
        {
          maxConcurrentAdmissions: 8,
          admissionTimeoutMs: 10000,
          retryLimit: 2,
          retryDelaySeconds: 1,
          timeoutMs: 1000,
          maxTtlSeconds,
          retentionSeconds,
          maxPayloadBytes: 65536,
          maxPending: 20,
        },
      );
    const deliver = async (sender: ReturnType<typeof outbox>) => {
      const accepted = await sender.enqueue({
        ...intent(randomUUID()),
        expiresAt: await databaseExpiry(900),
      });
      for (
        let i = 0;
        i < 20 && (await sender.inspect(accepted.deliveryId)).outcome === 'pending';
        i++
      )
        await sender.runOne();
      expect(await sender.inspect(accepted.deliveryId)).toMatchObject({
        outcome: 'accepted',
        receipt: { state: 'completed' },
      });
      return accepted.deliveryId;
    };
    // Default policy: delivered messages and receipts are retained for exactly 90 days.
    const kept = outbox(messageRetentionSeconds(), 1);
    const keptId = await deliver(kept);
    const window = await withQueueTransaction(pool, identity, (tx) =>
      tx.client.query<{ seconds: string }>(
        'SELECT extract(epoch FROM retain_until-created_at)::bigint::text AS seconds FROM core.message_outbound WHERE delivery_id=$1::uuid',
        [keptId],
      ),
    );
    expect(Number(window.rows[0]!.seconds)).toBe(90 * 86_400);
    // A short configured retention: retained before expiry, purged by the scheduled purge after.
    const short = outbox(2, 1);
    const shortId = await deliver(short);
    await short.purgeRetention();
    expect(await short.inspect(shortId)).toMatchObject({ outcome: 'accepted' });
    await new Promise((resolve) => setTimeout(resolve, 4200));
    await short.purgeRetention();
    await expect(short.inspect(shortId)).rejects.toMatchObject({ code: 'not_found' });
    await kept.purgeRetention();
    expect(await kept.inspect(keptId)).toMatchObject({
      outcome: 'accepted',
      receipt: { state: 'completed' },
    });
  });
  it('purges native and external messages from non-delivery senders on the scheduled purge', async () => {
    const sender = { ...identity, principalId: stack.ids.cam!, requestId: randomUUID() };
    for (const capability of ['messages.send', 'messages.read'])
      await stack.ownerQuery(
        `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
         SELECT $1::uuid,gen_random_uuid(),$2::uuid,$3,'{"recipientId":"fixture"}'::jsonb
         WHERE NOT EXISTS (SELECT 1 FROM core.capability_grants WHERE tenant_id=$1::uuid
           AND principal_id=$2::uuid AND capability=$3 AND scope->>'recipientId'='fixture'
           AND revoked_at IS NULL)`,
        [sender.tenantId, sender.principalId, capability],
      );
    // Wide enough for host/database clock skew in the expiry check.
    const short = { maxTtlSeconds: 3, retentionSeconds: 3 };
    // Native message from a sender that is not a delivery principal; settle its run.
    const native = createApiMessaging(
      pool,
      adapters.createTransactionalApiQueue(),
      [
        {
          id: 'fixture',
          installationId: installation,
          operations: ['inspect.v1'],
          prepare: prepareQuery,
        },
      ],
      { ...limits, ...short },
    );
    const messageId = randomUUID();
    await native.accept(sender, { ...intent(messageId), expiresAt: await databaseExpiry(2000) });
    const binding = await withQueueTransaction(pool, sender, (tx) =>
      tx.client.query<{ run_id: string }>(
        'SELECT run_id FROM core.message_bindings WHERE message_id=$1',
        [messageId],
      ),
    );
    const runId = binding.rows[0]!.run_id;
    // Controlled fixture settlement, as in the cohort lifecycle suite.
    await stack.ownerQuery(
      `UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed' WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
      [sender.tenantId, runId],
    );
    await stack.ownerQuery(
      `UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1::uuid AND work_item_id IN (SELECT work_item_id FROM core.work_items WHERE run_id=$2::uuid)`,
      [sender.tenantId, runId],
    );
    await stack.ownerQuery(
      `UPDATE core.runs SET lifecycle='failed' WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
      [sender.tenantId, runId],
    );
    // External message from the same non-delivery sender, delivered and finished.
    const outboxFor = (who: RequestIdentity) =>
      createMessageOutbox(
        pool,
        adapters.createTransactionalApiQueue(),
        who,
        [
          {
            recipientId: 'fixture',
            destinationId: 'a'.repeat(64),
            deliver: async () => ({ accepted: true as const, receipt: { state: 'completed' } }),
          },
        ],
        {
          maxConcurrentAdmissions: 8,
          admissionTimeoutMs: 10000,
          retryLimit: 2,
          retryDelaySeconds: 1,
          timeoutMs: 1000,
          maxPayloadBytes: 65536,
          maxPending: 20,
          ...short,
        },
      );
    const senderOutbox = outboxFor(sender);
    const delivered = await senderOutbox.enqueue({
      ...intent(randomUUID()),
      expiresAt: await databaseExpiry(2000),
    });
    for (
      let i = 0;
      i < 20 && (await senderOutbox.inspect(delivered.deliveryId)).outcome === 'pending';
      i++
    )
      await senderOutbox.runOne();
    expect((await senderOutbox.inspect(delivered.deliveryId)).outcome).toBe('accepted');
    const remaining = async () =>
      Number(
        (
          await withQueueTransaction(pool, sender, (tx) =>
            tx.client.query<{ count: string }>(
              'SELECT count(*)::text AS count FROM core.message_bindings WHERE message_id=$1',
              [messageId],
            ),
          )
        ).rows[0]!.count,
      );
    expect(await remaining()).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 6500));
    // Only the delivery principal runs the scheduled purge.
    await outboxFor(identity).purgeRetention();
    expect(await remaining()).toBe(0);
    await expect(senderOutbox.inspect(delivered.deliveryId)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
  it('purges retained native messages in a tenant without a delivery host on the next admission', async () => {
    // Wide enough for host/database clock skew in the expiry check.
    const short = { maxTtlSeconds: 3, retentionSeconds: 3 };
    const native = createApiMessaging(
      pool,
      adapters.createTransactionalApiQueue(),
      [
        {
          id: 'fixture',
          installationId: installation,
          operations: ['inspect.v1'],
          prepare: prepareQuery,
        },
      ],
      { ...limits, ...short },
      // Admission purges are throttled per tenant; the test waits longer than this.
      { retentionPurgeIntervalMs: 1000 },
    );
    const oldId = randomUUID();
    await native.accept(identity, { ...intent(oldId), expiresAt: await databaseExpiry(2000) });
    const count = async (messageId: string) =>
      Number(
        (
          await withQueueTransaction(pool, identity, (tx) =>
            tx.client.query<{ count: string; run_id: string | null }>(
              'SELECT count(*)::text AS count, max(run_id::text) AS run_id FROM core.message_bindings WHERE message_id=$1',
              [messageId],
            ),
          )
        ).rows[0]!.count,
      );
    const run = await withQueueTransaction(pool, identity, (tx) =>
      tx.client.query<{ run_id: string }>(
        'SELECT run_id FROM core.message_bindings WHERE message_id=$1',
        [oldId],
      ),
    );
    const runId = run.rows[0]!.run_id;
    for (const sql of [
      `UPDATE core.work_items SET lifecycle='settled',settlement_kind='failed' WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
      `UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=$1::uuid AND work_item_id IN (SELECT work_item_id FROM core.work_items WHERE run_id=$2::uuid)`,
      `UPDATE core.runs SET lifecycle='failed' WHERE tenant_id=$1::uuid AND run_id=$2::uuid`,
    ])
      await stack.ownerQuery(sql, [identity.tenantId, runId]);
    expect(await count(oldId)).toBe(1);
    await new Promise((resolve) => setTimeout(resolve, 6500));
    // No delivery host and no reconcile: the next native admission runs the purge.
    await native.accept(identity, {
      ...intent(randomUUID()),
      expiresAt: await databaseExpiry(2000),
    });
    expect(await count(oldId)).toBe(0);
  });
  it('carries the admitting trace through a retry, a status-read follow-up and recovery', async () => {
    const admitted = `00-${'4b'.repeat(16)}-${'1c'.repeat(8)}-01`;
    const seen: (string | undefined)[] = [];
    const attempts: DeliveryAttempt[] = [];
    let calls = 0;
    const settings = {
      maxConcurrentAdmissions: 8,
      admissionTimeoutMs: 10000,
      retryLimit: 3,
      retryDelaySeconds: 1,
      timeoutMs: 1000,
      maxTtlSeconds: 3600,
      retentionSeconds: 7200,
      maxPayloadBytes: 65536,
      maxPending: 20,
    };
    const sender = createMessageOutbox(
      pool,
      adapters.createTransactionalApiQueue(),
      identity,
      [
        {
          recipientId: 'fixture',
          destinationId: 'a'.repeat(64),
          waitForResult: true,
          deliver: async (_request, _signal, _previous, context) => {
            seen.push(context?.traceparent);
            calls++;
            if (calls === 1) throw Object.assign(new Error('raw detail'), { code: 'overloaded' });
            return {
              accepted: true as const,
              receipt: { state: calls === 2 ? 'running' : 'completed' },
            };
          },
        },
      ],
      settings,
      { observer: (attempt) => attempts.push(attempt) },
    );
    const request = intent(randomUUID());
    const accepted = await sender.enqueue(request, admitted);
    const ready = () =>
      stack.ownerQuery(
        "UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second' WHERE data->>'deliveryId'=$1",
        [accepted.deliveryId],
      );
    for (let round = 0; round < 3; round++) {
      await ready();
      expect(await sender.runOne()).toBe(true);
    }
    expect(attempts.map((a) => a.result)).toEqual(['retry', 'pending', 'accepted']);
    expect(attempts[0]).toMatchObject({ code: 'overloaded', attempt: 1 });
    expect(JSON.stringify(attempts)).not.toContain('raw detail');
    expect(seen).toHaveLength(3);
    for (const value of seen) {
      expect(parseTraceparent(value)?.traceId).toBe('4b'.repeat(16));
      expect(value).not.toBe(admitted);
    }
    expect(new Set(seen).size).toBe(3);
    expect(attempts.every((a) => a.traceId === '4b'.repeat(16))).toBe(true);
    expect(await sender.inspect(accepted.deliveryId)).toMatchObject({
      outcome: 'accepted',
      traceparent: admitted,
    });
    await expect(
      scopedOwner('UPDATE core.message_outbound SET traceparent=NULL WHERE delivery_id=$1', [
        accepted.deliveryId,
      ]),
    ).rejects.toThrow();

    // A delivery that recovery recreates keeps the stored context.
    const recovered = intent(randomUUID());
    const second = await sender.enqueue(recovered, admitted);
    await stack.queueFixtureQuery("DELETE FROM pgboss.job WHERE data->>'deliveryId'=$1", [
      second.deliveryId,
    ]);
    expect(await sender.reconcile()).toBe(1);
    calls = 2;
    seen.length = 0;
    expect(await sender.runOne()).toBe(true);
    expect(parseTraceparent(seen[0])?.traceId).toBe('4b'.repeat(16));

    // An obligation without a stored context (written before migration 229 or by a host on
    // the previous release) is delivered under a new trace and does not fail.
    const legacy = intent(randomUUID());
    const third = await sender.enqueue(legacy);
    seen.length = 0;
    expect(await sender.runOne()).toBe(true);
    expect(parseTraceparent(seen[0])).toBeDefined();
    expect(parseTraceparent(seen[0])?.traceId).not.toBe('4b'.repeat(16));
    expect(await sender.inspect(third.deliveryId)).toMatchObject({ outcome: 'accepted' });
  });

  it('signals replays and returns the stored trace on both recipient kinds', async () => {
    const identity2 = (correlationId: string): RequestIdentity => ({
      ...identity,
      requestId: randomUUID(),
      correlationId,
    });
    const admitted = `00-${'5d'.repeat(16)}-${'2e'.repeat(8)}-01`;
    const native = make();
    const request = intent(randomUUID());
    const first: MessageRequestContext = { traceparent: admitted };
    const correlationId = randomUUID();
    const task = await native.accept(identity2(correlationId), request, first);
    const event = await stack.ownerQuery(
      "SELECT correlation_id FROM core.events WHERE type_key='message.accepted' AND payload->>'messageId'=$1",
      [request.messageId],
    );
    expect(event.rows).toEqual([{ correlation_id: correlationId }]);
    expect(first.replay).toBe(false);
    const again: MessageRequestContext = {
      traceparent: `00-${'6f'.repeat(16)}-${'3a'.repeat(8)}-01`,
    };
    await native.accept(identity, request, again);
    expect(again.replay).toBe(true);
    const read: MessageRequestContext = {};
    await native.get(identity, 'fixture', task.taskId, read);
    expect(read.messageTraceparent).toBe(admitted);
    // Message rows are visible only to their owning principal.
    const stored = await asTenant(identity.principalId, (client) =>
      client.query('SELECT traceparent FROM core.message_bindings WHERE message_id=$1', [
        request.messageId,
      ]),
    );
    expect(stored.rows).toEqual([{ traceparent: admitted }]);

    const external = createExternalMessageBackend(
      pool,
      adapters.createTransactionalApiQueue(),
      [
        {
          id: 'fixture',
          destinationId: 'c'.repeat(64),
          operations: ['inspect.v1'],
          validate: (input) => input,
          acceptOrInspect: async () => ({ state: 'queued' }),
        },
      ],
      {
        maxConcurrentAdmissions: 8,
        admissionTimeoutMs: 10000,
        retryLimit: 2,
        retryDelaySeconds: 1,
        timeoutMs: 1000,
        maxTtlSeconds: 3600,
        retentionSeconds: 7200,
        maxPayloadBytes: 65536,
        maxPending: 20,
      },
    );
    const outbound = intent(randomUUID());
    const sent: MessageRequestContext = { traceparent: admitted };
    const externalTask = await external.accept(identity, outbound, sent);
    expect(sent.replay).toBe(false);
    const resent: MessageRequestContext = {};
    await external.accept(identity, outbound, resent);
    expect(resent.replay).toBe(true);
    const polled: MessageRequestContext = {};
    await external.get(identity, 'fixture', externalTask.taskId, polled);
    expect(polled.messageTraceparent).toBe(admitted);
    const counts = await external.obligations(identity);
    expect(counts.outcomes['pending']).toBeGreaterThanOrEqual(1);
    expect(counts.oldestPendingAgeSeconds).toBeGreaterThanOrEqual(0);
    // The host's spend series read the spend tables as the queue role (migration 293).
    const spend = await external.spend(identity);
    expect(spend.suspensions).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(spend.budgets)).toBe(true);
  });

  it('plans the backlog and metrics queries on the partial pending index', async () => {
    const client = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await client.connect();
    const plans: Record<string, string> = {};
    try {
      await client.query('SET ROLE agentdb_owner');
      // A fixture table is small; disable sequential scans to show the index applies.
      await client.query('SET enable_seqscan=off');
      for (const [name, sql] of Object.entries({
        backlog: "SELECT count(*) FROM core.message_outbound WHERE outcome='pending'",
        oldest:
          "SELECT min(created_at) FROM core.message_outbound WHERE tenant_id=$1::uuid AND principal_id=$2::uuid AND outcome='pending'",
      })) {
        const result = await client.query(
          `EXPLAIN (COSTS OFF) ${sql}`,
          name === 'oldest' ? [identity.tenantId, identity.principalId] : [],
        );
        plans[name] = result.rows
          .map((row: Record<string, unknown>) => row['QUERY PLAN'])
          .join(' | ');
      }
    } finally {
      await client.end();
    }
    console.info(JSON.stringify({ messageOutboundPlans: plans }));
    expect(plans['backlog']).toContain('message_outbound_pending_idx');
    expect(plans['oldest']).toContain('message_outbound_pending_idx');
  });

  it('keeps threads separate per caller when two callers use the same contextId', async () => {
    const other = { ...identity, principalId: stack.ids.cam!, requestId: randomUUID() };
    for (const capability of ['messages.send', 'messages.read'])
      await stack.ownerQuery(
        `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
         SELECT $1::uuid,gen_random_uuid(),$2::uuid,$3,'{"recipientId":"fixture"}'::jsonb
         WHERE NOT EXISTS (SELECT 1 FROM core.capability_grants WHERE tenant_id=$1::uuid
           AND principal_id=$2::uuid AND capability=$3 AND scope->>'recipientId'='fixture'
           AND revoked_at IS NULL)`,
        [other.tenantId, other.principalId, capability],
      );
    await budget(other.tenantId!, other.principalId);
    const contextId = randomUUID();
    const mine = await make().accept(identity, { ...intent(randomUUID()), contextId });
    const theirs = await make().accept(other, { ...intent(randomUUID()), contextId });
    expect(mine.taskId).not.toBe(theirs.taskId);
    expect(mine.contextId).toBe(contextId);
    expect(theirs.contextId).toBe(contextId);
    await expect(make().get(other, 'fixture', mine.taskId)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(make().get(identity, 'fixture', theirs.taskId)).rejects.toMatchObject({
      code: 'not_found',
    });
    expect((await make().list(other, 'fixture', 20)).tasks.map((t) => t.taskId)).not.toContain(
      mine.taskId,
    );
    expect((await make().list(identity, 'fixture', 20)).tasks.map((t) => t.taskId)).not.toContain(
      theirs.taskId,
    );
    await expect(
      make().accept(other, {
        ...intent(randomUUID()),
        contextId,
        taskId: mine.taskId,
        expectedVersion: mine.version,
      }),
    ).rejects.toMatchObject({ code: expect.stringMatching(/^(not_found|invalid_transition)$/) });
    const foreignTenant = {
      ...identity,
      tenantId: stack.ids['tenantB']!,
      principalId: stack.ids['bev']!,
    };
    for (const attempt of [
      () => make().get(foreignTenant, 'fixture', mine.taskId),
      () =>
        make().accept(foreignTenant, {
          ...intent(randomUUID()),
          contextId,
          taskId: mine.taskId,
          expectedVersion: mine.version,
        }),
    ])
      await expect(attempt()).rejects.toMatchObject({
        code: expect.stringMatching(/^(not_found|permission_denied|invalid_transition)$/),
      });
  });

  it('hides tasks from a granted second principal and from a second tenant', async () => {
    const grant = async (tenantId: string, principalId: string) => {
      for (const capability of ['messages.send', 'messages.read', 'messages.cancel'])
        await stack.ownerQuery(
          `INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope)
           SELECT $1::uuid,gen_random_uuid(),$2::uuid,$3,'{"recipientId":"fixture"}'::jsonb
           WHERE NOT EXISTS (SELECT 1 FROM core.capability_grants WHERE tenant_id=$1::uuid
             AND principal_id=$2::uuid AND capability=$3 AND scope->>'recipientId'='fixture'
             AND revoked_at IS NULL)`,
          [tenantId, principalId, capability],
        );
    };
    const sameTenant = { ...identity, principalId: stack.ids.cam! };
    const otherTenant = {
      ...identity,
      tenantId: stack.ids['tenantB']!,
      principalId: stack.ids['bev']!,
    };
    await grant(sameTenant.tenantId, sameTenant.principalId);
    await grant(otherTenant.tenantId, otherTenant.principalId);
    const owned = await make().accept(identity, intent(randomUUID()));
    // The granted peer passes the capability check, so only row scoping can hide the task.
    await expect(make().get(sameTenant, 'fixture', owned.taskId)).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(
      make().cancel(sameTenant, 'fixture', owned.taskId, randomUUID()),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect((await make().list(sameTenant, 'fixture', 20)).tasks.map((t) => t.taskId)).not.toContain(
      owned.taskId,
    );
    for (const attempt of [
      () => make().get(otherTenant, 'fixture', owned.taskId),
      () => make().cancel(otherTenant, 'fixture', owned.taskId, randomUUID()),
    ])
      await expect(attempt()).rejects.toMatchObject({
        code: expect.stringMatching(/^(not_found|permission_denied)$/),
      });
    const foreign = await make()
      .list(otherTenant, 'fixture', 20)
      .catch((error: { code?: string }) => {
        expect(error.code).toMatch(/^(not_found|permission_denied)$/);
        return { tasks: [] };
      });
    expect(foreign.tasks.map((t) => t.taskId)).not.toContain(owned.taskId);
    // The owner still sees its own task.
    expect((await make().get(identity, 'fixture', owned.taskId)).taskId).toBe(owned.taskId);
  });

  it('reserves, refuses, races, settles and suspends message spend per caller', async () => {
    const priceVersion = `message-spend-${randomUUID()}`;
    await stack.ownerQuery(
      `INSERT INTO core.model_price_versions(price_version,currency,rates,content_sha256,reviewed_by)
       VALUES($1,'USD',$2::jsonb,decode(repeat('00',32),'hex'),'test-reviewer')`,
      [
        priceVersion,
        JSON.stringify({ 'model.test': { inputPerMillion: '1', outputPerMillion: '2' } }),
      ],
    );
    const current = await stack.ownerQuery(
      "SELECT count(*)::int AS n FROM core.agent_settings WHERE tenant_id=$1 AND installation_id=$2 AND settings_key='model-spend'",
      [identity.tenantId, installation],
    );
    const policy = await stack.post(
      '/v1/agent-settings',
      {
        installationId: installation,
        settingsKey: 'model-spend',
        schemaKey: 'model.spend.v1',
        expectedVersion: current.rows[0].n,
        values: { currency: 'USD', priceVersion, maxRunCost: '5' },
      },
      stack.mailboxAdmin(randomUUID()),
    );
    expect(policy.status, JSON.stringify(policy.body)).toBe(200);
    const admin = stack.ids['a2-mailbox-admin']!;
    const put = (amount: string, spike?: [string, number]) =>
      asTenant(admin, (client) =>
        client.query('SELECT core.put_message_spend_budget($1::uuid,$2,$3,$4,$5,$6) AS budget', [
          identity.principalId,
          'day',
          'USD',
          amount,
          spike?.[0] ?? null,
          spike?.[1] ?? null,
        ]),
      );
    const used = async () =>
      (
        await stack.ownerQuery(
          "SELECT count(*)::int AS n, COALESCE(sum(COALESCE(settled,reserved)),0)::text AS total FROM core.message_spend_reservations WHERE tenant_id=$1 AND principal_id=$2 AND created_at >= date_trunc('day', clock_timestamp() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
          [identity.tenantId, identity.principalId],
        )
      ).rows[0] as { n: number; total: string };
    const runs = async () =>
      Number(
        (
          await stack.ownerQuery('SELECT count(*) AS n FROM core.runs WHERE tenant_id=$1', [
            identity.tenantId,
          ])
        ).rows[0].n,
      );
    const backend = make();
    const before = Number((await used()).total);

    // A budget smaller than one run's cap refuses before any work exists.
    await put(String(before + 4));
    const runsBefore = await runs();
    const tooBig = intent(randomUUID());
    const refusal = await backend.accept(identity, tooBig).catch((error: unknown) => error);
    expect(refusal).toMatchObject({ code: 'budget_exhausted', retryable: true });
    const seconds = (refusal as { retryAfterSeconds: number }).retryAfterSeconds;
    expect(seconds).toBeGreaterThanOrEqual(1);
    expect(seconds).toBeLessThanOrEqual(86400);
    expect(await runs()).toBe(runsBefore);
    expect(
      (
        await stack.ownerQuery('SELECT 1 FROM core.message_bindings WHERE message_id=$1', [
          tooBig.messageId,
        ])
      ).rowCount,
    ).toBe(0);

    // Two admissions racing for the last of a budget admit exactly one.
    await put(String(before + 7));
    const results = await Promise.allSettled([
      backend.accept(identity, intent(randomUUID())),
      backend.accept(identity, intent(randomUUID())),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(
      results
        .filter((r) => r.status === 'rejected')
        .map((r) => (r as PromiseRejectedResult).reason),
    ).toMatchObject([{ code: 'budget_exhausted' }]);
    const admitted = (
      results.find((r) => r.status === 'fulfilled') as PromiseFulfilledResult<MessageTask>
    ).value;
    expect(Number((await used()).total)).toBe(before + 5);

    // A replay reserves nothing.
    const replayed = intent(randomUUID());
    await put(String(before + 100));
    await backend.accept(identity, replayed);
    const afterFirst = await used();
    await backend.accept(identity, replayed);
    expect(await used()).toEqual(afterFirst);

    // Settling releases the unused part, idempotently; a new admission can use it.
    await put(String(Number(afterFirst.total) + 4));
    await expect(backend.accept(identity, intent(randomUUID()))).rejects.toMatchObject({
      code: 'budget_exhausted',
    });
    await backend.cancel(identity, 'fixture', admitted.taskId, randomUUID());
    const settledRow = await stack.ownerQuery(
      'SELECT settled::text FROM core.message_spend_reservations WHERE tenant_id=$1 AND run_id=$2',
      [identity.tenantId, admitted.taskId],
    );
    expect(Number(settledRow.rows[0].settled)).toBe(0);
    await stack.ownerQuery('SELECT core.settle_message_spend($1::uuid,$2::uuid)', [
      identity.tenantId,
      admitted.taskId,
    ]);
    expect(
      (
        await stack.ownerQuery(
          'SELECT settled::text FROM core.message_spend_reservations WHERE tenant_id=$1 AND run_id=$2',
          [identity.tenantId, admitted.taskId],
        )
      ).rows,
    ).toEqual(settledRow.rows);
    await backend.accept(identity, intent(randomUUID()));

    // A caller without a budget is refused.
    const saved = await stack.ownerQuery(
      'DELETE FROM core.message_spend_budgets WHERE tenant_id=$1 AND (principal_id=$2 OR principal_id IS NULL) RETURNING *',
      [identity.tenantId, identity.principalId],
    );
    await expect(backend.accept(identity, intent(randomUUID()))).rejects.toMatchObject({
      code: 'budget_exhausted',
    });
    for (const row of saved.rows)
      await stack.ownerQuery(
        `INSERT INTO core.message_spend_budgets(tenant_id,budget_id,principal_id,period,currency,amount,
          spike_amount,spike_window_seconds,revision,updated_by,updated_at)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
        [
          row.tenant_id,
          row.budget_id,
          row.principal_id,
          row.period,
          row.currency,
          row.amount,
          row.spike_amount,
          row.spike_window_seconds,
          row.revision,
          row.updated_by,
          row.updated_at,
        ],
      );

    // A spike suspends the caller; the suspension survives the refusal until lifted.
    await put('1000000', ['6', 3600]);
    await expect(backend.accept(identity, intent(randomUUID()))).rejects.toMatchObject({
      code: 'caller_suspended',
    });
    const suspended = await stack.ownerQuery(
      'SELECT suspension_id FROM core.message_spend_suspensions WHERE tenant_id=$1 AND principal_id=$2 AND lifted_at IS NULL',
      [identity.tenantId, identity.principalId],
    );
    expect(suspended.rowCount).toBe(1);
    await put('1000000');
    await expect(backend.accept(identity, intent(randomUUID()))).rejects.toMatchObject({
      code: 'caller_suspended',
    });
    await expect(
      asTenant(admin, (client) =>
        client.query('SELECT core.lift_message_spend_suspension($1::uuid,$2::uuid,$3)', [
          identity.tenantId,
          identity.principalId,
          'reviewed',
        ]),
      ),
    ).rejects.toThrow();
    const platform = await stack.ownerQuery(
      "SELECT principal_id FROM core.principals WHERE kind='platform_admin' LIMIT 1",
    );
    const adminPool = new pg.Pool({ ...stack.apiConnection, user: 'agentdb_api' });
    const client = await adminPool.connect();
    try {
      await client.query('BEGIN');
      await beginRequest(client, {
        scope: 'platform',
        principalId: String(platform.rows[0]!.principal_id),
        requestId: randomUUID(),
        correlationId: randomUUID(),
      });
      await client.query('SELECT core.lift_message_spend_suspension($1::uuid,$2::uuid,$3)', [
        identity.tenantId,
        identity.principalId,
        'spike reviewed by the operator',
      ]);
      await client.query('COMMIT');
    } finally {
      client.release();
      await adminPool.end();
    }
    await backend.accept(identity, intent(randomUUID()));
    const events = await stack.ownerQuery(
      "SELECT type_key, count(*)::int AS n FROM core.events WHERE tenant_id=$1 AND type_key IN ('message.budget_changed','message.caller_suspended','message.suspension_lifted') GROUP BY type_key ORDER BY type_key",
      [identity.tenantId],
    );
    expect(events.rows.map((row: { type_key: string }) => row.type_key)).toEqual([
      'message.budget_changed',
      'message.caller_suspended',
      'message.suspension_lifted',
    ]);
  });
});
