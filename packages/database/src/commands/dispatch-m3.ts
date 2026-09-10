import {
  cancelCase,
  completeCase,
  createCase,
  mutateParticipant,
  reopenCase,
  transitionCase,
} from './cases.js';
import { addTaskDependency, assignTask, createTask, resumeTask, transitionTask } from './tasks.js';
import {
  createCheckpoint,
  createWait,
  finishWait,
  requestAttention,
  resolveAttention,
} from './waits.js';
import type { SqlClient } from '../sql.js';

function text(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw new Error('validation_failed');
  return value;
}

function optionalText(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' ? value : undefined;
}

export function dispatchM3Command(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  idempotencyKey: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  switch (name) {
    case 'cases.create':
      return createCase(client, { title: text(input, 'title'), idempotencyKey, requestHash: hash });
    case 'cases.transition':
      return transitionCase(client, {
        caseId: text(input, 'caseId'),
        expectedVersion: Number(input['expectedVersion']),
        lifecycle: text(input, 'lifecycle'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'cases.complete':
      return completeCase(client, {
        caseId: text(input, 'caseId'),
        expectedVersion: Number(input['expectedVersion']),
        idempotencyKey,
        requestHash: hash,
      });
    case 'cases.cancel':
      return cancelCase(client, {
        caseId: text(input, 'caseId'),
        expectedVersion: Number(input['expectedVersion']),
        idempotencyKey,
        requestHash: hash,
      });
    case 'cases.reopen':
      return reopenCase(client, {
        caseId: text(input, 'caseId'),
        expectedVersion: Number(input['expectedVersion']),
        idempotencyKey,
        requestHash: hash,
      });
    case 'cases.participants': {
      const participant: {
        caseId: string;
        principalId: string;
        idempotencyKey: string;
        requestHash: Buffer;
        role?: string;
        remove?: boolean;
      } = {
        caseId: text(input, 'caseId'),
        principalId: text(input, 'principalId'),
        idempotencyKey,
        requestHash: hash,
      };
      const role = optionalText(input, 'role');
      if (role) participant.role = role;
      if (input['remove'] === true) participant.remove = true;
      return mutateParticipant(client, participant);
    }
    case 'tasks.create':
      return createTask(client, {
        caseId: text(input, 'caseId'),
        title: text(input, 'title'),
        required: input['required'] === false ? false : true,
        idempotencyKey,
        requestHash: hash,
      });
    case 'tasks.transition':
      return transitionTask(client, {
        taskId: text(input, 'taskId'),
        expectedVersion: Number(input['expectedVersion']),
        lifecycle: text(input, 'lifecycle'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'tasks.assign':
      return assignTask(client, {
        taskId: text(input, 'taskId'),
        principalId: text(input, 'principalId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'tasks.depend': {
      const dependency: {
        taskId: string;
        predecessorTaskId: string;
        condition?: string;
        idempotencyKey: string;
        requestHash: Buffer;
      } = {
        taskId: text(input, 'taskId'),
        predecessorTaskId: text(input, 'predecessorTaskId'),
        idempotencyKey,
        requestHash: hash,
      };
      const condition = optionalText(input, 'condition');
      if (condition) dependency.condition = condition;
      return addTaskDependency(client, dependency);
    }
    case 'tasks.resume':
      return resumeTask(client, {
        taskId: text(input, 'taskId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'waits.create': {
      const wait: {
        caseId: string;
        kind: string;
        idempotencyKey: string;
        requestHash: Buffer;
        dueAt?: string;
        mandatory?: boolean;
        taskId?: string;
      } = {
        caseId: text(input, 'caseId'),
        kind: text(input, 'kind'),
        idempotencyKey,
        requestHash: hash,
      };
      const dueAt = optionalText(input, 'dueAt');
      const taskId = optionalText(input, 'taskId');
      if (dueAt) wait.dueAt = dueAt;
      if (taskId) wait.taskId = taskId;
      if (typeof input['mandatory'] === 'boolean') wait.mandatory = input['mandatory'];
      return createWait(client, wait);
    }
    case 'waits.satisfy':
      return finishWait(client, {
        waitId: text(input, 'waitId'),
        lifecycle: 'satisfied',
        idempotencyKey,
        requestHash: hash,
      });
    case 'waits.cancel':
      return finishWait(client, {
        waitId: text(input, 'waitId'),
        lifecycle: 'cancelled',
        idempotencyKey,
        requestHash: hash,
      });
    case 'attention.request':
      return requestAttention(client, {
        caseId: text(input, 'caseId'),
        reason: text(input, 'reason'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'attention.resolve':
      return resolveAttention(client, {
        attentionId: text(input, 'attentionId'),
        idempotencyKey,
        requestHash: hash,
      });
    case 'worker.checkpoint':
      return createCheckpoint(client, {
        executionId: text(input, 'executionId'),
        generation: Number(input['generation']),
        payload: input['payload'] as Record<string, unknown>,
      });
    default:
      return undefined;
  }
}
