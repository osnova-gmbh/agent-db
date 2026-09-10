import { randomUUID } from 'node:crypto';
import { queryOne, type SqlClient } from '../sql.js';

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
  return row?.cmd_transition_task ?? {};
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
  return row?.cmd_assign_task ?? {};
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
  return row?.cmd_add_task_dependency ?? {};
}

export async function resumeTask(
  client: SqlClient,
  input: { taskId: string; idempotencyKey: string; requestHash: Buffer },
): Promise<Record<string, unknown>> {
  const row = await queryOne<{ cmd_resume_task: Record<string, unknown> }>(
    client,
    `SELECT core.cmd_resume_task($1::uuid, $2::uuid, $3::uuid, $4, $5)`,
    [randomUUID(), randomUUID(), input.taskId, input.idempotencyKey, input.requestHash],
  );
  return row?.cmd_resume_task ?? {};
}
