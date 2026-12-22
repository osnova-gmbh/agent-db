import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';
import { withContractWorkItemIds } from './work-item-ids.js';

/**
 * The task as TaskResource describes it. The CASE expression is core.task_api_lifecycle,
 * which agentdb_api may not execute.
 */
const TASK_RESOURCE_SQL = `SELECT task_id AS "taskId", case_id AS "caseId", title, required,
    CASE lifecycle WHEN 'pending' THEN 'blocked' WHEN 'running' THEN 'in_progress'
      WHEN 'succeeded' THEN 'completed' ELSE lifecycle END AS lifecycle, version::int AS version
  FROM core.tasks WHERE tenant_id = core.current_tenant_id() AND task_id = $1::uuid`;

/**
 * TaskResource answers with the task. core.cmd_transition_task leaves out its title, and
 * core.cmd_assign_task and core.cmd_add_task_dependency answer with the assignment or the
 * dependency they recorded. The task row, read after the command in the same transaction,
 * fills in the missing task fields. Every key of the command's body, and of the replay
 * core.finish_idempotency stored, is kept as it is. The title never changes, so a replayed
 * transition still matches its first answer; a replayed assignment or dependency carries
 * the task's current lifecycle and version.
 */
async function asTaskResource(
  client: SqlClient,
  taskId: string,
  body: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const task = await queryOne<Record<string, unknown>>(client, TASK_RESOURCE_SQL, [taskId]);
  return task ? { ...task, ...body } : body;
}

export async function createTask(
  client: SqlClient,
  input: {
    caseId: string;
    title: string;
    required?: boolean;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_create_task: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_create_task($1::uuid, $2::uuid, $3, $4, $5, $6)`,
    [
      randomUUID(),
      input.caseId,
      input.title,
      input.required ?? true,
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return row?.cmd_create_task ?? {};
}

export async function transitionTask(
  client: SqlClient,
  input: {
    taskId: string;
    expectedVersion: number;
    lifecycle: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_transition_task: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_transition_task($1::uuid, $2, $3, $4, $5)`,
    [input.taskId, input.expectedVersion, input.lifecycle, input.idempotencyKey, input.requestHash],
  );
  return asTaskResource(client, input.taskId, row?.cmd_transition_task ?? {});
}

export async function assignTask(
  client: SqlClient,
  input: {
    taskId: string;
    principalId: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_assign_task: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_assign_task($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
    [randomUUID(), input.taskId, input.principalId, input.idempotencyKey, input.requestHash],
  );
  return asTaskResource(client, input.taskId, row?.cmd_assign_task ?? {});
}

export async function addTaskDependency(
  client: SqlClient,
  input: {
    taskId: string;
    predecessorTaskId: string;
    condition?: string;
    idempotencyKey: string;
    requestHash: Buffer;
  },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_add_task_dependency: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_add_task_dependency($1::uuid, $2::uuid, $3::uuid, $4, $5, $6)`,
    [
      randomUUID(),
      input.taskId,
      input.predecessorTaskId,
      input.condition ?? 'terminal',
      input.idempotencyKey,
      input.requestHash,
    ],
  );
  return asTaskResource(client, input.taskId, row?.cmd_add_task_dependency ?? {});
}

/**
 * Resumes a task's parked leaf (core.cmd_resume_task). The command names the new queue row
 * `itemId`, its root `rootItemId` and the parked row `supersedesItemId`;
 * ResumedTaskResource requires `workItemId`, `dispatchId`, `rootWorkItemId` and
 * `supersedesWorkItemId`.
 */
export async function resumeTask(
  client: SqlClient,
  input: { taskId: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_resume_task: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_resume_task($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
    [randomUUID(), randomUUID(), input.taskId, input.idempotencyKey, input.requestHash],
  );
  return withContractWorkItemIds(row?.cmd_resume_task ?? {});
}
