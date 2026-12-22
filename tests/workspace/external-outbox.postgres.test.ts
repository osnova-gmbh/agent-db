import { randomUUID } from 'node:crypto';
import pg from 'pg';

const { Pool: pgPool } = pg;
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createExternalMessageBackend,
  type ExternalMessageRecipient,
} from '../../packages/database/src/index.ts';
import { platformHeaders } from './publication-stack.helpers.ts';
import { startQueryWaitStack, type QueryWaitStack } from './query-wait-stack.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

/**
 * Drives the external shared outbox the way the message host builds it: on the core API
 * pool (role agentdb_api), behind the real /v1/messages routes, against a migrated
 * PostgreSQL 17 database. Grants and revocations go through the admin capability-grant
 * routes. The read path lists from core.message_outbound, returns the caller's own
 * messages only and checks the recipient grant on every read, so a missing or revoked
 * messages.read grant is refused.
 */
const RECIPIENT = 'external-echo';
let stack: QueryWaitStack;
let queuePool: pg.Pool;
let corePool: pg.Pool;

const recipient: ExternalMessageRecipient = {
  id: RECIPIENT,
  destinationId: 'd'.repeat(64),
  operations: ['echo.v1'],
  validate: (input) => input,
  async acceptOrInspect(_identity, intent) {
    return { state: 'completed', nativeWorkId: 'echo-' + intent.messageId, version: 1 };
  },
};

beforeAll(async () => {
  stack = await startQueryWaitStack({
    project: 'external-outbox-' + randomUUID().slice(0, 8),
    port: await freeResourcePort(),
    adminPort: await freeResourcePort(),
    queueBacked: true,
    // As configured-message-host.ts wires it: the outbox on the core API pool.
    messaging: (queue, transactional, readPool) => {
      queuePool = queue;
      // Runtime pools bound their connection wait (platform-runtime pools.ts); the fixture's
      // API pool does not, so the outbox gets its own bounded agentdb_api pool.
      corePool = new pgPool({
        ...readPool.options,
        // The fixture's password is only exposed on the started stack.
        password: async () => String(stack.apiConnection.password),
        max: 4,
        connectionTimeoutMillis: 10_000,
      });
      corePool.on('error', () => undefined);
      return createExternalMessageBackend(corePool, transactional, [recipient], {
        maxConcurrentAdmissions: 4,
        admissionTimeoutMs: 10_000,
        retryLimit: 1,
        retryDelaySeconds: 1,
        timeoutMs: 5_000,
        maxTtlSeconds: 300,
        retentionSeconds: 3_600,
        maxPayloadBytes: 16_384,
        maxPending: 20,
      });
    },
  });
}, 300_000);

afterAll(async () => {
  await corePool?.end();
  await stack?.stop();
});

const intent = (messageId: string, text: string) => ({
  recipientId: RECIPIENT,
  messageId,
  operation: 'echo.v1',
  input: { text },
  expiresAt: new Date(Date.now() + 120_000).toISOString(),
});
const grant = async (principalId: string, capability: string) => {
  const created = await stack.post(
    `/v1/admin/tenants/${stack.ids['tenantA']!}/capability-grants`,
    { principalId, capability, scope: { recipientId: RECIPIENT } },
    platformHeaders(`external-grant-${principalId}-${capability}-${randomUUID()}`),
  );
  expect(created.status).toBe(201);
  return created.body as { grantId: string; version: number };
};
const list = (headers: Record<string, string>) =>
  stack.get(`/v1/messages?recipientId=${RECIPIENT}&limit=10`, headers);

describe('external shared outbox on the queue API role', () => {
  it('admits, lists and reads only with an unrevoked recipient grant', async () => {
    const ada = stack.ids['ada']!;
    const scanner = stack.ids['a2-scanner']!;
    // The queue API role stays read-only on core; the core API role writes the outbox.
    const privileges = async (pool: pg.Pool) =>
      (
        await pool.query<{ insert: boolean; update: boolean }>(
          `SELECT has_table_privilege('core.message_outbound','INSERT') AS insert,
                  has_table_privilege('core.message_outbound','UPDATE') AS update`,
        )
      ).rows[0];
    expect(await privileges(queuePool)).toEqual({ insert: false, update: false });
    expect(await privileges(corePool)).toEqual({ insert: true, update: true });

    // No grant: the read path refuses even an empty page.
    expect((await list(stack.ada(randomUUID()))).status).toBe(403);

    await grant(ada, 'messages.send');
    const read = await grant(ada, 'messages.read');
    const text = 'external-' + randomUUID();
    const sent = await stack.post(
      '/v1/messages',
      intent('m-' + randomUUID(), text),
      stack.ada(randomUUID()),
    );
    expect(sent.status).toBeGreaterThanOrEqual(200);
    expect(sent.status).toBeLessThan(300);
    const taskId = String(sent.body['taskId']);

    const page = await list(stack.ada(randomUUID()));
    expect(page.status).toBe(200);
    expect(page.body['totalSize']).toBe(1);
    expect((page.body['tasks'] as { taskId: string }[]).map((t) => t.taskId)).toEqual([taskId]);
    const one = await stack.get(
      `/v1/messages/${taskId}?recipientId=${RECIPIENT}`,
      stack.ada(randomUUID()),
    );
    expect(one.status).toBe(200);
    expect(one.body['taskId']).toBe(taskId);
    const stored = await stack.ownerQuery(
      'SELECT principal_id, intent FROM core.message_outbound WHERE delivery_id=$1',
      [taskId],
    );
    expect(stored.rows[0]).toMatchObject({ principal_id: ada, intent: { input: { text } } });

    // Another member without a grant is refused; with a grant it sees only its own messages.
    expect((await list(stack.scanner(randomUUID()))).status).toBe(403);
    await grant(scanner, 'messages.read');
    const other = await list(stack.scanner(randomUUID()));
    expect(other.status).toBe(200);
    expect(other.body).toMatchObject({ totalSize: 0, tasks: [] });
    expect(
      (
        await stack.get(
          `/v1/messages/${taskId}?recipientId=${RECIPIENT}`,
          stack.scanner(randomUUID()),
        )
      ).status,
    ).toBe(404);

    // Revoking the grant through the admin route refuses the same identity at once.
    const revoked = await stack.post(
      `/v1/admin/tenants/${stack.ids['tenantA']!}/capability-grants/${read.grantId}/revoke`,
      { expectedVersion: read.version },
      platformHeaders(`external-revoke-${randomUUID()}`),
    );
    expect(revoked.status).toBe(200);
    expect(revoked.body['revokedAt']).toBeTruthy();
    expect((await list(stack.ada(randomUUID()))).status).toBe(403);
    expect(
      (await stack.get(`/v1/messages/${taskId}?recipientId=${RECIPIENT}`, stack.ada(randomUUID())))
        .status,
    ).toBe(403);
  }, 120_000);
});
