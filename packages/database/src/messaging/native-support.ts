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
export async function authorize(db: SqlClient, recipient: string, action: string): Promise<void> {
  await queryOne(db, 'SELECT core.require_message_capability($1,$2)', [recipient, action]);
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
  return asPrincipal(db, identity, row.admission_principal_id, async () => {
    const native = row.processing_id
      ? ((await createQueryPort(db).execute({
          name: 'processing.get',
          input: { processingId: row.processing_id },
        })) as Record<string, unknown>)
      : await nativeRun(db, row.run_id);
    const state = String(native['state'] ?? native['status'] ?? native['lifecycle']);
    const states: Record<string, MessageTask['state']> = {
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
    if (!states[state]) throw new CommandError('invalid_transition', 'unknown native state');
    const task: MessageTask = {
      taskId: row.task_id,
      contextId: row.context_id,
      state: states[state]!,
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
  });
}
