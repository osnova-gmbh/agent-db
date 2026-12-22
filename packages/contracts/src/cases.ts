import type { AgentDbId } from './ids.js';
import {
  asRecord,
  optionalString,
  rejectCallerIdentity,
  requireInteger,
  requireString,
} from './parse.js';

export interface CreateCaseRequest {
  title: string;
}

export interface TransitionCaseRequest {
  expectedVersion: number;
  lifecycle: 'open' | 'waiting';
}

export interface ExpectedVersionRequest {
  expectedVersion: number;
}

export interface MutateParticipantRequest {
  principalId: AgentDbId;
  role?: 'owner' | 'member' | 'completer';
  remove?: boolean;
}

export interface CreateTaskRequest {
  title: string;
  required?: boolean;
}

export interface TransitionTaskRequest {
  expectedVersion: number;
  lifecycle: 'blocked' | 'ready' | 'in_progress' | 'waiting' | 'completed' | 'failed' | 'cancelled';
}

export interface AssignTaskRequest {
  principalId: AgentDbId;
}

export interface AddTaskDependencyRequest {
  predecessorTaskId: AgentDbId;
  condition?: 'completed' | 'terminal';
}

export interface CreateWaitRequest {
  kind: 'time' | 'human' | 'api';
  dueAt?: string;
  mandatory?: boolean;
  taskId?: AgentDbId;
}

export interface RequestAttentionRequest {
  reason: string;
}

export interface CreateCheckpointRequest {
  generation: number;
  payload:
    | ({ format: 'agentdb.checkpoint.v1' } & Record<string, unknown>)
    | ({
        format: 'agentdb.checkpoint.v2';
        cursor: { kind: string; value: string };
        completedActions: readonly unknown[];
        pendingWaits: readonly unknown[];
        pendingActions: readonly unknown[];
        resumeFormat: 'agentdb.checkpoint.v2';
      } & Record<string, unknown>);
}

const PARTICIPANT_ROLES = new Set(['owner', 'member', 'completer']);
const TASK_LIFECYCLES = new Set([
  'blocked',
  'ready',
  'in_progress',
  'waiting',
  'completed',
  'failed',
  'cancelled',
]);

export function parseCreateCaseRequest(value: unknown): CreateCaseRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  return { title: requireString(record, 'title') };
}

export function parseTransitionCaseRequest(value: unknown): TransitionCaseRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const lifecycle = requireString(record, 'lifecycle');
  if (lifecycle !== 'open' && lifecycle !== 'waiting') throw new Error('validation_failed');
  return { expectedVersion: requireInteger(record, 'expectedVersion'), lifecycle };
}

export function parseExpectedVersionRequest(value: unknown): ExpectedVersionRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  return { expectedVersion: requireInteger(record, 'expectedVersion') };
}

// principalId names the target principal of these requests, not the caller.
export function parseMutateParticipantRequest(value: unknown): MutateParticipantRequest {
  const record = asRecord(value);
  if ('tenantId' in record) throw new Error('tenant_scope_violation');
  const request: MutateParticipantRequest = { principalId: requireString(record, 'principalId') };
  if (record['remove'] === true) request.remove = true;
  const role = optionalString(record, 'role');
  if (role !== undefined) {
    if (!PARTICIPANT_ROLES.has(role)) throw new Error('validation_failed');
    request.role = role as NonNullable<MutateParticipantRequest['role']>;
  }
  return request;
}

export function parseCreateTaskRequest(value: unknown): CreateTaskRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const request: CreateTaskRequest = { title: requireString(record, 'title') };
  if (typeof record['required'] === 'boolean') request.required = record['required'];
  return request;
}

export function parseTransitionTaskRequest(value: unknown): TransitionTaskRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const lifecycle = requireString(record, 'lifecycle');
  if (!TASK_LIFECYCLES.has(lifecycle)) throw new Error('validation_failed');
  return {
    expectedVersion: requireInteger(record, 'expectedVersion'),
    lifecycle: lifecycle as TransitionTaskRequest['lifecycle'],
  };
}

export function parseAssignTaskRequest(value: unknown): AssignTaskRequest {
  const record = asRecord(value);
  if ('tenantId' in record) throw new Error('tenant_scope_violation');
  return { principalId: requireString(record, 'principalId') };
}

export function parseAddTaskDependencyRequest(value: unknown): AddTaskDependencyRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const condition = optionalString(record, 'condition');
  if (condition !== undefined && condition !== 'completed' && condition !== 'terminal') {
    throw new Error('validation_failed');
  }
  return {
    predecessorTaskId: requireString(record, 'predecessorTaskId'),
    ...(condition ? { condition } : {}),
  };
}

export function parseCreateWaitRequest(value: unknown): CreateWaitRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const kind = requireString(record, 'kind');
  if (kind !== 'time' && kind !== 'human' && kind !== 'api') throw new Error('validation_failed');
  const request: CreateWaitRequest = { kind };
  const dueAt = optionalString(record, 'dueAt');
  const taskId = optionalString(record, 'taskId');
  if (dueAt) request.dueAt = dueAt;
  if (taskId) request.taskId = taskId;
  if (typeof record['mandatory'] === 'boolean') request.mandatory = record['mandatory'];
  return request;
}

export function parseRequestAttentionRequest(value: unknown): RequestAttentionRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  return { reason: requireString(record, 'reason') };
}

export function parseCreateCheckpointRequest(value: unknown): CreateCheckpointRequest {
  const record = asRecord(value);
  const payload = asRecord(record['payload']);
  const format = requireString(payload, 'format');
  const generation = requireInteger(record, 'generation');
  if (format === 'agentdb.checkpoint.v1') {
    return { generation, payload: { ...payload, format } };
  }
  if (format !== 'agentdb.checkpoint.v2') throw new Error('validation_failed');
  const cursor = asRecord(payload['cursor']);
  const cursorKind = requireString(cursor, 'kind');
  const cursorValue = requireString(cursor, 'value');
  const completedActions = payload['completedActions'];
  const pendingWaits = payload['pendingWaits'];
  const pendingActions = payload['pendingActions'];
  if (
    cursorKind.length > 128 ||
    cursorValue.length > 4096 ||
    !Array.isArray(completedActions) ||
    completedActions.length > 4096 ||
    !Array.isArray(pendingWaits) ||
    pendingWaits.length > 4096 ||
    !Array.isArray(pendingActions) ||
    pendingActions.length > 4096 ||
    payload['resumeFormat'] !== 'agentdb.checkpoint.v2'
  ) {
    throw new Error('validation_failed');
  }
  return {
    generation,
    payload: {
      ...payload,
      format,
      cursor: { kind: cursorKind, value: cursorValue },
      completedActions,
      pendingWaits,
      pendingActions,
      resumeFormat: 'agentdb.checkpoint.v2',
    },
  };
}
