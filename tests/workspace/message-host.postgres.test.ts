import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createApiMessaging,
  type createExternalMessageBackend,
  type ExternalMessageRecipient,
  type MessageRecipient,
  type MessagingLimits,
} from '../../packages/database/src/index.ts';
import { withTenantGucTransaction } from '../../packages/database/src/signals.ts';
import { withQueueTransaction } from '../../packages/database/src/queue-delivery/transaction.ts';
import { composeHostMessaging } from '../../services/agentdb/src/configured-message-host.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * Drives the restored message host commands (migration 20261223001001) through the real
 * /v1/messages routes of the API, backed by the message host's createApiMessaging on the
 * queue API role, against a migrated PostgreSQL 17 database. Recipient grants come from
 * the admin capability-grant route; the recipient binding and spend budget come from their
 * own SQL commands, which no route serves.
 */
const LOCAL_ADMIN_PRINCIPAL_ID = '11111111-1111-4111-8111-111111111111';
const sha = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');
const limits = (retentionSeconds: number, maxTtlSeconds: number): MessagingLimits => ({
  maxConcurrentAdmissions: 4,
  admissionTimeoutMs: 10_000,
  maxPayloadBytes: 65_536,
  maxPendingPerCaller: 20,
  maxTtlSeconds,
  retentionSeconds,
  maxPageSize: 20,
});

let stack: QueryWaitStack;
let queuePool: pg.Pool;
let apiPool: pg.Pool;
let shortLived: ReturnType<typeof createApiMessaging>;
let external: ReturnType<typeof createExternalMessageBackend>;
const delivered: string[] = [];
let installationId = '';

beforeAll(async () => {
  const recipients = (): MessageRecipient[] => [
    {
      id: 'research',
      get installationId() {
        return installationId;
      },
      operations: ['inspect.v1'],
      async prepare(_identity, intent) {
        const text = JSON.stringify(intent.input);
        return {
          command: 'queries.accept',
          input: { installationId, input: { text, sha256: sha(text) } },
        };
      },
    },
  ];
  stack = await startQueryWaitStack({
    project: 'message-host-' + randomUUID().slice(0, 8),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
    messaging: (queue, transactional, readPool) => {
      queuePool = queue;
      apiPool = readPool;
      const host = queue;
      shortLived = createApiMessaging(host, transactional, recipients(), limits(4, 4), {
        readPool,
        retentionPurgeIntervalMs: 0,
      });
      // The message host's own composition (configured-message-host.ts): native recipients
      // on the queue API role, the outbox recipient on the shared outbox.
      const outbox: ExternalMessageRecipient = {
        id: 'outbox',
        destinationId: 'a'.repeat(64),
        operations: ['notify.v1'],
        validate: (input) => input,
        async acceptOrInspect(_identity, intent) {
          delivered.push(intent.messageId);
          return { state: 'completed', nativeWorkId: intent.messageId };
        },
      };
      const composed = composeHostMessaging(host, transactional, readPool, recipients(), [outbox], {
        native: limits(3600, 600),
        external: {
          maxConcurrentAdmissions: 4,
          admissionTimeoutMs: 10_000,
          retryLimit: 2,
          retryDelaySeconds: 1,
          timeoutMs: 5_000,
          maxTtlSeconds: 600,
          retentionSeconds: 3600,
          maxPayloadBytes: 65_536,
          maxPending: 20,
        },
      });
      external = composed.external;
      return composed.port;
    },
  });
  installationId = stack.ids['installationA']!;
}, 300_000);

afterAll(async () => {
  await stack?.stop();
});

const tenantIdentity = (principalId: string, tenantId = stack.ids['tenantA']!) => ({
  scope: 'tenant' as const,
  tenantId,
  principalId,
  requestId: randomUUID(),
  correlationId: randomUUID(),
});
const asPlatform = <T>(work: (client: pg.PoolClient) => Promise<T>) =>
  withTenantGucTransaction(
    apiPool,
    { scope: 'platform', principalId: LOCAL_ADMIN_PRINCIPAL_ID },
    work,
  );
const asTenantAdmin = <T>(work: (client: pg.PoolClient) => Promise<T>) =>
  withTenantGucTransaction(
    apiPool,
    {
      scope: 'tenant',
      tenantId: stack.ids['tenantA']!,
      principalId: stack.ids['a2-mailbox-admin']!,
    },
    work,
  );

const intent = (messageId: string, expiresInMs = 120_000) => ({
  recipientId: 'research',
  messageId,
  operation: 'inspect.v1',
  input: { question: messageId },
  expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
});
const send = (body: unknown, key = randomUUID()) =>
  stack.post('/v1/messages', body, stack.ada(key));
const grantRecipient = async (principalId: string) => {
  for (const capability of ['messages.send', 'messages.read', 'messages.cancel']) {
    const granted = await stack.post(
      `/v1/admin/tenants/${stack.ids['tenantA']!}/capability-grants`,
      { principalId, capability, scope: { recipientId: 'research' } },
      platformHeaders(`message-grant-${principalId}-${capability}`),
    );
    expect(granted.status).toBe(201);
  }
};
const putBudget = (principalId: string, period: string, spike: [string, number] | null = null) =>
  asTenantAdmin(
    async (c) =>
      (
        await c.query("SELECT core.put_message_spend_budget($1,$2,'USD','100',$3,$4) AS budget", [
          principalId,
          period,
          spike?.[0] ?? null,
          spike?.[1] ?? null,
        ])
      ).rows[0].budget,
  );

describe('message host on the timestamp baseline', () => {
  it('sends, lists, gets and cancels a message through the routes', async () => {
    const tenantA = stack.ids['tenantA']!;
    const ada = stack.ids['ada']!;
    const admitter = stack.ids['a2-mailbox-admin']!;

    // Without a recipient grant the route refuses before any native work exists.
    expect((await send(intent('m-denied'))).status).toBe(403);

    // Recipient authority comes from the admin capability-grant route.
    await grantRecipient(ada);
    // Still refused: the recipient has no admission binding yet.
    expect(await send(intent('m-unbound'))).toMatchObject({
      status: 403,
      body: { code: 'permission_denied' },
    });
    await asPlatform((c) =>
      c.query("SELECT core.register_message_recipient($1,'research',$2,$3,'queries.accept',true)", [
        tenantA,
        installationId,
        admitter,
      ]),
    );
    // A caller without a spend budget can spend nothing.
    expect(await send(intent('m-unbudgeted'))).toMatchObject({
      status: 429,
      body: { code: 'budget_exhausted' },
    });
    // Only a tenant administrator sets budgets.
    await expect(
      withTenantGucTransaction(
        apiPool,
        { scope: 'tenant', tenantId: tenantA, principalId: ada },
        (c) =>
          c.query("SELECT core.put_message_spend_budget($1,'month','USD','100',NULL,NULL)", [ada]),
      ),
    ).rejects.toMatchObject({ message: 'permission_denied' });
    const budget = await putBudget(ada, 'month');
    expect(budget).toMatchObject({ principalId: ada, period: 'month', revision: 1 });

    const first = intent('m-1');
    const accepted = await send(first, 'send-1');
    expect(accepted).toMatchObject({
      status: 202,
      body: { state: 'queued', version: 1, taskId: expect.any(String) },
    });
    const task = accepted.body as { taskId: string; contextId: string; nativeWorkId: string };
    expect(task.nativeWorkId).toBe(task.taskId);
    // Same message: replay of the bound task; changed content: idempotency conflict.
    const replay = await send(first, 'send-1b');
    expect(replay.status).toBe(202);
    expect(replay.body).toMatchObject({ taskId: task.taskId });
    expect((await send({ ...first, input: { question: 'other' } })).status).toBe(409);

    const listed = await stack.get('/v1/messages?recipientId=research&limit=10', stack.ada('l'));
    expect(listed).toMatchObject({
      status: 200,
      body: { totalSize: 1, tasks: [expect.objectContaining({ taskId: task.taskId })] },
    });
    const got = await stack.get(`/v1/messages/${task.taskId}?recipientId=research`, stack.ada('g'));
    expect(got).toMatchObject({ status: 200, body: { taskId: task.taskId, state: 'queued' } });
    // Another tenant cannot see the task, and an ungranted recipient is refused.
    expect(
      (await stack.get(`/v1/messages/${task.taskId}?recipientId=research`, stack.bev('g'))).status,
    ).toBe(403);
    expect(
      (await stack.get('/v1/messages?recipientId=other&limit=10', stack.ada('l2'))).status,
    ).toBe(403);

    // Another tenant cannot cancel it.
    expect(
      (
        await stack.post(
          `/v1/messages/${task.taskId}/cancel`,
          { recipientId: 'research', messageId: 'cancel-b' },
          stack.bev('cb'),
        )
      ).status,
    ).toBe(403);
    const cancelled = await stack.post(
      `/v1/messages/${task.taskId}/cancel`,
      { recipientId: 'research', messageId: 'cancel-1' },
      stack.ada('c'),
    );
    expect(cancelled).toMatchObject({
      status: 200,
      body: { taskId: task.taskId, state: 'cancelled' },
    });
    // A settled task answers its state without a second cancellation.
    expect(
      await stack.post(
        `/v1/messages/${task.taskId}/cancel`,
        { recipientId: 'research', messageId: 'cancel-2' },
        stack.ada('c2'),
      ),
    ).toMatchObject({ status: 200, body: { state: 'cancelled' } });

    const events = await stack.ownerQuery(
      `SELECT event_type,run_id,actor_principal_id,payload FROM core.events
        WHERE tenant_id=$1 AND event_type LIKE 'message.%' ORDER BY seq`,
      [tenantA],
    );
    expect(events.rows.map((r) => r.event_type)).toEqual([
      'message.budget_changed',
      'message.accepted',
      'message.cancel_requested',
    ]);
    expect(events.rows[1]).toMatchObject({
      run_id: task.nativeWorkId,
      actor_principal_id: ada,
      payload: { recipientId: 'research', messageId: 'm-1', admissionPrincipalId: admitter },
    });
    const reservation = await stack.ownerQuery(
      'SELECT principal_id,settled FROM core.message_spend_reservations WHERE tenant_id=$1 AND run_id=$2',
      [tenantA, task.nativeWorkId],
    );
    expect(reservation.rows).toEqual([{ principal_id: ada, settled: '0.000000000000' }]);
  });

  it('keeps message identities per sending principal', async () => {
    const tenantA = stack.ids['tenantA']!;
    const scanner = stack.ids['a2-scanner']!;
    await grantRecipient(scanner);
    await putBudget(scanner, 'month');
    // The same message id from another principal of the tenant is a separate message.
    const other = await stack.post(
      '/v1/messages',
      { ...intent('m-1'), input: { question: 'scanner' } },
      stack.scanner('s-1'),
    );
    expect(other).toMatchObject({ status: 202, body: { state: 'queued' } });
    const page = await stack.get('/v1/messages?recipientId=research&limit=10', stack.scanner('l'));
    expect(page.body).toMatchObject({ totalSize: 1, tasks: [{ taskId: other.body['taskId'] }] });
    const ada = await stack.get('/v1/messages?recipientId=research&limit=10', stack.ada('l'));
    expect(ada.body['totalSize']).toBe(1);
    expect(
      (
        await stack.get(
          `/v1/messages/${String(other.body['taskId'])}?recipientId=research`,
          stack.ada('g'),
        )
      ).status,
    ).toBe(404);
    // Pending native work counts against the sender's backlog only.
    const pending = await withQueueTransaction(
      queuePool,
      tenantIdentity(scanner),
      async ({ client }) =>
        (await client.query("SELECT core.message_pending_count('research')::int AS n")).rows[0].n,
    );
    expect(pending).toBe(1);
    await expect(
      withQueueTransaction(
        queuePool,
        tenantIdentity(scanner, stack.ids['tenantB']!),
        ({ client }) => client.query("SELECT core.message_pending_count('research')"),
      ),
    ).rejects.toThrow();
    expect(tenantA).toBeTruthy();
  });

  it('suspends a caller for a spend spike until a platform administrator lifts it', async () => {
    const tenantA = stack.ids['tenantA']!;
    const ada = stack.ids['ada']!;
    const spike = await putBudget(ada, 'day', ['5', 3600]);
    const suspension = await withQueueTransaction(
      queuePool,
      tenantIdentity(ada),
      async ({ client }) =>
        (
          await client.query('SELECT core.record_message_spend_suspension($1::uuid) AS s', [
            spike.budgetId,
          ])
        ).rows[0].s,
    );
    expect(suspension).toMatchObject({ suspended: true, suspensionId: expect.any(String) });
    expect(await send(intent('m-suspended'))).toMatchObject({
      status: 403,
      body: { code: 'caller_suspended' },
    });
    // Lifting needs a platform administrator.
    await expect(
      asTenantAdmin((c) =>
        c.query("SELECT core.lift_message_spend_suspension($1,$2,'reviewed')", [tenantA, ada]),
      ),
    ).rejects.toMatchObject({ message: 'permission_denied' });
    await asPlatform((c) =>
      c.query("SELECT core.lift_message_spend_suspension($1,$2,'reviewed')", [tenantA, ada]),
    );
    expect((await send(intent('m-after-lift'))).status).toBe(202);
    const events = await stack.ownerQuery(
      `SELECT event_type FROM core.events WHERE tenant_id=$1
        AND event_type IN ('message.caller_suspended','message.suspension_lifted') ORDER BY seq`,
      [tenantA],
    );
    expect(events.rows.map((r) => r.event_type)).toEqual([
      'message.caller_suspended',
      'message.suspension_lifted',
    ]);
  });

  it('purges expired identities of finished work after an admission', async () => {
    const tenantA = stack.ids['tenantA']!;
    const ada = stack.ids['ada']!;
    const identity = tenantIdentity(ada);
    const first = await shortLived.accept(identity, intent('m-short', 3_000));
    await shortLived.cancel(identity, 'research', first.taskId, 'cancel-short');
    const bound = () =>
      stack.ownerQuery(
        "SELECT count(*)::int AS n FROM core.message_bindings WHERE tenant_id=$1 AND message_id='m-short'",
        [tenantA],
      );
    expect((await bound()).rows[0].n).toBe(1);
    // Retained identities cannot be deleted before they expire, even by owner code.
    await expect(
      stack.ownerQuery(
        "DELETE FROM core.message_bindings WHERE tenant_id=$1 AND message_id='m-short'",
        [tenantA],
      ),
    ).rejects.toThrow('invalid_transition');
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    // The next committed admission runs the tenant-wide purge.
    await shortLived.accept(identity, intent('m-purge', 3_000));
    expect((await bound()).rows[0].n).toBe(0);
    const purged = await withQueueTransaction(
      queuePool,
      identity,
      async ({ client }) =>
        (await client.query('SELECT core.purge_tenant_message_retention(100) AS n')).rows[0].n,
    );
    expect(purged).toBe(0);
    await expect(
      withQueueTransaction(queuePool, identity, ({ client }) =>
        client.query('SELECT core.purge_tenant_message_retention(0)'),
      ),
    ).rejects.toThrow();
  }, 60_000);

  it('sends, lists, gets and cancels an outbox message through the host routes', async () => {
    const tenantA = stack.ids['tenantA']!;
    const ada = stack.ids['ada']!;
    const scanner = stack.ids['a2-scanner']!;
    const body = (messageId: string) => ({
      recipientId: 'outbox',
      messageId,
      operation: 'notify.v1',
      input: { text: messageId },
      expiresAt: new Date(Date.now() + 120_000).toISOString(),
    });
    // No recipient grant: the send is refused and nothing is written.
    expect(await stack.post('/v1/messages', body('o-denied'), stack.ada('o-d'))).toMatchObject({
      status: 403,
      body: { code: 'permission_denied' },
    });
    for (const capability of ['messages.send', 'messages.read', 'messages.cancel']) {
      const granted = await stack.post(
        `/v1/admin/tenants/${tenantA}/capability-grants`,
        { principalId: ada, capability, scope: { recipientId: 'outbox' } },
        platformHeaders(`outbox-grant-${capability}`),
      );
      expect(granted.status).toBe(201);
    }
    const first = body('o-1');
    const sent = await stack.post('/v1/messages', first, stack.ada('o-send'));
    expect(sent).toMatchObject({ status: 202, body: { state: 'queued', version: 1 } });
    const taskId = String(sent.body['taskId']);
    const replay = await stack.post('/v1/messages', first, stack.ada('o-send-2'));
    expect(replay).toMatchObject({ status: 202, body: { taskId } });
    expect(
      (await stack.post('/v1/messages', { ...first, input: { text: 'other' } }, stack.ada('o-x')))
        .status,
    ).toBe(409);
    expect(
      await stack.get('/v1/messages?recipientId=outbox&limit=10', stack.ada('o-l')),
    ).toMatchObject({ status: 200, body: { totalSize: 1, tasks: [{ taskId, state: 'queued' }] } });
    expect(
      await stack.get(`/v1/messages/${taskId}?recipientId=outbox`, stack.ada('o-g')),
    ).toMatchObject({ status: 200, body: { taskId, state: 'queued' } });
    // Another tenant and an ungranted member are refused; a granted member of the same
    // tenant still cannot read another sender's delivery.
    expect(
      (await stack.get(`/v1/messages/${taskId}?recipientId=outbox`, stack.bev('o-b'))).status,
    ).toBe(403);
    expect((await stack.post('/v1/messages', body('o-scanner'), stack.scanner('o-s'))).status).toBe(
      403,
    );
    const read = await stack.post(
      `/v1/admin/tenants/${tenantA}/capability-grants`,
      { principalId: scanner, capability: 'messages.read', scope: { recipientId: 'outbox' } },
      platformHeaders('outbox-grant-scanner-read'),
    );
    expect(read.status).toBe(201);
    expect(
      (await stack.get(`/v1/messages/${taskId}?recipientId=outbox`, stack.scanner('o-sg'))).status,
    ).toBe(404);
    expect(
      await stack.get('/v1/messages?recipientId=outbox&limit=10', stack.scanner('o-sl')),
    ).toMatchObject({ status: 200, body: { totalSize: 0, tasks: [] } });
    // A pending external delivery cannot be cancelled.
    expect(
      await stack.post(
        `/v1/messages/${taskId}/cancel`,
        { recipientId: 'outbox', messageId: 'o-cancel' },
        stack.ada('o-c'),
      ),
    ).toMatchObject({ status: 409, body: { code: 'invalid_transition' } });
    // The delivery host attempts it, then the task reads completed and cancel answers it.
    expect(await external.runOne(tenantIdentity(ada))).toBe(true);
    expect(delivered).toEqual(['o-1']);
    expect(
      await stack.get(`/v1/messages/${taskId}?recipientId=outbox`, stack.ada('o-g2')),
    ).toMatchObject({ status: 200, body: { taskId, state: 'completed', nativeWorkId: 'o-1' } });
    expect(
      await stack.post(
        `/v1/messages/${taskId}/cancel`,
        { recipientId: 'outbox', messageId: 'o-cancel-2' },
        stack.ada('o-c2'),
      ),
    ).toMatchObject({ status: 200, body: { taskId, state: 'completed' } });
  });

  it('keeps the message host role to the outbox commands', async () => {
    const tenantA = stack.ids['tenantA']!;
    const ada = stack.ids['ada']!;
    const scanner = stack.ids['a2-scanner']!;
    const refused = async (sql: string, values: unknown[] = []) => {
      const error = await queuePool.query(sql, values).then(
        () => undefined,
        (e: { code?: string }) => e,
      );
      return error?.code;
    };
    const statements: Array<[string, unknown[]]> = [
      [
        `INSERT INTO core.message_outbound(tenant_id,principal_id,recipient_id,message_id,intent,
          intent_sha256,expires_at,retain_until)
         VALUES($1,$2,'outbox','direct','{}',$3,now()+interval '1 minute',now()+interval '1 hour')`,
        [tenantA, ada, Buffer.alloc(32)],
      ],
      ["UPDATE core.message_outbound SET outcome='pending' WHERE tenant_id=$1", [tenantA]],
      ['DELETE FROM core.message_outbound WHERE tenant_id=$1', [tenantA]],
      ["INSERT INTO core.tenants(slug,display_name) VALUES('host-tenant','Host')", []],
      ["UPDATE core.tenants SET lifecycle='active' WHERE tenant_id=$1", [tenantA]],
      ['DELETE FROM core.tenants WHERE tenant_id=$1', [tenantA]],
      ["INSERT INTO core.principals(kind,display_name) VALUES('platform_admin','Host')", []],
      ["UPDATE core.principals SET status='active' WHERE principal_id=$1", [ada]],
      ['DELETE FROM core.principals WHERE principal_id=$1', [ada]],
      [
        `INSERT INTO core.principal_identities(identity_id,principal_id,issuer,subject,key_id,key_algorithm)
         VALUES(gen_random_uuid(),$1,'https://idp.example','host','host','ML-DSA-65')`,
        [ada],
      ],
      ['UPDATE core.principal_identities SET revoked_at=NULL WHERE principal_id=$1', [ada]],
      ['DELETE FROM core.principal_identities WHERE principal_id=$1', [ada]],
      [
        "INSERT INTO core.memberships(tenant_id,principal_id,role_name) VALUES($1,$2,'tenant_admin')",
        [tenantA, scanner],
      ],
      ["UPDATE core.memberships SET role_name='tenant_admin' WHERE principal_id=$1", [scanner]],
      ['DELETE FROM core.memberships WHERE principal_id=$1', [scanner]],
      [
        `INSERT INTO core.capability_grants(tenant_id,principal_id,capability,scope)
         VALUES($1,$2,'messages.send','{"recipientId":"outbox"}')`,
        [tenantA, scanner],
      ],
      ['UPDATE core.capability_grants SET revoked_at=NULL WHERE principal_id=$1', [scanner]],
      ['DELETE FROM core.capability_grants WHERE principal_id=$1', [scanner]],
    ];
    for (const [sql, values] of statements) expect(await refused(sql, values)).toBe('42501');
    // The admission command itself refuses a sender without the recipient grants.
    const admit = (principalId: string) =>
      withQueueTransaction(queuePool, tenantIdentity(principalId), ({ client }) =>
        client.query(
          `SELECT * FROM core.outbox_admit_pending(ARRAY[$1]::uuid[],ARRAY[$2]::uuid[],
             ARRAY['outbox'],ARRAY[$3],ARRAY[$4],ARRAY['{}'::jsonb],ARRAY[$5::bytea],
             ARRAY[NULL::text],ARRAY[now()+interval '1 minute'],ARRAY[now()+interval '1 hour'])`,
          [
            tenantA,
            principalId,
            'cmd-' + principalId.slice(0, 8),
            'a'.repeat(64),
            Buffer.alloc(32),
          ],
        ),
      );
    await expect(admit(scanner)).rejects.toMatchObject({ message: 'permission_denied' });
    // Another tenant's request cannot admit for tenant A.
    await expect(
      withQueueTransaction(queuePool, tenantIdentity(ada, stack.ids['tenantB']!), ({ client }) =>
        client.query(
          'SELECT core.outbox_require_senders(ARRAY[$1]::uuid[],ARRAY[$2]::uuid[],ARRAY[$3])',
          [tenantA, ada, 'outbox'],
        ),
      ),
    ).rejects.toThrow();
    // The granted sender's admission goes through on the same role.
    const row = await admit(ada);
    expect(row.rows).toEqual([
      expect.objectContaining({ recipient_id: 'outbox', outcome: 'pending' }),
    ]);
  });
});
