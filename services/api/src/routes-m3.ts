import {
  parseAddTaskDependencyRequest,
  parseAssignTaskRequest,
  parseCreateCaseRequest,
  parseCreateCheckpointRequest,
  parseCreateTaskRequest,
  parseCreateWaitRequest,
  parseExpectedVersionRequest,
  parseMutateParticipantRequest,
  parseRequestAttentionRequest,
  parseTransitionCaseRequest,
  parseTransitionTaskRequest,
} from '@agentdb/contracts';
import { HttpCommandError } from './errors.js';

const UUID = '[0-9a-f-]{36}';

function listQueryInput(listQuery?: {
  limit?: number;
  after?: string;
  purpose?: string;
}): Record<string, unknown> {
  const input: Record<string, unknown> = {};
  if (listQuery?.limit !== undefined) input['limit'] = listQuery.limit;
  if (listQuery?.after !== undefined) input['after'] = listQuery.after;
  if (listQuery?.purpose !== undefined) input['purpose'] = listQuery.purpose;
  return input;
}

type CommandFn = (
  name: string,
  input: object,
  status: number,
) => Promise<{ status: number; body: unknown }>;
type QueryFn = (
  name: string,
  input: Record<string, unknown>,
) => Promise<{ status: number; body: unknown }>;

export async function dispatchM3Http(
  method: string,
  path: string,
  idempotencyKey: string | undefined,
  body: unknown,
  command: CommandFn,
  query: QueryFn,
  listQuery?: { limit?: number; after?: string; purpose?: string },
): Promise<{ status: number; body: unknown } | undefined> {
  if (method === 'POST' && path === '/v1/cases') {
    return command('cases.create', parseCreateCaseRequest(body), 201);
  }
  const caseGet = new RegExp(`^/v1/cases/(${UUID})$`).exec(path);
  if (method === 'GET' && caseGet) return query('cases.get', { caseId: caseGet[1] });
  const timeline = new RegExp(`^/v1/cases/(${UUID})/timeline$`).exec(path);
  if (method === 'GET' && timeline) {
    return query('cases.timeline', { caseId: timeline[1], ...listQueryInput(listQuery) });
  }
  const transition = new RegExp(`^/v1/cases/(${UUID})/transitions$`).exec(path);
  if (method === 'POST' && transition) {
    return command(
      'cases.transition',
      { caseId: transition[1], ...parseTransitionCaseRequest(body) },
      200,
    );
  }
  const complete = new RegExp(`^/v1/cases/(${UUID})/complete$`).exec(path);
  if (method === 'POST' && complete) {
    return command(
      'cases.complete',
      { caseId: complete[1], ...parseExpectedVersionRequest(body) },
      200,
    );
  }
  const cancel = new RegExp(`^/v1/cases/(${UUID})/cancel$`).exec(path);
  if (method === 'POST' && cancel) {
    return command(
      'cases.cancel',
      { caseId: cancel[1], ...parseExpectedVersionRequest(body) },
      200,
    );
  }
  const reopen = new RegExp(`^/v1/cases/(${UUID})/reopen$`).exec(path);
  if (method === 'POST' && reopen) {
    return command(
      'cases.reopen',
      { caseId: reopen[1], ...parseExpectedVersionRequest(body) },
      200,
    );
  }
  const participants = new RegExp(`^/v1/cases/(${UUID})/participants$`).exec(path);
  if (method === 'POST' && participants) {
    return command(
      'cases.participants',
      { caseId: participants[1], ...parseMutateParticipantRequest(body) },
      201,
    );
  }
  const tasks = new RegExp(`^/v1/cases/(${UUID})/tasks$`).exec(path);
  if (method === 'POST' && tasks) {
    return command('tasks.create', { caseId: tasks[1], ...parseCreateTaskRequest(body) }, 201);
  }
  const taskTrans = new RegExp(`^/v1/tasks/(${UUID})/transitions$`).exec(path);
  if (method === 'POST' && taskTrans) {
    return command(
      'tasks.transition',
      { taskId: taskTrans[1], ...parseTransitionTaskRequest(body) },
      200,
    );
  }
  const taskTimeline = new RegExp(`^/v1/tasks/(${UUID})/timeline$`).exec(path);
  if (method === 'GET' && taskTimeline) {
    return query('tasks.timeline', {
      taskId: taskTimeline[1],
      ...listQueryInput(listQuery),
    });
  }
  const assign = new RegExp(`^/v1/tasks/(${UUID})/assignments$`).exec(path);
  if (method === 'POST' && assign) {
    return command('tasks.assign', { taskId: assign[1], ...parseAssignTaskRequest(body) }, 201);
  }
  const deps = new RegExp(`^/v1/tasks/(${UUID})/dependencies$`).exec(path);
  if (method === 'POST' && deps) {
    return command(
      'tasks.depend',
      { taskId: deps[1], ...parseAddTaskDependencyRequest(body) },
      201,
    );
  }
  const resume = new RegExp(`^/v1/tasks/(${UUID})/resume$`).exec(path);
  if (method === 'POST' && resume) {
    if (!idempotencyKey)
      throw new HttpCommandError('validation_failed', 'Idempotency-Key required');
    return command('tasks.resume', { taskId: resume[1] }, 200);
  }
  const waits = new RegExp(`^/v1/cases/(${UUID})/waits$`).exec(path);
  if (method === 'POST' && waits) {
    return command('waits.create', { caseId: waits[1], ...parseCreateWaitRequest(body) }, 201);
  }
  const satisfy = new RegExp(`^/v1/waits/(${UUID})/satisfy$`).exec(path);
  if (method === 'POST' && satisfy) return command('waits.satisfy', { waitId: satisfy[1] }, 200);
  const waitCancel = new RegExp(`^/v1/waits/(${UUID})/cancel$`).exec(path);
  if (method === 'POST' && waitCancel) {
    return command('waits.cancel', { waitId: waitCancel[1] }, 200);
  }
  const attention = new RegExp(`^/v1/cases/(${UUID})/attention$`).exec(path);
  if (method === 'POST' && attention) {
    return command(
      'attention.request',
      { caseId: attention[1], ...parseRequestAttentionRequest(body) },
      201,
    );
  }
  const resolve = new RegExp(`^/v1/attention/(${UUID})/resolve$`).exec(path);
  if (method === 'POST' && resolve) {
    return command('attention.resolve', { attentionId: resolve[1] }, 200);
  }
  const checkpoint = new RegExp(`^/v1/worker/executions/(${UUID})/checkpoints$`).exec(path);
  if (method === 'POST' && checkpoint) {
    return command(
      'worker.checkpoint',
      { executionId: checkpoint[1], ...parseCreateCheckpointRequest(body) },
      201,
    );
  }
  return undefined;
}
