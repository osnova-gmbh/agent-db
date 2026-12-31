import type { RequestIdentity, MessageTask } from '@agentdb/application';
import { switchRequestPrincipal } from '../commands/begin-request.js';
import { createQueryPort } from '../commands/dispatch.js';
import { CommandError, queryOne, type SqlClient } from '../sql.js';
export type Binding = Record<string, unknown> & {
  task_id: string;
  context_id: string;
  run_id: string;
  processing_id: string | null;
  intent_sha256: Buffer;
  installation_id: string;
  admission_principal_id: string;
  task_version?: string;
};
export function requireTenant(identity: RequestIdentity): void {
  if (identity.scope !== 'tenant' || !identity.tenantId)
    throw new CommandError('permission_denied');
}
export async function asPrincipal<T>(
  db: SqlClient,
  identity: RequestIdentity,
  principal: string,
  run: () => Promise<T>,
): Promise<T> {
  if (principal === identity.principalId) return run();
  await switchRequestPrincipal(db, principal);
  let primary: unknown;
  try {
    return await run();
  } catch (error) {
    primary = error;
    throw error;
  } finally {
    try {
      await switchRequestPrincipal(db, identity.principalId);
    } catch (error) {
      if (primary === undefined) throw error;
    }
  }
}
export type MessageAction = 'send' | 'read' | 'cancel';
const ACTIONS: readonly MessageAction[] = ['send', 'read', 'cancel'];
/** One capability check per action, all in one statement and in the order given. */
function capabilityGate(actions: readonly MessageAction[]): string {
  if (actions.length === 0 || actions.some((a) => !ACTIONS.includes(a)))
    throw new CommandError('internal_error', 'message action');
  return actions.map((a) => `core.require_message_capability($1,'${a}')`).join(',');
}
export async function authorize(
  db: SqlClient,
  recipient: string,
  ...actions: [MessageAction, ...MessageAction[]]
): Promise<void> {
  await queryOne(db, `SELECT ${capabilityGate(actions)}`, [recipient]);
}
/**
 * Resolves the recipient's admission principal for this installation and command.
 * The SQL function itself requires the caller's send and read capabilities, so an
 * admission needs no separate capability round trip.
 */
export async function admissionPrincipal(
  db: SqlClient,
  recipient: string,
  installationId: string,
  command: string,
): Promise<string> {
  const delegated = await queryOne<{ principal: string | null }>(
    db,
    'SELECT core.message_admission_principal($1,$2::uuid,$3) AS principal',
    [recipient, installationId, command],
  );
  if (!delegated?.principal)
    throw new CommandError('permission_denied', 'recipient admission principal');
  return delegated.principal;
}
// Native GETs run on the API role in a read-only transaction. Check the current
// membership and the exact recipient grant on every request, including empty lists.
export async function authorizeRead(db: SqlClient, recipient: string): Promise<void> {
  const grant = await queryOne(
    db,
    `SELECT 1 FROM core.memberships m
      JOIN core.tenants t USING (tenant_id)
      JOIN core.principals p USING (principal_id)
      JOIN core.capability_grants g USING (tenant_id, principal_id)
      WHERE core.current_scope()='tenant' AND m.tenant_id=core.current_tenant_id()
        AND m.principal_id=core.current_principal_id()
        AND t.lifecycle='active' AND p.status='active'
        AND m.revoked_at IS NULL AND m.valid_from<=statement_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until>statement_timestamp())
        AND g.revoked_at IS NULL AND g.capability='messages.read'
        AND g.scope=jsonb_build_object('recipientId',$1::text) LIMIT 1`,
    [recipient],
  );
  if (!grant) throw new CommandError('permission_denied', 'message recipient');
}
// Message identities belong to their sending principal. The timestamp baseline's row
// security on core.message_bindings is tenant-wide, so the queue API role (which may not
// call core.current_tenant_id()) matches the transaction's own tenant and principal here.
const OWNED = `tenant_id=NULLIF(current_setting('agentdb.tenant_id',true),'')::uuid
  AND principal_id=NULLIF(current_setting('agentdb.principal_id',true),'')::uuid`;
export async function find(
  db: SqlClient,
  recipient: string,
  messageId: string,
): Promise<Binding | undefined> {
  return queryOne<Binding>(
    db,
    `SELECT * FROM core.message_bindings WHERE ${OWNED} AND recipient_id=$1 AND message_id=$2`,
    [recipient, messageId],
  );
}
const OWNED_B = `b.tenant_id=NULLIF(current_setting('agentdb.tenant_id',true),'')::uuid
  AND b.principal_id=NULLIF(current_setting('agentdb.principal_id',true),'')::uuid`;
/**
 * The capability checks and the idempotency lookup in one statement. The gate row is
 * always produced, so an unauthorized caller is refused whether or not a binding exists.
 */
export async function findAuthorized(
  db: SqlClient,
  recipient: string,
  messageId: string,
  ...actions: [MessageAction, ...MessageAction[]]
): Promise<Binding | undefined> {
  const row = await queryOne<Binding>(
    db,
    `WITH gate AS MATERIALIZED (SELECT ${capabilityGate(actions)})
     SELECT b.* FROM gate LEFT JOIN core.message_bindings b
       ON ${OWNED_B} AND b.recipient_id=$1 AND b.message_id=$2`,
    [recipient, messageId],
  );
  return row?.task_id ? row : undefined;
}
/**
 * The idempotency lookup and the caller's pending count in one statement. Run it after
 * the per-recipient admission lock, never in the statement that takes the lock: a READ
 * COMMITTED statement keeps the snapshot it started with, so it would miss a binding
 * that a concurrent admission committed while this one waited for the lock.
 */
export async function findForAdmission(
  db: SqlClient,
  recipient: string,
  messageId: string,
): Promise<{ existing: Binding | undefined; pending: number }> {
  const row = await queryOne<Binding & { pending_count: string | null }>(
    db,
    `SELECT core.message_pending_count($1)::text AS pending_count, b.*
       FROM (SELECT 1) one LEFT JOIN core.message_bindings b
       ON ${OWNED_B} AND b.recipient_id=$1 AND b.message_id=$2`,
    [recipient, messageId],
  );
  const pending = Number(row?.pending_count ?? 0);
  if (!row?.task_id) return { existing: undefined, pending };
  const existing: Binding = { ...row };
  delete existing['pending_count'];
  return { existing, pending };
}
/**
 * The latest binding of a task with its task version, in one statement. The version
 * function requires the read capability: call this only after the caller's read
 * authority was checked, so that a missing task cannot answer before a refusal.
 */
export async function versionedTaskBinding(
  db: SqlClient,
  recipient: string,
  taskId: string,
): Promise<Binding> {
  const row = await queryOne<Binding>(
    db,
    `SELECT b.*, core.message_task_version($1,$2::uuid)::text AS task_version
       FROM core.message_bindings b WHERE ${OWNED_B} AND b.recipient_id=$1 AND b.task_id=$2::uuid
       ORDER BY b.created_at DESC,b.message_id DESC LIMIT 1`,
    [recipient, taskId],
  );
  if (!row) throw new CommandError('not_found', 'message task');
  return row;
}
/**
 * Binds an admitted message, records its admission event and reads the task version in
 * one statement. The materialized CTE finishes core.bind_message before the record and
 * version functions run, and both take the bound row's columns as arguments; as volatile
 * functions they see the binding inserted earlier in the same statement.
 */
export async function bindAndRecord(db: SqlClient, values: unknown[]): Promise<Binding> {
  const row = await queryOne<Binding & { recorded?: unknown }>(
    db,
    `WITH bound AS MATERIALIZED (
       SELECT * FROM core.bind_message($1::uuid,$2::uuid,$3,$4,$5,$6::uuid,$7,$8::uuid,$9::uuid,$10::uuid,$11::timestamptz,$12::integer,$13::uuid,$14::text)
     )
     SELECT bound.*, core.record_message_admission(bound.recipient_id,bound.message_id)::text AS recorded,
       core.message_task_version(bound.recipient_id,bound.task_id)::text AS task_version FROM bound`,
    values,
  );
  if (!row?.task_id) throw new CommandError('internal_error');
  const binding: Binding = { ...row };
  delete binding['recorded'];
  return binding;
}
export async function taskBinding(
  db: SqlClient,
  recipient: string,
  taskId: string,
): Promise<Binding> {
  const row = await queryOne<Binding>(
    db,
    `SELECT * FROM core.message_bindings WHERE ${OWNED} AND recipient_id=$1 AND task_id=$2::uuid ORDER BY created_at DESC,message_id DESC LIMIT 1`,
    [recipient, taskId],
  );
  if (!row) throw new CommandError('not_found', 'message task');
  return row;
}
// Keep the read role's projection separate from transactional queue commands.
// A continuation may have multiple messages for the same underlying run.
export async function readTaskBinding(
  db: SqlClient,
  recipient: string,
  taskId: string,
): Promise<Binding> {
  const row = await queryOne<Binding>(
    db,
    `WITH owned AS (
       SELECT * FROM core.message_bindings WHERE tenant_id=core.current_tenant_id()
         AND principal_id=core.current_principal_id() AND recipient_id=$1 AND task_id=$2::uuid
     )
     SELECT owned.*, (
       SELECT sum(r.version)::text FROM core.runs r
       JOIN (SELECT DISTINCT tenant_id,run_id FROM owned) b USING (tenant_id,run_id)
     ) AS task_version FROM owned ORDER BY created_at DESC,message_id DESC LIMIT 1`,
    [recipient, taskId],
  );
  if (!row?.task_version) throw new CommandError('not_found', 'message task');
  return row;
}
/**
 * The admitted run as its admission principal reads it. The message host runs on the queue
 * API role, which cannot read core.runs directly, so it uses the run read command.
 */
export async function nativeRun(db: SqlClient, runId: string): Promise<Record<string, unknown>> {
  const row = await queryOne<{ run: Record<string, unknown> }>(
    db,
    'SELECT core.cmd_get_run($1::uuid) AS run',
    [runId],
  );
  if (!row?.run) throw new CommandError('not_found', 'run');
  return row.run;
}
/** The native work of a binding; the caller already acts as its admission principal. */
export async function readNative(
  db: SqlClient,
  work: { run_id: string; processing_id: string | null },
): Promise<Record<string, unknown>> {
  return work.processing_id
    ? ((await createQueryPort(db).execute({
        name: 'processing.get',
        input: { processingId: work.processing_id },
      })) as Record<string, unknown>)
    : nativeRun(db, work.run_id);
}
const STATES: Record<string, MessageTask['state']> = {
  accepted: 'queued',
  queued: 'queued',
  retry: 'queued',
  running: 'running',
  processing: 'running',
  waiting: 'waiting',
  paused: 'waiting',
  review_required: 'waiting',
  succeeded: 'completed',
  completed: 'completed',
  failed: 'failed',
  cancelled: 'cancelled',
};
/** The message task view of a binding and its native work; no database access. */
export function projectTask(
  row: Binding,
  version: string | number | null | undefined,
  native: Readonly<Record<string, unknown>>,
  projector?: (native: Readonly<Record<string, unknown>>) => unknown,
): MessageTask {
  const state = String(native['state'] ?? native['status'] ?? native['lifecycle']);
  if (!Object.hasOwn(STATES, state))
    throw new CommandError('invalid_transition', 'unknown native state');
  const task: MessageTask = {
    taskId: row.task_id,
    contextId: row.context_id,
    state: STATES[state]!,
    version: Number(version ?? native['version'] ?? 1),
    nativeWorkId: row.processing_id ?? row.run_id,
  };
  if (typeof native['reasonCode'] === 'string') task.reason = native['reasonCode'];
  if (projector) task.result = projector(native);
  else if (native['resultArtifactId'] || native['awaitedActionId'])
    task.result = {
      ...(native['resultArtifactId'] ? { artifactId: native['resultArtifactId'] } : {}),
      ...(native['awaitedActionId'] ? { reviewActionId: native['awaitedActionId'] } : {}),
    };
  return task;
}
export async function project(
  db: SqlClient,
  row: Binding,
  identity: RequestIdentity,
  projector?: (native: Readonly<Record<string, unknown>>) => unknown,
): Promise<MessageTask> {
  const version =
    row.task_version ??
    (
      await queryOne<{ count: string }>(
        db,
        'SELECT core.message_task_version($1,$2::uuid)::text AS count',
        [row['recipient_id'], row.task_id],
      )
    )?.count;
  return asPrincipal(db, identity, row.admission_principal_id, async () =>
    projectTask(row, version, await readNative(db, row), projector),
  );
}
