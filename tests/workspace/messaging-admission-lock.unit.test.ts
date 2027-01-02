import { sealed, messageKeys } from './message-encryption.fixture.ts';
import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import { describe, expect, it } from 'vitest';
import type {
  ApiTransactionalQueuePort,
  MessageRequestContext,
  RequestIdentity,
} from '@agentdb/application';
import { rfc8785 } from '@agentdb/application';
import {
  createApiMessaging,
  type MessageRecipient,
  type MessagingLimits,
} from '../../packages/database/src/messaging/index.ts';

/**
 * Drives native message admission against a scripted connection and checks what the
 * admission transaction sends while it holds the per-recipient advisory lock (and, from
 * the native admission on, the run-admission lock): no stand-alone capability checks, one
 * principal switch pair, and at most eight statements from the lock to COMMIT.
 */
const TENANT = '00000000-0000-4000-8000-00000000000a';
const CALLER = '00000000-0000-4000-8000-0000000000c1';
const ADMITTER = '00000000-0000-4000-8000-0000000000d1';
const INSTALLATION = '00000000-0000-4000-8000-0000000000e1';
const RUN = '00000000-0000-4000-8000-0000000000f1';
const NEXT_RUN = '00000000-0000-4000-8000-0000000000f2';
const identity: RequestIdentity = {
  scope: 'tenant',
  tenantId: TENANT,
  principalId: CALLER,
  requestId: '00000000-0000-4000-8000-000000000001',
  correlationId: '00000000-0000-4000-8000-000000000002',
};
const limits: MessagingLimits = {
  maxConcurrentAdmissions: 4,
  admissionTimeoutMs: 1000,
  maxPayloadBytes: 65_536,
  maxPendingPerCaller: 3,
  maxTtlSeconds: 300,
  retentionSeconds: 600,
  maxPageSize: 10,
};
const recipient: MessageRecipient = {
  messageKeys,
  id: 'research',
  installationId: INSTALLATION,
  operations: ['inspect.v1'],
  async prepare(_identity, intent) {
    const text = JSON.stringify(intent.input);
    return {
      command: 'queries.accept',
      input: {
        installationId: INSTALLATION,
        input: { text, sha256: createHash('sha256').update(text).digest('hex') },
      },
    };
  },
  continue: (identity, intent) => recipient.prepare(identity, intent),
};
const intent = (messageId: string, extra: Record<string, unknown> = {}) =>
  sealed(identity, {
    recipientId: 'research',
    messageId,
    operation: 'inspect.v1',
    input: { question: messageId },
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    ...extra,
  });
const hashOf = (raw: Record<string, unknown>) =>
  createHash('sha256')
    .update(rfc8785({ ...raw, expiresAt: new Date(raw['expiresAt'] as string).toISOString() }))
    .digest();
const binding = (over: Record<string, unknown> = {}) => ({
  tenant_id: TENANT,
  principal_id: CALLER,
  recipient_id: 'research',
  message_id: 'm-1',
  intent_sha256: Buffer.alloc(32),
  task_id: RUN,
  context_id: 'ctx-1',
  run_id: RUN,
  processing_id: null,
  installation_id: INSTALLATION,
  admission_principal_id: ADMITTER,
  created_at: new Date(),
  ...over,
});

interface Script {
  /** The binding the read before admission finds, if any. */
  preRead?: Record<string, unknown>;
  /** The binding found after the lock, if any. */
  locked?: Record<string, unknown>;
  pending?: number;
  admitter?: string;
  /** The task binding a continuation names. */
  task?: Record<string, unknown>;
  taskVersion?: number;
  runState?: string;
}

function scriptedPool(script: Script) {
  const statements: { sql: string; values: unknown[] }[] = [];
  const respond = (sql: string, values: unknown[]): Record<string, unknown>[] => {
    if (sql.startsWith('WITH gate AS MATERIALIZED')) return [script.preRead ?? {}];
    if (sql.includes('core.message_admission_principal('))
      return [{ principal: script.admitter ?? ADMITTER }];
    if (sql.includes('core.message_pending_count('))
      return [{ pending_count: String(script.pending ?? 0), ...(script.locked ?? {}) }];
    if (sql.includes('core.message_task_version($1,$2::uuid)::text AS task_version'))
      return [{ ...(script.task ?? binding()), task_version: String(script.taskVersion ?? 1) }];
    if (sql.includes('core.cmd_accept_query('))
      return [{ cmd_accept_query: { runId: NEXT_RUN, state: 'accepted' } }];
    if (sql.includes('core.cmd_get_run(')) {
      const runId = values[0];
      return [
        {
          run: {
            runId,
            lifecycle: runId === NEXT_RUN ? 'queued' : (script.runState ?? 'waiting'),
            version: 1,
          },
        },
      ];
    }
    if (sql.includes('core.bind_message(')) {
      const [, , r, m, h, task, ctx, run, processing, installation, , , admitter] = values;
      return [
        {
          ...binding({
            recipient_id: r,
            message_id: m,
            intent_sha256: h,
            task_id: task,
            context_id: ctx,
            run_id: run,
            processing_id: processing,
            installation_id: installation,
            admission_principal_id: admitter,
          }),
          recorded: '',
          task_version: String((script.task ? (script.taskVersion ?? 1) : 0) + 1),
        },
      ];
    }
    return [{}];
  };
  const pool = {
    options: { connectionTimeoutMillis: 1000 },
    async connect() {
      return {
        query: async (sql: string, values: unknown[] = []) => {
          statements.push({ sql: sql.trim(), values });
          return { rows: respond(sql.trim(), values) };
        },
        release: () => undefined,
      };
    },
  } as unknown as Pool;
  return { pool, statements };
}

/** Statements grouped per transaction, without the BEGIN and context frame. */
function transactions(statements: { sql: string; values: unknown[] }[]) {
  const groups: { sql: string; values: unknown[] }[][] = [];
  for (const s of statements) {
    if (s.sql.startsWith('BEGIN')) groups.push([]);
    else if (s.sql.includes('set_config') || s.sql.includes('statement_timeout')) continue;
    else groups[groups.length - 1]?.push(s);
  }
  return groups.filter((g) => !g.some((s) => s.sql.includes('purge_tenant_message_retention')));
}
const kind = (sql: string): string => {
  if (sql === 'COMMIT') return 'commit';
  for (const [name, marker] of [
    ['find-authorized', 'WITH gate AS MATERIALIZED'],
    ['lock', 'pg_advisory_xact_lock'],
    ['admission-principal', 'core.message_admission_principal('],
    ['find+pending', 'core.message_pending_count('],
    ['bind+record+version', 'core.bind_message('],
    ['task-binding', 'core.message_task_version($1,$2::uuid)::text AS task_version'],
    ['switch', 'core.switch_request_principal('],
    ['admit', 'core.cmd_accept_query('],
    ['read-run', 'core.cmd_get_run('],
    ['authorize', 'core.require_message_capability('],
  ] as const)
    if (sql.includes(marker)) return name;
  return sql.slice(0, 40);
};
const messaging = (pool: Pool) =>
  createApiMessaging(pool, {} as ApiTransactionalQueuePort, [recipient], limits, {
    retentionPurgeIntervalMs: 3_600_000,
  });

describe('native message admission lock hold', () => {
  it('admits a new message with seven statements after the lock and one before it', async () => {
    const { pool, statements } = scriptedPool({});
    const context: MessageRequestContext = {};
    const raw = intent('m-new');
    const task = await messaging(pool).accept(identity, raw, context);
    expect(task).toMatchObject({ taskId: NEXT_RUN, state: 'queued', version: 1 });
    expect(context.replay).toBe(false);
    const [preRead, admission] = transactions(statements);
    // The idempotency read checks send and read authority in the same statement.
    expect(preRead!.map((s) => kind(s.sql))).toEqual(['find-authorized', 'commit']);
    expect(statements.find((s) => s.sql.startsWith('WITH gate'))!.sql).toContain(
      "core.require_message_capability($1,'send'),core.require_message_capability($1,'read')",
    );
    expect(admission!.map((s) => kind(s.sql))).toEqual([
      'admission-principal',
      'lock',
      'find+pending',
      'switch',
      'admit',
      'read-run',
      'switch',
      'bind+record+version',
      'commit',
    ]);
    const lock = admission!.findIndex((s) => kind(s.sql) === 'lock');
    expect(admission!.length - 1 - lock).toBeLessThanOrEqual(8);
    expect(admission!.filter((s) => kind(s.sql) === 'switch').map((s) => s.values)).toEqual([
      [ADMITTER],
      [CALLER],
    ]);
    expect(admission!.find((s) => kind(s.sql) === 'lock')!.values).toEqual([
      rfc8785([TENANT, CALLER, 'research']),
    ]);
    const bind = admission!.find((s) => kind(s.sql) === 'bind+record+version')!;
    expect(bind.values.slice(0, 8)).toEqual([
      TENANT,
      CALLER,
      'research',
      'm-new',
      hashOf(raw),
      NEXT_RUN,
      expect.any(String),
      NEXT_RUN,
    ]);
    expect(bind.values[12]).toBe(ADMITTER);
  });

  it('skips the principal switch when the caller is its own admission principal', async () => {
    const { pool, statements } = scriptedPool({ admitter: CALLER });
    await messaging(pool).accept(identity, intent('m-self'));
    const [, admission] = transactions(statements);
    expect(admission!.map((s) => kind(s.sql))).toEqual([
      'admission-principal',
      'lock',
      'find+pending',
      'admit',
      'read-run',
      'bind+record+version',
      'commit',
    ]);
  });

  it('replays a committed message without opening the admission transaction', async () => {
    const raw = intent('m-1');
    const { pool, statements } = scriptedPool({
      preRead: binding({ intent_sha256: hashOf(raw) }),
    });
    const context: MessageRequestContext = {};
    const task = await messaging(pool).accept(identity, raw, context);
    expect(task).toMatchObject({ taskId: RUN, contextId: 'ctx-1', version: 1 });
    expect(context.replay).toBe(true);
    expect(statements.some((s) => kind(s.sql) === 'lock')).toBe(false);
    expect(statements.some((s) => kind(s.sql) === 'admit')).toBe(false);
  });

  it('replays a message a concurrent admission committed while this one waited', async () => {
    const raw = intent('m-1');
    const { pool, statements } = scriptedPool({
      locked: binding({ intent_sha256: hashOf(raw) }),
    });
    const context: MessageRequestContext = {};
    const task = await messaging(pool).accept(identity, raw, context);
    expect(task).toMatchObject({ taskId: RUN });
    expect(context.replay).toBe(true);
    expect(statements.some((s) => kind(s.sql) === 'admit')).toBe(false);
    expect(statements.some((s) => kind(s.sql) === 'bind+record+version')).toBe(false);
  });

  it('refuses a changed message found after the lock', async () => {
    const { pool, statements } = scriptedPool({ locked: binding() });
    await expect(messaging(pool).accept(identity, intent('m-1'))).rejects.toMatchObject({
      code: 'idempotency_conflict',
    });
    expect(statements.some((s) => kind(s.sql) === 'admit')).toBe(false);
  });

  it('keeps the pending bound before any native work', async () => {
    const { pool, statements } = scriptedPool({ pending: limits.maxPendingPerCaller });
    await expect(messaging(pool).accept(identity, intent('m-full'))).rejects.toMatchObject({
      code: 'overloaded',
    });
    expect(statements.some((s) => kind(s.sql) === 'admit')).toBe(false);
    expect(statements.at(-1)!.sql).toMatch(/ROLLBACK/);
  });

  it('checks a continuation in the admission frame and binds it to its task', async () => {
    const { pool, statements } = scriptedPool({
      task: binding(),
      taskVersion: 2,
      runState: 'waiting',
    });
    const task = await messaging(pool).accept(
      identity,
      intent('m-next', { taskId: RUN, expectedVersion: 2 }),
    );
    expect(task).toMatchObject({ taskId: RUN, contextId: 'ctx-1', state: 'queued', version: 3 });
    const [, , admission] = transactions(statements);
    expect(admission!.map((s) => kind(s.sql))).toEqual([
      'admission-principal',
      'lock',
      'find+pending',
      'task-binding',
      'switch',
      'read-run',
      'admit',
      'read-run',
      'switch',
      'bind+record+version',
      'commit',
    ]);
    const bind = admission!.find((s) => kind(s.sql) === 'bind+record+version')!;
    expect(bind.values[5]).toBe(RUN);
    expect(bind.values[6]).toBe('ctx-1');
    expect(bind.values[7]).toBe(NEXT_RUN);
  });

  it('refuses a stale continuation under the lock before admitting', async () => {
    const { pool, statements } = scriptedPool({ task: binding(), taskVersion: 2 });
    // The pre-check outside the lock sees version 2; the locked check sees a running task.
    let calls = 0;
    const original = pool.connect.bind(pool);
    (pool as unknown as { connect: () => Promise<unknown> }).connect = async () => {
      const client = (await original()) as unknown as {
        query: (sql: string, values?: unknown[]) => Promise<{ rows: Record<string, unknown>[] }>;
      };
      const query = client.query;
      const index = calls++;
      client.query = async (sql, values = []) => {
        const result = await query(sql, values);
        if (index === 2 && sql.includes('core.cmd_get_run(') && values[0] === RUN)
          return { rows: [{ run: { runId: RUN, lifecycle: 'running', version: 1 } }] };
        return result;
      };
      return client;
    };
    await expect(
      messaging(pool).accept(identity, intent('m-late', { taskId: RUN, expectedVersion: 2 })),
    ).rejects.toMatchObject({ code: 'version_conflict' });
    expect(statements.some((s) => kind(s.sql) === 'admit')).toBe(false);
  });
});
