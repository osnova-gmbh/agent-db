import {
  AGENTDB_ID,
  CASE_LIFECYCLE_TRANSITION,
  ISO_TIMESTAMP,
  NON_EMPTY_STRING,
  PARTICIPANT_ROLE,
  SHA256_SCHEMA,
  TASK_LIFECYCLE,
  VERSION_INT,
  WAIT_KIND,
} from './primitives.js';
import type { ContractSchemaRegistry } from './types.js';
import { responseObject, strictRequest, strictRequestOptional } from './types.js';

export const CASES_SCHEMAS: ContractSchemaRegistry = {
  CreateCaseRequest: strictRequest({ title: NON_EMPTY_STRING(256) }, ['title']),
  TransitionCaseRequest: strictRequest(
    {
      expectedVersion: VERSION_INT,
      lifecycle: CASE_LIFECYCLE_TRANSITION,
    },
    ['expectedVersion', 'lifecycle'],
  ),
  ExpectedVersionRequest: strictRequest({ expectedVersion: VERSION_INT }, ['expectedVersion']),
  MutateParticipantRequest: strictRequestOptional(
    {
      principalId: AGENTDB_ID,
      role: PARTICIPANT_ROLE,
      remove: { type: 'boolean' },
    },
    ['principalId'],
  ),
  CreateTaskRequest: strictRequestOptional(
    {
      title: NON_EMPTY_STRING(256),
      required: { type: 'boolean' },
    },
    ['title'],
  ),
  TransitionTaskRequest: strictRequest(
    {
      expectedVersion: VERSION_INT,
      lifecycle: TASK_LIFECYCLE,
    },
    ['expectedVersion', 'lifecycle'],
  ),
  AssignTaskRequest: strictRequest({ principalId: AGENTDB_ID }, ['principalId']),
  AddTaskDependencyRequest: strictRequest(
    {
      predecessorTaskId: AGENTDB_ID,
      condition: { type: 'string', enum: ['completed', 'terminal'] },
    },
    ['predecessorTaskId'],
  ),
  CreateWaitRequest: strictRequest(
    {
      kind: WAIT_KIND,
      dueAt: ISO_TIMESTAMP,
      mandatory: { type: 'boolean' },
      taskId: AGENTDB_ID,
    },
    ['kind'],
  ),
  RequestAttentionRequest: strictRequest({ reason: NON_EMPTY_STRING(512) }, ['reason']),
  CaseResource: responseObject(
    {
      caseId: AGENTDB_ID,
      title: NON_EMPTY_STRING(256),
      lifecycle: {
        type: 'string',
        enum: ['open', 'waiting', 'completed', 'cancelled'],
      },
      completionPolicyVersion: VERSION_INT,
      outcome: { type: 'string', maxLength: 128 },
      priorOutcome: { type: 'string', maxLength: 128 },
      version: VERSION_INT,
    },
    ['caseId', 'title', 'lifecycle', 'version'],
  ),
  CaseGraphPage: responseObject(
    {
      caseId: AGENTDB_ID,
      case: { $ref: '#/components/schemas/CaseResource' },
      redactionPolicyVersion: VERSION_INT,
      nodes: {
        type: 'array',
        maxItems: 4096,
        items: responseObject(
          {
            nodeId: NON_EMPTY_STRING(160),
            kind: {
              type: 'string',
              enum: [
                'participant',
                'object',
                'intake',
                'task',
                'run',
                'wait',
                'action',
                'artifact',
              ],
            },
            refId: AGENTDB_ID,
            summary: NON_EMPTY_STRING(256),
            lifecycle: NON_EMPTY_STRING(64),
            classification: {
              type: 'string',
              enum: ['public', 'internal', 'confidential', 'restricted'],
            },
            version: VERSION_INT,
          },
          ['nodeId', 'kind', 'refId', 'summary'],
        ),
      },
      edges: {
        type: 'array',
        maxItems: 4096,
        items: responseObject(
          {
            edgeId: NON_EMPTY_STRING(160),
            fromNodeId: NON_EMPTY_STRING(160),
            toNodeId: NON_EMPTY_STRING(160),
            kind: NON_EMPTY_STRING(64),
          },
          ['edgeId', 'fromNodeId', 'toNodeId', 'kind'],
        ),
      },
      after: NON_EMPTY_STRING(512),
      edgeAfter: NON_EMPTY_STRING(512),
    },
    ['caseId', 'case', 'redactionPolicyVersion', 'nodes', 'edges'],
  ),
  ParticipantResource: responseObject(
    {
      participantId: AGENTDB_ID,
      caseId: AGENTDB_ID,
      principalId: AGENTDB_ID,
      role: PARTICIPANT_ROLE,
      removed: { type: 'boolean' },
    },
    ['caseId', 'principalId'],
  ),
  TaskResource: responseObject(
    {
      taskId: AGENTDB_ID,
      caseId: AGENTDB_ID,
      title: NON_EMPTY_STRING(256),
      required: { type: 'boolean' },
      lifecycle: TASK_LIFECYCLE,
      version: VERSION_INT,
    },
    ['taskId', 'caseId', 'title', 'lifecycle', 'version'],
  ),
  ResumedTaskResource: responseObject(
    {
      taskId: AGENTDB_ID,
      caseId: AGENTDB_ID,
      runId: AGENTDB_ID,
      workItemId: AGENTDB_ID,
      dispatchId: AGENTDB_ID,
      checkpointId: AGENTDB_ID,
      priorExecutionId: AGENTDB_ID,
      parentShape: { type: 'string', enum: ['task', 'run_plus_task'] },
      rootWorkItemId: AGENTDB_ID,
      supersedesWorkItemId: AGENTDB_ID,
      manifestId: AGENTDB_ID,
      snapshotId: AGENTDB_ID,
      contextSha256: SHA256_SCHEMA,
    },
    [
      'taskId',
      'caseId',
      'workItemId',
      'dispatchId',
      'checkpointId',
      'priorExecutionId',
      'parentShape',
      'rootWorkItemId',
      'supersedesWorkItemId',
    ],
  ),
  WaitResource: responseObject(
    {
      waitId: AGENTDB_ID,
      caseId: AGENTDB_ID,
      kind: WAIT_KIND,
      dueAt: ISO_TIMESTAMP,
      mandatory: { type: 'boolean' },
      lifecycle: {
        type: 'string',
        enum: ['pending', 'satisfied', 'expired', 'cancelled'],
      },
      version: VERSION_INT,
    },
    ['waitId', 'caseId', 'kind', 'lifecycle'],
  ),
  AttentionResource: responseObject(
    {
      attentionId: AGENTDB_ID,
      caseId: AGENTDB_ID,
      reason: NON_EMPTY_STRING(512),
      lifecycle: { type: 'string', enum: ['open', 'resolved'] },
      version: VERSION_INT,
    },
    ['attentionId', 'caseId', 'reason', 'lifecycle'],
  ),
};
