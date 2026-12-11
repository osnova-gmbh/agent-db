import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { rfc8785 } from '../../packages/application/src/index.ts';
import { createPgBossAdapters } from '../../packages/queue-pgboss/src/index.ts';
import { createMessageOutbox } from '../../packages/database/src/messaging/outbound.ts';
import {
  createExternalMessageBackend,
  type ExternalMessageRecipient,
} from '../../packages/database/src/messaging/external.ts';
import {
  createReceiptSignerPool,
  verifyReceipt,
} from '../../packages/database/src/messaging/receipts.ts';
import { startBatchedMessageDeliveryHost } from '../../services/coordinator/src/message-delivery-host.ts';
import type { DeliveryAttempt } from '../../packages/database/src/messaging/delivery-observer.ts';
import { beginRequest } from '../../packages/database/src/commands/begin-request.ts';
import {
  withQueueTransaction,
  type QueueTransaction,
} from '../../packages/database/src/queue-delivery/transaction.ts';
import type { RequestIdentity } from '../../packages/contracts/src/index.ts';
import {
  startGovernanceStack,
  migrateGovernanceFixture,
  type GovernanceStack,
} from './governance-postgres.helpers.ts';
import { installInvoicePackage } from './invoice-package-install.helpers.ts';
import { freeResourcePort } from './resource-abi-fixture.helpers.ts';

type Admission = {
  ord: number;
  status: string;
  reason: string | null;
  delivery_id: string | null;
  job_id: string | null;
  task_id: string | null;
  context_id: string | null;
  outcome: string | null;
  receipt: Record<string, unknown> | null;
  traceparent: string | null;
};
type Claim = {
  job_id: string;
  status: string;
  delivery_id: string | null;
  recipient_id: string | null;
  intent: Record<string, unknown> | null;
  prior_attempt: boolean | null;
};
type Message = {
  recipientId: string;
  messageId: string;
  intent: Record<string, unknown>;
  sha256: string;
  expiresAt: string;
  destinationId: string;
  traceparent?: string;
  contextId?: string;
};

const DESTINATION = 'a'.repeat(64);
const MAX_TTL = 3600;

// Migration 260: batched admission, claim and settlement, and the per-caller backlog counter.
describe('batched external message commands', () => {
  let stack: GovernanceStack;
  let pool: pg.Pool;
  let adapters: ReturnType<typeof createPgBossAdapters>;
  let ada: RequestIdentity;
  let cam: RequestIdentity;

  const queueName = (identity: RequestIdentity) =>
    'agentdb.message.outbound.' +
    createHash('sha256')
      .update(rfc8785([identity.tenantId, identity.principalId]))
      .digest('hex');
  const queue = () => adapters.createTransactionalApiQueue();
  const tx = <T>(identity: RequestIdentity, work: (tx: QueueTransaction) => Promise<T>) =>
    withQueueTransaction(pool, { ...identity, requestId: randomUUID() }, work, {
      timeoutMs: 20000,
    });

  async function databaseNow(offsetMs: number): Promise<string> {
    const row = await pool.query<{ at: Date }>(
      "SELECT clock_timestamp()+$1::integer*interval '1 millisecond' AS at",
      [offsetMs],
    );
    return row.rows[0]!.at.toISOString();
  }
  async function message(
    recipientId: string,
    overrides: Partial<Message> & { question?: string; ttlMs?: number } = {},
  ): Promise<Message> {
    const expiresAt = overrides.expiresAt ?? (await databaseNow(overrides.ttlMs ?? 300000));
    const messageId = overrides.messageId ?? randomUUID();
    const intent = {
      recipientId,
      messageId,
      operation: 'inspect.v1',
      input: { question: overrides.question ?? 'count' },
      expiresAt,
    };
    return {
      recipientId,
      messageId,
      intent,
      sha256: createHash('sha256').update(rfc8785(intent)).digest('hex'),
      expiresAt,
      destinationId: overrides.destinationId ?? DESTINATION,
      ...(overrides.traceparent ? { traceparent: overrides.traceparent } : {}),
      ...(overrides.contextId ? { contextId: overrides.contextId } : {}),
    };
  }
  async function admitIn(
    t: QueueTransaction,
    identity: RequestIdentity,
    messages: readonly unknown[],
    maxPending = 1000,
  ): Promise<Admission[]> {
    const rows = await t.client.query<Admission>(
      'SELECT * FROM core.admit_message_batch($1::jsonb,$2,$3)',
      [JSON.stringify({ retentionSeconds: 7200, messages }), maxPending, MAX_TTL],
    );
    const accepted = rows.rows.filter((row) => row.status === 'accepted');
    if (accepted.length) {
      const port = queue();
      await port.ensureQueue(queueName(identity));
      await port.sendMany(
        queueName(identity),
        accepted.map((row) => ({ id: row.job_id!, data: { deliveryId: row.delivery_id } })),
        { retryLimit: 2, retryDelay: 1 },
        t.db,
      );
    }
    return rows.rows;
  }
  const admit = (identity: RequestIdentity, messages: readonly unknown[], maxPending = 1000) =>
    tx(identity, (t) => admitIn(t, identity, messages, maxPending));
  async function claim(
    identity: RequestIdentity,
    limit = 100,
    jobs?: (fetched: { id: string; retryCount: number }[]) => { id: string; retryCount: number }[],
  ) {
    return tx(identity, async (t) => {
      const fetched = await queue().fetchMany(queueName(identity), limit, t.db);
      if (!fetched.length) return [];
      const selected = jobs ? jobs(fetched) : fetched;
      const rows = await t.client.query<Claim>(
        'SELECT * FROM core.claim_message_batch($1::jsonb)',
        [
          JSON.stringify({
            jobs: selected.map((job) => ({ id: job.id, retryCount: job.retryCount })),
            destinations: {
              'batch-a': DESTINATION,
              'batch-b': DESTINATION,
              'batch-r': DESTINATION,
            },
          }),
        ],
      );
      return rows.rows.map((row) => ({
        ...row,
        retryCount: fetched.find((job) => job.id === row.job_id)!.retryCount,
      }));
    });
  }
  async function backlog(identity: RequestIdentity) {
    return tx(identity, async (t) => {
      // The counters are readable only by the owner; read them under the caller's context.
      // Pending is what the caller admitted minus what it released (migration 280).
      const owner = await asOwner(identity, (client) =>
        client.query<{ pending: number }>(
          `SELECT ((SELECT coalesce(sum(pending),0) FROM core.message_caller_backlog)
             -(SELECT coalesce(sum(released),0) FROM core.message_caller_released))::int AS pending`,
        ),
      );
      const counted = await t.client.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM core.message_outbound WHERE outcome='pending'",
      );
      return { counter: owner.rows[0]?.pending ?? 0, rows: counted.rows[0]!.n };
    });
  }
  async function asOwner<T>(
    identity: RequestIdentity,
    work: (client: pg.Client) => Promise<T>,
  ): Promise<T> {
    const client = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
    await client.connect();
    try {
      await client.query('SET ROLE agentdb_owner');
      await client.query('BEGIN');
      await beginRequest(client, { ...identity, requestId: randomUUID() });
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      await client.end();
    }
  }
  async function grant(identity: RequestIdentity, recipient: string) {
    for (const capability of ['messages.send', 'messages.read'])
      await stack.ownerQuery(
        "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1::uuid,gen_random_uuid(),$2::uuid,$3,jsonb_build_object('recipientId',$4::text))",
        [identity.tenantId, identity.principalId, capability, recipient],
      );
  }

  beforeAll(async () => {
    stack = await startGovernanceStack('msg_batch', 18897, 199, {
      project: 'invoice-governance-owned-' + randomUUID().replaceAll('-', ''),
      port: await freeResourcePort(),
    });
    await installInvoicePackage(stack);
    await migrateGovernanceFixture(stack);
    ada = {
      scope: 'tenant',
      tenantId: stack.ids.tenantA!,
      principalId: stack.ids.ada!,
      requestId: randomUUID(),
      correlationId: randomUUID(),
    };
    cam = { ...ada, principalId: stack.ids.cam! };
    pool = new pg.Pool({
      ...stack.apiConnection,
      user: 'agentdb_queue_api',
      connectionTimeoutMillis: 10000,
      max: 16,
    });
    adapters = createPgBossAdapters({
      ...stack.apiConnection,
      user: 'agentdb_queue_api',
    } as Parameters<typeof createPgBossAdapters>[0]);
    for (const identity of [ada, cam])
      for (const recipient of ['batch-a', 'batch-b', 'batch-r']) await grant(identity, recipient);
  }, 240000);
  afterAll(async () => {
    await adapters?.stop();
    await pool?.end();
    await stack?.stop();
  }, 120000);

  it('inserts, fetches and completes pg-boss jobs in batches with explicit ids and queue defaults', async () => {
    const name = queueName(ada);
    const port = queue();
    await port.ensureQueue(name);
    await port.ensureQueue(name);
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const marker = randomUUID();
    await tx(ada, (t) =>
      port.sendMany(
        name,
        ids.map((id) => ({ id, data: { marker } })),
        { retryLimit: 2, retryDelay: 1 },
        t.db,
      ),
    );
    const stored = await stack.ownerQuery(
      "SELECT id::text,expire_seconds,heartbeat_seconds,retry_limit FROM pgboss.job WHERE name=$1 AND data->>'marker'=$2 ORDER BY id",
      [name, marker],
    );
    expect(stored.rows.map((row) => row.id)).toEqual([...ids].sort());
    for (const row of stored.rows)
      expect(row).toMatchObject({ expire_seconds: 900, heartbeat_seconds: 60, retry_limit: 2 });
    // A repeated id inserts nothing, and the whole batch fails.
    await expect(
      tx(ada, (t) =>
        port.sendMany(
          name,
          [
            { id: randomUUID(), data: { marker } },
            { id: ids[0]!, data: { marker } },
          ],
          { retryLimit: 2, retryDelay: 1 },
          t.db,
        ),
      ),
    ).rejects.toThrow(/every job/);
    const fetched = await tx(ada, async (t) => {
      const jobs = await port.fetchMany(name, 10, t.db);
      const ours = jobs.filter((job) => job.data['marker'] === marker);
      expect(ours.map((job) => job.retryCount)).toEqual([0, 0, 0]);
      expect(
        await port.completeMany(name, [...ours.map((job) => job.id), randomUUID()], t.db),
      ).toBe(3);
      // Others fetched here (none expected) are left for their own owners.
      await port.completeMany(
        name,
        jobs.filter((job) => job.data['marker'] !== marker).map((job) => job.id),
        t.db,
      );
      return ours;
    });
    expect(fetched).toHaveLength(3);
    const states = await stack.ownerQuery(
      "SELECT DISTINCT state::text FROM pgboss.job WHERE name=$1 AND data->>'marker'=$2",
      [name, marker],
    );
    expect(states.rows).toEqual([{ state: 'completed' }]);
    await expect(tx(ada, (t) => port.fetchMany(name, 0, t.db))).rejects.toThrow(/batch size/);
  });

  it('admits in input order with replay, conflict, invalid entries and in-batch duplicates', async () => {
    const first = await message('batch-a', {
      traceparent: '00-' + 'a'.repeat(32) + '-' + 'b'.repeat(16) + '-01',
    });
    const changed = {
      ...(await message('batch-a', { messageId: first.messageId, question: 'x' })),
    };
    const expired = await message('batch-a', { ttlMs: -1000 });
    const tooLong = await message('batch-a', { ttlMs: (MAX_TTL + 60) * 1000 });
    const second = await message('batch-b', { contextId: 'ctx-1' });
    const rows = await admit(ada, [
      first,
      second,
      first,
      changed,
      expired,
      tooLong,
      { ...second, messageId: '' },
      { ...second, messageId: randomUUID(), sha256: 'zz' },
      'not an object',
    ]);
    expect(rows.map((row) => [row.ord, row.status, row.reason])).toEqual([
      [1, 'accepted', null],
      [2, 'accepted', null],
      [3, 'replay', null],
      [4, 'conflict', 'outbound message changed'],
      [5, 'invalid', 'outbound expiry'],
      [6, 'invalid', 'outbound expiry'],
      [7, 'invalid', 'messageId'],
      [8, 'invalid', 'sha256'],
      [9, 'invalid', 'message batch entry'],
    ]);
    expect(rows[0]).toMatchObject({ outcome: 'pending', traceparent: first.traceparent });
    expect(rows[2]!.delivery_id).toBe(rows[0]!.delivery_id);
    expect(rows[2]!.task_id).toBe(rows[0]!.task_id);
    expect(rows[1]!.context_id).toBe('ctx-1');
    // A later batch replays the stored row and refuses changed content or destination.
    const again = await admit(ada, [first, changed, { ...first, destinationId: 'c'.repeat(64) }]);
    expect(again.map((row) => [row.status, row.reason])).toEqual([
      ['replay', null],
      ['conflict', 'outbound message changed'],
      ['conflict', 'outbound destination changed'],
    ]);
    expect(again[0]).toMatchObject({
      delivery_id: rows[0]!.delivery_id,
      task_id: rows[0]!.task_id,
      context_id: rows[0]!.context_id,
      outcome: 'pending',
      traceparent: first.traceparent,
    });
    // An expired replay is still a replay: expiry is checked for new messages only.
    const binding = await tx(ada, (t) =>
      t.client.query(
        'SELECT count(*)::int AS n FROM core.external_message_bindings WHERE message_id=$1',
        [first.messageId],
      ),
    );
    expect(binding.rows[0]!.n).toBe(1);
    await expect(
      tx(ada, (t) =>
        t.client.query('SELECT * FROM core.admit_message_batch($1::jsonb,10,3600)', [
          JSON.stringify({ retentionSeconds: 60, messages: [first] }),
        ]),
      ),
    ).rejects.toMatchObject({ code: 'P0001', message: 'validation_failed' });
  });

  it('keeps callers apart under row-level security', async () => {
    const shared = await message('batch-a');
    const [mine] = await admit(ada, [shared]);
    const [theirs] = await admit(cam, [shared]);
    expect(mine!.status).toBe('accepted');
    expect(theirs!.status).toBe('accepted');
    expect(theirs!.delivery_id).not.toBe(mine!.delivery_id);
    const visible = await tx(cam, (t) =>
      t.client.query<{ delivery_id: string }>(
        'SELECT delivery_id FROM core.message_outbound WHERE message_id=$1',
        [shared.messageId],
      ),
    );
    expect(visible.rows.map((row) => row.delivery_id)).toEqual([theirs!.delivery_id]);
    // The runtime role cannot read the counters at all; the owner sees one caller's row.
    for (const table of ['core.message_caller_backlog', 'core.message_caller_released']) {
      await expect(tx(ada, (t) => t.client.query(`SELECT * FROM ${table}`))).rejects.toMatchObject({
        code: '42501',
      });
      const rows = await asOwner(cam, (client) =>
        client.query<{ principal_id: string }>(`SELECT principal_id FROM ${table}`),
      );
      // cam may not have released anything yet; it never sees ada's row.
      expect(rows.rows.every((row) => row.principal_id === cam.principalId)).toBe(true);
      if (table === 'core.message_caller_backlog')
        expect(rows.rows).toEqual([{ principal_id: cam.principalId }]);
    }
    // A caller cannot claim or settle another caller's job: it is outside their queue.
    const stolen = await tx(cam, (t) =>
      t.client.query<{ status: string }>(
        'SELECT status FROM core.settle_message_batch($1::jsonb)',
        [
          JSON.stringify({
            settlements: [
              {
                deliveryId: mine!.delivery_id,
                jobId: mine!.job_id,
                retryCount: 0,
                outcome: 'accepted',
              },
            ],
          }),
        ],
      ),
    );
    expect(stolen.rows).toEqual([{ status: 'stale' }]);
  });

  it('bounds the backlog exactly under concurrent batches', async () => {
    const before = await backlog(ada);
    expect(before.counter).toBe(before.rows);
    const room = 7;
    const batches = await Promise.all(
      Array.from({ length: 4 }, async () => {
        const messages = [];
        for (let i = 0; i < 5; i++) messages.push(await message('batch-a'));
        return admit(ada, messages, before.rows + room);
      }),
    );
    const statuses = batches.flat().map((row) => row.status);
    expect(statuses.filter((s) => s === 'accepted')).toHaveLength(room);
    expect(statuses.filter((s) => s === 'overloaded')).toHaveLength(20 - room);
    // Within one batch, admission follows input order.
    for (const batch of batches) {
      const firstRefused = batch.findIndex((row) => row.status === 'overloaded');
      if (firstRefused >= 0)
        expect(batch.slice(firstRefused).every((row) => row.status === 'overloaded')).toBe(true);
    }
    const after = await backlog(ada);
    expect(after).toEqual({ counter: before.rows + room, rows: before.rows + room });
    // A full backlog still replays known messages.
    const known = batches.flat().find((row) => row.status === 'accepted')!;
    const stored = await tx(ada, (t) =>
      t.client.query<{ message_id: string; intent: Record<string, unknown> }>(
        'SELECT message_id,intent FROM core.message_outbound WHERE delivery_id=$1::uuid',
        [known.delivery_id],
      ),
    );
    const intent = stored.rows[0]!.intent;
    const [replayed] = await admit(
      ada,
      [
        {
          recipientId: 'batch-a',
          messageId: stored.rows[0]!.message_id,
          intent,
          sha256: createHash('sha256').update(rfc8785(intent)).digest('hex'),
          expiresAt: intent['expiresAt'],
          destinationId: DESTINATION,
        },
      ],
      1,
    );
    expect(replayed).toMatchObject({ status: 'replay', delivery_id: known.delivery_id });
  });

  it('settles while an admission of the same caller holds the backlog row', async () => {
    await queue().ensureQueue(queueName(ada));
    await drain(ada);
    const first = await admit(ada, [await message('batch-a'), await message('batch-a')]);
    expect(first.map((row) => row.status)).toEqual(['accepted', 'accepted']);
    const claimed = (await claim(ada)).filter((row) => row.status === 'claimed');
    expect(claimed).toHaveLength(2);
    const settleOne = (row: Claim, hold?: Promise<unknown>) =>
      tx(ada, async (t) => {
        // Migration 260 made this wait for the open admission; it must not wait at all.
        await t.client.query("SET LOCAL lock_timeout='2s'");
        const settled = await t.client.query<{ status: string }>(
          'SELECT status FROM core.settle_message_batch($1::jsonb)',
          [
            JSON.stringify({
              settlements: [
                {
                  deliveryId: row.delivery_id,
                  jobId: row.job_id,
                  retryCount: 0,
                  outcome: 'accepted',
                },
              ],
            }),
          ],
        );
        await queue().completeMany(queueName(ada), [row.job_id], t.db);
        await hold;
        return settled.rows.map((r) => r.status);
      });
    // An admission holds the caller's backlog row while a settlement commits beside it.
    const during = await tx(ada, async (t) => {
      const admitted = await admitIn(t, ada, [await message('batch-a')]);
      expect(await settleOne(claimed[0]!)).toEqual(['accepted']);
      return admitted;
    });
    expect(during.map((row) => row.status)).toEqual(['accepted']);
    // A settlement that has not committed yet frees no room: admission stays within the bound.
    const full = await backlog(ada);
    expect(full.counter).toBe(full.rows);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    const settling = settleOne(claimed[1]!, held);
    await new Promise((resolve) => setTimeout(resolve, 300));
    const refused = await admit(ada, [await message('batch-a')], full.rows);
    expect(refused.map((row) => row.status)).toEqual(['overloaded']);
    release();
    expect(await settling).toEqual(['accepted']);
    // Once committed, the released obligation makes room again.
    const allowed = await admit(ada, [await message('batch-a')], full.rows);
    expect(allowed.map((row) => row.status)).toEqual(['accepted']);
    const after = await backlog(ada);
    expect(after.counter).toBe(after.rows);
    expect(after.rows).toBe(full.rows);
  });

  it('claims and settles only live jobs at the fetched retry count', async () => {
    await drain(ada);
    const messages = [];
    for (let i = 0; i < 4; i++) messages.push(await message('batch-b'));
    const admitted = await admit(ada, messages);
    const claimed = await claim(ada, 10);
    expect(claimed.map((row) => row.status)).toEqual(['claimed', 'claimed', 'claimed', 'claimed']);
    expect(claimed.every((row) => row.prior_attempt === false)).toBe(true);
    expect(claimed[0]!.intent).toMatchObject({ recipientId: 'batch-b' });
    const byDelivery = new Map(claimed.map((row) => [row.delivery_id!, row]));
    const settle = (rows: object[]) =>
      tx(ada, (t) =>
        t.client.query<{ delivery_id: string; status: string }>(
          'SELECT * FROM core.settle_message_batch($1::jsonb)',
          [JSON.stringify({ settlements: rows })],
        ),
      );
    const [a, b, c, d] = admitted.map((row) => byDelivery.get(row.delivery_id!)!);
    // A wrong retry count and a crossed deadline are stale; nothing changes.
    await stack.ownerQuery(
      "UPDATE pgboss.job SET started_on=clock_timestamp()-interval '2000 seconds' WHERE id=$1::uuid",
      [d!.job_id],
    );
    const settled = await settle([
      {
        deliveryId: a!.delivery_id,
        jobId: a!.job_id,
        retryCount: 0,
        outcome: 'accepted',
        receipt: { state: 'completed' },
      },
      { deliveryId: b!.delivery_id, jobId: b!.job_id, retryCount: 1, outcome: 'accepted' },
      { deliveryId: c!.delivery_id, jobId: c!.job_id, retryCount: 0, outcome: 'retry' },
      { deliveryId: d!.delivery_id, jobId: d!.job_id, retryCount: 0, outcome: 'rejected' },
    ]);
    expect(settled.rows.map((row) => row.status)).toEqual(['accepted', 'stale', 'retry', 'stale']);
    const outcomes = await tx(ada, (t) =>
      t.client.query<{
        delivery_id: string;
        outcome: string;
        attempted: boolean;
        receipt: unknown;
      }>(
        'SELECT delivery_id,outcome,attempted,receipt FROM core.message_outbound WHERE delivery_id=ANY($1::uuid[])',
        [[a!.delivery_id, b!.delivery_id, c!.delivery_id, d!.delivery_id]],
      ),
    );
    const outcome = new Map(outcomes.rows.map((row) => [row.delivery_id, row]));
    expect(outcome.get(a!.delivery_id!)).toMatchObject({
      outcome: 'accepted',
      attempted: true,
      receipt: { state: 'completed' },
    });
    for (const row of [b, c, d]) expect(outcome.get(row!.delivery_id!)!.outcome).toBe('pending');
    // Settling the same attempt again is stale: the row is no longer pending.
    const twice = await settle([
      { deliveryId: a!.delivery_id, jobId: a!.job_id, retryCount: 0, outcome: 'rejected' },
    ]);
    expect(twice.rows[0]!.status).toBe('stale');
    // A claim at a wrong retry count changes nothing.
    await tx(ada, (t) => queue().fail(queueName(ada), c!.job_id, t.db));
    await stack.ownerQuery(
      "UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second' WHERE id=$1::uuid",
      [c!.job_id],
    );
    const wrong = await claim(ada, 10, (jobs) =>
      jobs.map((job) => ({ id: job.id, retryCount: job.retryCount + 1 })),
    );
    expect(wrong.filter((row) => row.job_id === c!.job_id).map((row) => row.status)).toEqual([
      'stale',
    ]);
    const counts = await backlog(ada);
    expect(counts.counter).toBe(counts.rows);
  });

  it('marks attempts before I/O and settles a passed deadline after an attempt as uncertain', async () => {
    await drain(ada);
    const tried = await message('batch-a', { ttlMs: 1500 });
    const [row] = await admit(ada, [tried]);
    const [attempt] = await claim(ada, 10);
    expect(attempt).toMatchObject({ status: 'claimed', delivery_id: row!.delivery_id });
    const marked = await tx(ada, (t) =>
      t.client.query('SELECT attempted FROM core.message_outbound WHERE delivery_id=$1::uuid', [
        row!.delivery_id,
      ]),
    );
    expect(marked.rows[0]).toEqual({ attempted: true });
    await tx(ada, async (t) => {
      const result = await t.client.query<{ status: string }>(
        'SELECT status FROM core.settle_message_batch($1::jsonb)',
        [
          JSON.stringify({
            settlements: [
              {
                deliveryId: attempt!.delivery_id,
                jobId: attempt!.job_id,
                retryCount: 0,
                outcome: 'retry',
              },
            ],
          }),
        ],
      );
      expect(result.rows.map((r) => r.status)).toEqual(['retry']);
      expect(await queue().fail(queueName(ada), attempt!.job_id, t.db)).toBe(1);
    });
    await waitForDatabase(tried.expiresAt);
    await stack.ownerQuery(
      "UPDATE pgboss.job SET start_after=clock_timestamp()-interval '1 second' WHERE id=$1::uuid",
      [attempt!.job_id],
    );
    const late = await claim(ada, 10);
    expect(late.find((r) => r.delivery_id === row!.delivery_id)).toMatchObject({
      status: 'uncertain',
      prior_attempt: true,
      intent: null,
    });
    const stored = await tx(ada, (t) =>
      t.client.query('SELECT outcome FROM core.message_outbound WHERE delivery_id=$1::uuid', [
        row!.delivery_id,
      ]),
    );
    expect(stored.rows[0]).toEqual({ outcome: 'uncertain' });
    const counts = await backlog(ada);
    expect(counts.counter).toBe(counts.rows);
  });

  it('expires a never-attempted message by the database clock without an attempt', async () => {
    await drain(ada);
    const short = await message('batch-a', { ttlMs: 1200 });
    const [row] = await admit(ada, [short]);
    await waitForDatabase(short.expiresAt);
    const claimed = await claim(ada, 10);
    expect(claimed.find((r) => r.delivery_id === row!.delivery_id)).toMatchObject({
      status: 'expired',
      intent: null,
    });
    const stored = await tx(ada, (t) =>
      t.client.query(
        'SELECT outcome,attempted FROM core.message_outbound WHERE delivery_id=$1::uuid',
        [row!.delivery_id],
      ),
    );
    expect(stored.rows[0]).toEqual({ outcome: 'expired', attempted: false });
  });

  it('refuses a revoked recipient at admission and only marks its rows at claim', async () => {
    await drain(cam);
    const keep = await message('batch-b');
    const revoked = await message('batch-r');
    await admit(cam, [keep, revoked]);
    // Revocation racing an open batch waits for it: the capability rows are share-locked.
    const blocker = await pool.connect();
    try {
      await blocker.query('BEGIN');
      await beginRequest(blocker, { ...cam, requestId: randomUUID() });
      await blocker.query('SELECT core.queue_require_recovery_active()');
      const late = await message('batch-r');
      await blocker.query('SELECT * FROM core.admit_message_batch($1::jsonb,1000,3600)', [
        JSON.stringify({ retentionSeconds: 7200, messages: [late] }),
      ]);
      let revokedAt = 0;
      const revoke = stack
        .ownerQuery(
          "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE principal_id=$1::uuid AND scope=jsonb_build_object('recipientId','batch-r') AND capability='messages.send'",
          [cam.principalId],
        )
        .then(() => {
          revokedAt = performance.now();
        });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(revokedAt).toBe(0);
      const committedAt = performance.now();
      await blocker.query('ROLLBACK');
      await revoke;
      expect(revokedAt).toBeGreaterThanOrEqual(committedAt);
    } finally {
      blocker.release();
    }
    await expect(
      admit(cam, [await message('batch-r'), await message('batch-b')]),
    ).rejects.toMatchObject({ code: 'P0001', message: 'permission_denied' });
    const claimed = await claim(cam, 10);
    const byRecipient = new Map(claimed.map((row) => [row.recipient_id, row.status]));
    expect(byRecipient.get('batch-r')).toBe('denied');
    expect(byRecipient.get('batch-b')).toBe('claimed');
    const denied = await tx(cam, (t) =>
      t.client.query('SELECT outcome,attempted FROM core.message_outbound WHERE message_id=$1', [
        revoked.messageId,
      ]),
    );
    expect(denied.rows[0]).toEqual({ outcome: 'pending', attempted: false });
  });

  it('keeps the counter exact through per-message settle, recovery and purge', async () => {
    await drain(ada);
    const outbox = createMessageOutbox(
      pool,
      queue(),
      ada,
      [
        {
          recipientId: 'batch-a',
          destinationId: DESTINATION,
          deliver: async () => ({ accepted: true as const, receipt: { state: 'completed' } }),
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
        maxPending: 1000,
      },
    );
    const start = await backlog(ada);
    // Per-message admission and settlement move the counter through the trigger.
    const one = await outbox.enqueue((await message('batch-a', { ttlMs: 900 })).intent as never);
    expect((await backlog(ada)).counter).toBe(start.counter + 1);
    for (let i = 0; i < 20 && (await outbox.inspect(one.deliveryId)).outcome === 'pending'; i++)
      await outbox.runOne();
    expect((await backlog(ada)).counter).toBe(start.counter);
    // Recovery settles an obligation whose job vanished.
    const lost = await outbox.enqueue((await message('batch-a', { ttlMs: 600 })).intent as never);
    await stack.queueFixtureQuery("DELETE FROM pgboss.job WHERE data->>'deliveryId'=$1", [
      lost.deliveryId,
    ]);
    await waitForDatabase(await databaseNow(700));
    await outbox.reconcile();
    expect((await outbox.inspect(lost.deliveryId)).outcome).toBe('expired');
    // Cancel path: recovery expires the pending obligation and cancels its job; the pending
    // count drops by exactly that one row.
    const reconciled = await backlog(ada);
    expect(reconciled.counter).toBe(start.counter);
    expect(reconciled.rows).toBe(reconciled.counter);
    // The retention purge (its own schedule since #337) deletes settled rows only; the counter stays put.
    await new Promise((resolve) => setTimeout(resolve, 2600));
    await outbox.purgeRetention();
    await expect(outbox.inspect(one.deliveryId)).rejects.toMatchObject({ code: 'not_found' });
    // Retention delete removes settled rows only: pending stays exact.
    await expect(outbox.inspect(lost.deliveryId)).rejects.toMatchObject({ code: 'not_found' });
    const end = await backlog(ada);
    expect(end.counter).toBe(start.counter);
    expect(end.rows).toBe(end.counter);
  });

  it('runs backlog accounting only when the outcome changes', async () => {
    await drain(ada);
    // The update trigger is a row-level trigger filtered on the outcome column.
    const trigger = await stack.ownerQuery(
      `SELECT (t.tgtype & 1)=1 AS per_row, pg_get_triggerdef(t.oid) AS def, p.proname,
              pg_get_userbyid(p.proowner) AS owner, p.proacl::text AS acl
         FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
        WHERE t.tgrelid='core.message_outbound'::regclass AND t.tgname='message_backlog_update'`,
    );
    expect(trigger.rows).toHaveLength(1);
    expect(trigger.rows[0]).toMatchObject({
      per_row: true,
      proname: 'count_message_backlog_row',
      owner: 'agentdb_owner',
    });
    expect(trigger.rows[0].def).toMatch(/old\.outcome IS DISTINCT FROM new\.outcome/);
    expect(trigger.rows[0].acl).not.toMatch(/(^\{|,)=/);

    // Row versions (xmin) of the caller's counter rows; the owner sees them under its context.
    const versions = async () =>
      (
        await asOwner(ada, (client) =>
          client.query<{ k: string; v: string }>(
            `SELECT 'b' AS k, xmin::text AS v FROM core.message_caller_backlog
             UNION ALL SELECT 'r', xmin::text FROM core.message_caller_released ORDER BY 1`,
          ),
        )
      ).rows;
    // EXPLAIN ANALYZE reports how often the trigger fired; the statement is rolled back.
    const backlogTriggerCalls = async (statement: string, delivery: string): Promise<number> => {
      const client = new pg.Client({ ...stack.apiConnection, user: 'agentdb_migrator' });
      await client.connect();
      try {
        await client.query('SET ROLE agentdb_owner');
        await client.query('BEGIN');
        await beginRequest(client, { ...ada, requestId: randomUUID() });
        const plan = await client.query<{
          'QUERY PLAN': { Triggers?: Record<string, unknown>[] }[];
        }>(
          `EXPLAIN (ANALYZE, FORMAT JSON) UPDATE core.message_outbound SET ${statement} WHERE delivery_id=$1::uuid`,
          [delivery],
        );
        await client.query('ROLLBACK');
        const triggers = plan.rows[0]!['QUERY PLAN'][0]!.Triggers ?? [];
        return Number(
          triggers.find((trigger) => trigger['Trigger Name'] === 'message_backlog_update')?.[
            'Calls'
          ] ?? 0,
        );
      } finally {
        await client.end();
      }
    };
    const start = await backlog(ada);
    const [row] = await admit(ada, [await message('batch-a', { ttlMs: 60000 })]);
    expect(row!.status).toBe('accepted');
    // Positive control: an outcome change fires the trigger once.
    expect(await backlogTriggerCalls("outcome='expired'", row!.delivery_id!)).toBe(1);
    expect((await backlog(ada)).counter).toBe(start.counter + 1);
    const afterAdmit = await versions();
    expect(afterAdmit.some((r) => r.k === 'b')).toBe(true);
    // Claim sets only `attempted`: neither counter table is written.
    const [attempt] = await claim(ada, 10);
    expect(attempt).toMatchObject({ status: 'claimed', delivery_id: row!.delivery_id });
    const marked = await tx(ada, (t) =>
      t.client.query('SELECT attempted FROM core.message_outbound WHERE delivery_id=$1::uuid', [
        row!.delivery_id,
      ]),
    );
    expect(marked.rows[0]).toEqual({ attempted: true });
    expect(await versions()).toEqual(afterAdmit);
    expect(await backlogTriggerCalls('attempted=true', row!.delivery_id!)).toBe(0);
    expect((await backlog(ada)).counter).toBe(start.counter + 1);
    // Settle changes the outcome: the pending count drops by exactly one.
    await tx(ada, async (t) => {
      const result = await t.client.query<{ status: string }>(
        'SELECT status FROM core.settle_message_batch($1::jsonb)',
        [
          JSON.stringify({
            settlements: [
              {
                deliveryId: attempt!.delivery_id,
                jobId: attempt!.job_id,
                retryCount: 0,
                outcome: 'accepted',
              },
            ],
          }),
        ],
      );
      expect(result.rows.map((r) => r.status)).toEqual(['accepted']);
    });
    const settled = await backlog(ada);
    expect(settled.counter).toBe(start.counter);
    expect(settled.rows).toBe(settled.counter);
  });

  it('blocks a batch during recovery freeze', async () => {
    const pending = await message('batch-a');
    const before = await backlog(ada);
    // A freeze waits for an open batch, then refuses the next one.
    const open = await pool.connect();
    try {
      await open.query('BEGIN');
      await beginRequest(open, { ...ada, requestId: randomUUID() });
      await open.query('SELECT core.queue_require_recovery_active()');
      let frozen = false;
      const freeze = stack.ownerQuery('SELECT core.enter_recovery_freeze()').then(() => {
        frozen = true;
      });
      await new Promise((resolve) => setTimeout(resolve, 300));
      expect(frozen).toBe(false);
      await open.query('ROLLBACK');
      await freeze;
    } finally {
      open.release();
    }
    try {
      await expect(admit(ada, [pending])).rejects.toMatchObject({
        code: 'P0001',
        message: 'permission_denied',
      });
      await expect(claim(ada, 10)).rejects.toMatchObject({
        code: 'P0001',
        message: 'permission_denied',
      });
    } finally {
      await stack.ownerQuery(
        `UPDATE core.recovery_state SET mode = 'active', updated_at = core.now() WHERE state_key = 'singleton'`,
      );
    }
    expect(await backlog(ada)).toEqual(before);
    const [row] = await admit(ada, [pending]);
    expect(row!.status).toBe('accepted');
  });

  // Migration 280: rows are found by key (= ANY(array)), not by a join that read the caller's
  // whole history under row-level security.
  it('never claims one obligation twice under concurrent claimers', async () => {
    await drain(ada);
    await drain(cam);
    const admitted: Admission[] = [];
    for (let round = 0; round < 3; round++) {
      const messages = [];
      for (let i = 0; i < 20; i++) messages.push(await message('batch-a'));
      admitted.push(...(await admit(ada, messages)));
    }
    expect(admitted.every((row) => row.status === 'accepted')).toBe(true);
    // Eight claim transactions at once, each fetching and claiming up to 7 jobs, until empty.
    const claimed: Claim[] = [];
    await Promise.all(
      Array.from({ length: 8 }, async () => {
        for (;;) {
          const rows = await claim(ada, 7);
          if (!rows.length) return;
          claimed.push(...rows);
        }
      }),
    );
    expect(claimed.every((row) => row.status === 'claimed')).toBe(true);
    const deliveries = claimed.map((row) => row.delivery_id!);
    expect(new Set(deliveries).size).toBe(deliveries.length);
    expect([...deliveries].sort()).toEqual(admitted.map((row) => row.delivery_id!).sort());
    expect(claimed.every((row) => row.prior_attempt === false)).toBe(true);
    const marked = await tx(ada, (t) =>
      t.client.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM core.message_outbound WHERE delivery_id=ANY($1::uuid[]) AND attempted AND outcome=$2',
        [deliveries, 'pending'],
      ),
    );
    expect(marked.rows[0]!.n).toBe(60);
    await drainClaimed(ada, claimed);
    // Two claim transactions handed the same live job at once serialize on its rows: exactly
    // one marks the first attempt, the other sees that mark as a prior attempt.
    const [fresh] = await admit(ada, [await message('batch-a')]);
    const [job] = await tx(ada, (t) => queue().fetchMany(queueName(ada), 1, t.db));
    expect(job!.id).toBe(fresh!.job_id);
    const same = () =>
      tx(ada, (t) =>
        t.client.query<Claim>('SELECT * FROM core.claim_message_batch($1::jsonb)', [
          JSON.stringify({
            jobs: [{ id: job!.id, retryCount: job!.retryCount }],
            destinations: { 'batch-a': DESTINATION },
          }),
        ]),
      );
    const racing = await Promise.all([same(), same()]);
    expect(racing.map((r) => r.rows[0]!.status)).toEqual(['claimed', 'claimed']);
    expect(racing.map((r) => r.rows[0]!.prior_attempt).sort()).toEqual([false, true]);
    await drainClaimed(ada, [racing[0]!.rows[0]!]);
    const counts = await backlog(ada);
    expect(counts.counter).toBe(counts.rows);
  });

  it("finds a batch's rows by key among other callers' history, never across callers", async () => {
    await drain(ada);
    await drain(cam);
    // History for both callers, settled, so the batch rows are a small part of the table.
    for (const identity of [ada, cam]) {
      const messages = [];
      for (let i = 0; i < 120; i++) messages.push(await message('batch-a'));
      await admit(identity, messages);
      await drain(identity);
    }
    const mine = [];
    for (let i = 0; i < 3; i++) mine.push(await message('batch-b'));
    const admitted = await admit(ada, mine);
    // The other caller hands in this caller's live jobs: stale, and nothing is marked.
    const fetched = await tx(ada, async (t) => {
      const jobs = await queue().fetchMany(queueName(ada), 10, t.db);
      return jobs.map((job) => ({ id: job.id, retryCount: job.retryCount }));
    });
    expect(fetched).toHaveLength(3);
    const stolen = await tx(cam, (t) =>
      t.client.query<Claim>('SELECT * FROM core.claim_message_batch($1::jsonb)', [
        JSON.stringify({ jobs: fetched, destinations: { 'batch-b': DESTINATION } }),
      ]),
    );
    expect(stolen.rows.map((row) => [row.status, row.delivery_id, row.recipient_id])).toEqual([
      ['stale', null, null],
      ['stale', null, null],
      ['stale', null, null],
    ]);
    const untouched = await tx(ada, (t) =>
      t.client.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM core.message_outbound WHERE delivery_id=ANY($1::uuid[]) AND attempted',
        [admitted.map((row) => row.delivery_id)],
      ),
    );
    expect(untouched.rows[0]!.n).toBe(0);
    // The owner claims them; a key given twice yields one row per entry, in input order.
    const own = await tx(ada, (t) =>
      t.client.query<Claim>('SELECT * FROM core.claim_message_batch($1::jsonb)', [
        JSON.stringify({
          jobs: [fetched[0], fetched[1], fetched[0], fetched[2]],
          destinations: { 'batch-b': DESTINATION },
        }),
      ]),
    );
    expect(own.rows.map((row) => [row.job_id, row.status])).toEqual([
      [fetched[0]!.id, 'claimed'],
      [fetched[1]!.id, 'claimed'],
      [fetched[0]!.id, 'claimed'],
      [fetched[2]!.id, 'claimed'],
    ]);
    // Settlement by the other caller is stale; by the owner it settles exactly these rows.
    const settlements = own.rows
      .filter((row, i) => i !== 2)
      .map((row) => ({
        deliveryId: row.delivery_id,
        jobId: row.job_id,
        retryCount: 0,
        outcome: 'accepted',
      }));
    const settle = (identity: RequestIdentity) =>
      tx(identity, (t) =>
        t.client.query<{ delivery_id: string; status: string }>(
          'SELECT * FROM core.settle_message_batch($1::jsonb)',
          [JSON.stringify({ settlements })],
        ),
      );
    expect((await settle(cam)).rows.map((row) => row.status)).toEqual(['stale', 'stale', 'stale']);
    expect((await settle(ada)).rows.map((row) => row.status)).toEqual([
      'accepted',
      'accepted',
      'accepted',
    ]);
    const outcomes = await tx(ada, (t) =>
      t.client.query<{ outcome: string; n: number }>(
        "SELECT outcome,count(*)::int AS n FROM core.message_outbound WHERE recipient_id='batch-b' AND delivery_id=ANY($1::uuid[]) GROUP BY outcome",
        [admitted.map((row) => row.delivery_id)],
      ),
    );
    expect(outcomes.rows).toEqual([{ outcome: 'accepted', n: 3 }]);
    await tx(ada, (t) =>
      queue().completeMany(
        queueName(ada),
        fetched.map((job) => job.id),
        t.db,
      ),
    );
    // Admission finds stored messages by key: a replay among new messages.
    const replay = await admit(ada, [mine[1]!, await message('batch-b')]);
    expect(replay.map((row) => row.status)).toEqual(['replay', 'accepted']);
    expect(replay[0]!.delivery_id).toBe(admitted[1]!.delivery_id);
    expect(replay[0]!.outcome).toBe('accepted');
    await drain(ada);
    for (const identity of [ada, cam]) {
      const counts = await backlog(identity);
      expect(counts.counter).toBe(counts.rows);
    }
  });

  // Migration 340: the queue name without the general canonicalizer, and one grant helper
  // for the actions of a recipient.
  it('derives the same queue names as the canonical form', async () => {
    const known = await stack.ownerQuery(
      'SELECT core.message_queue_name($1::uuid,$2::uuid) AS a,core.message_queue_name($1::uuid,$3::uuid) AS c',
      [ada.tenantId, ada.principalId, cam.principalId],
    );
    expect(known.rows[0]).toEqual({ a: queueName(ada), c: queueName(cam) });
    const random = await stack.ownerQuery(
      `SELECT count(*)::int AS differing FROM (SELECT gen_random_uuid() AS t,gen_random_uuid() AS p
        FROM generate_series(1,500)) s
       WHERE core.message_queue_name(t,p)<>'agentdb.message.outbound.'||encode(sha256(convert_to(
        core.rfc8785_jsonb(jsonb_build_array(t::text,p::text)),'UTF8')),'hex')`,
    );
    expect(random.rows[0]).toEqual({ differing: 0 });
  });

  it('admits only with both send and read grants, and keeps the grant helpers internal', async () => {
    await drain(ada);
    await stack.ownerQuery(
      "UPDATE core.capability_grants SET revoked_at=clock_timestamp() WHERE principal_id=$1::uuid AND scope=jsonb_build_object('recipientId','batch-r') AND capability='messages.read' AND revoked_at IS NULL",
      [ada.principalId],
    );
    try {
      await expect(admit(ada, [await message('batch-r')])).rejects.toMatchObject({
        code: 'P0001',
        message: 'permission_denied',
      });
      expect((await admit(ada, [await message('batch-a')]))[0]!.status).toBe('accepted');
    } finally {
      await stack.ownerQuery(
        "INSERT INTO core.capability_grants(tenant_id,grant_id,principal_id,capability,scope) VALUES($1::uuid,gen_random_uuid(),$2::uuid,'messages.read',jsonb_build_object('recipientId','batch-r'))",
        [ada.tenantId, ada.principalId],
      );
    }
    for (const sql of [
      "SELECT core.require_message_grants($1::uuid,$2::uuid,'batch-a',ARRAY['send'])",
      'SELECT core.message_queue_name($1::uuid,$2::uuid)',
    ])
      await expect(
        tx(ada, (t) => t.client.query(sql, [ada.tenantId, ada.principalId])),
      ).rejects.toMatchObject({ code: '42501' });
  });

  it('pins the generic plan of the batch commands', async () => {
    const config = await stack.ownerQuery(
      "SELECT p.proname,p.proconfig FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='core' AND p.proname IN ('admit_message_batch','claim_message_batch','settle_message_batch') ORDER BY 1",
    );
    expect(config.rows).toEqual(
      ['admit_message_batch', 'claim_message_batch', 'settle_message_batch'].map((proname) => ({
        proname,
        proconfig: ['search_path=pg_catalog', 'plan_cache_mode=force_generic_plan'],
      })),
    );
  });

  it('admits concurrent API messages in batches and delivers them with the batched dispatcher', async () => {
    await drain(ada);
    const keys = generateKeyPairSync('ml-dsa-65');
    const signer = createReceiptSignerPool({
      kid: 'batch-test',
      privateKey: keys.privateKey,
      size: 2,
    });
    const receipts: Record<string, unknown>[] = [];
    let calls = 0;
    const recipient: ExternalMessageRecipient = {
      id: 'batch-a',
      destinationId: DESTINATION,
      operations: ['inspect.v1'],
      validate: (input) => input,
      async acceptOrInspect(_identity, intent, _signal, previous, delivery) {
        calls++;
        if (delivery?.receipt) receipts.push(delivery.receipt);
        // The first call answers "running"; the follow-up poll finds it completed.
        return previous
          ? { state: 'completed', nativeWorkId: 'w-' + intent.messageId, version: 2 }
          : { state: 'running', nativeWorkId: 'w-' + intent.messageId };
      },
    };
    const attempts: DeliveryAttempt[] = [];
    const errors: unknown[] = [];
    let wakes = 0;
    let host: ReturnType<typeof startBatchedMessageDeliveryHost> | undefined;
    const backend = createExternalMessageBackend(
      pool,
      queue(),
      [recipient],
      {
        maxConcurrentAdmissions: 64,
        admissionTimeoutMs: 10000,
        retryLimit: 3,
        retryDelaySeconds: 1,
        timeoutMs: 5000,
        maxTtlSeconds: 3600,
        retentionSeconds: 7200,
        maxPayloadBytes: 65536,
        maxPending: 1000,
      },
      {
        receiptSigner: signer,
        observer: (attempt) => attempts.push(attempt),
        batching: {
          admitWindowMs: 5,
          admitBatch: 16,
          onAdmitted: (identity) => {
            wakes++;
            host?.wake(identity);
          },
        },
      },
    );
    try {
      const intents = await Promise.all(
        Array.from({ length: 30 }, async () => (await message('batch-a')).intent),
      );
      const tasks = await Promise.all(
        intents.map((intent) => backend.accept(ada, intent as never)),
      );
      expect(tasks.every((task) => task.state === 'queued')).toBe(true);
      // Thirty concurrent messages took fewer admission transactions than messages.
      expect(wakes).toBeGreaterThanOrEqual(1);
      expect(wakes).toBeLessThan(30);
      const context: { replay?: boolean } = {};
      const replay = await backend.accept(ada, intents[0] as never, context as never);
      expect(replay.taskId).toBe(tasks[0]!.taskId);
      expect(context.replay).toBe(true);
      await expect(
        backend.accept(ada, { ...(intents[1] as object), input: { question: 'x' } } as never),
      ).rejects.toMatchObject({ code: 'idempotency_conflict' });
      host = startBatchedMessageDeliveryHost({
        registrations: [{ identity: ada, backend }],
        limits: {
          claimBatch: 8,
          inflightPerCaller: 16,
          inflightTotal: 16,
          inflightPerRecipient: 4,
        },
        pollIntervalMs: 50,
        onError: (error) => errors.push(error),
      });
      const limit = performance.now() + 30000;
      for (;;) {
        const states = await Promise.all(
          tasks.map((task) => backend.get(ada, 'batch-a', task.taskId)),
        );
        if (states.every((task) => task.state === 'completed')) {
          expect(states[0]).toMatchObject({
            version: 2,
            nativeWorkId: expect.stringMatching(/^w-/),
          });
          break;
        }
        if (performance.now() > limit) throw new Error('batched delivery did not complete');
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      await host.stop();
      expect(errors).toEqual([]);
      // Each message: one first call answering "running" and one follow-up poll.
      expect(calls).toBe(60);
      expect(attempts.filter((a) => a.result === 'pending')).toHaveLength(30);
      expect(attempts.filter((a) => a.result === 'accepted')).toHaveLength(30);
      // Receipts are ML-DSA-65 signed on the worker pool and verify.
      expect(receipts).toHaveLength(60);
      for (const receipt of receipts.slice(0, 5))
        verifyReceipt(receipt, new Map([['batch-test', keys.publicKey]]));
      const counts = await backlog(ada);
      expect(counts.counter).toBe(counts.rows);
    } finally {
      await host?.stop();
      await backend.drain();
      await signer.close();
    }
    await expect(
      backend.accept(ada, (await message('batch-a')).intent as never),
    ).rejects.toMatchObject({ code: 'overloaded' });
  });

  async function waitForDatabase(at: string) {
    const limit = performance.now() + 10000;
    for (;;) {
      const row = await pool.query<{ due: boolean }>(
        'SELECT $1::timestamptz<=clock_timestamp() AS due',
        [at],
      );
      if (row.rows[0]!.due) return;
      if (performance.now() > limit) throw new Error('database clock did not reach expiry');
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  /** Settle claimed rows as accepted and complete their jobs. */
  async function drainClaimed(identity: RequestIdentity, rows: Claim[]) {
    await tx(identity, async (t) => {
      await t.client.query('SELECT * FROM core.settle_message_batch($1::jsonb)', [
        JSON.stringify({
          settlements: rows.map((row) => ({
            deliveryId: row.delivery_id,
            jobId: row.job_id,
            retryCount: 0,
            outcome: 'accepted',
          })),
        }),
      ]);
      await queue().completeMany(
        queueName(identity),
        rows.map((row) => row.job_id),
        t.db,
      );
    });
  }
  /** Settle every claimable job of a caller so a test starts from an empty queue. */
  async function drain(identity: RequestIdentity) {
    for (let round = 0; round < 10; round++) {
      const rows = await claim(identity, 100);
      if (!rows.length) return;
      const live = rows.filter((row) => row.status === 'claimed');
      await tx(identity, async (t) => {
        if (live.length)
          await t.client.query('SELECT * FROM core.settle_message_batch($1::jsonb)', [
            JSON.stringify({
              settlements: live.map((row) => ({
                deliveryId: row.delivery_id,
                jobId: row.job_id,
                retryCount: row.retryCount,
                outcome: 'uncertain',
              })),
            }),
          ]);
        const done = rows.filter((row) => row.status !== 'stale' && row.status !== 'denied');
        if (done.length)
          await queue().completeMany(
            queueName(identity),
            done.map((row) => row.job_id),
            t.db,
          );
      });
    }
  }
});
