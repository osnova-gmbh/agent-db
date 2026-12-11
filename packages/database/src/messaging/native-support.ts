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
export async function find(
  db: SqlClient,
  recipient: string,
  messageId: string,
): Promise<Binding | undefined> {
  return queryOne<Binding>(
    db,
    'SELECT * FROM core.message_bindings WHERE recipient_id=$1 AND message_id=$2',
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
    'SELECT * FROM core.message_bindings WHERE recipient_id=$1 AND task_id=$2::uuid ORDER BY created_at DESC,message_id DESC LIMIT 1',
    [recipient, taskId],
  );
  if (!row) throw new CommandError('not_found', 'message task');
  return row;
}
export async function project(
  db: SqlClient,
  row: Binding,
  identity: RequestIdentity,
  projector?: (native: Readonly<Record<string, unknown>>) => unknown,
): Promise<MessageTask> {
  const count = await queryOne<{ count: string }>(
    db,
    'SELECT core.message_task_version($1,$2::uuid)::text AS count',
    [row['recipient_id'], row.task_id],
  );
  return asPrincipal(db, identity, row.admission_principal_id, async () => {
    const port = createQueryPort(db);
    const native = (await port.execute({
      name: row.processing_id ? 'processing.get' : 'runs.get',
      input: row.processing_id ? { processingId: row.processing_id } : { runId: row.run_id },
    })) as Record<string, unknown>;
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
      version: Number(count?.count ?? native['version'] ?? 1),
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
