import { parseInputAttachments, type InputAttachment } from './binary-artifacts.js';
import { parseModelSpendCap, type ModelSpendCap } from './model-spend.js';
import type { AgentDbId } from './ids.js';
import { createHash } from 'node:crypto';
import { assertExactKeys, requireUuid } from './event-parse-primitives.js';
import {
  SHA256,
  asRecord,
  optionalString,
  rejectCallerIdentity,
  requireInteger,
  requireString,
} from './parse.js';

export interface AcceptQueryRequest {
  installationId?: AgentDbId;
  caseId?: AgentDbId;
  taskId?: AgentDbId;
  input: { text?: string; sha256?: string };
  inputAttachments?: InputAttachment[];
  modelSpend?: ModelSpendCap;
}

export interface CancelRunRequest {
  expectedVersion: number;
}

export interface GrantRunAccessRequest {
  principalId: AgentDbId;
  permissions: Array<'run.read' | 'run.events' | 'run.result' | 'run.cancel' | 'run.grant'>;
}

export interface ClaimWorkRequest {
  poolId?: AgentDbId;
}

export interface WorkerAttemptRequest {
  generation: number;
}

export interface FailAttemptRequest extends WorkerAttemptRequest {
  retryable?: boolean;
}

export interface ParkAttemptRequest {
  generation: number;
  checkpointId: AgentDbId;
}

export interface CompleteAttemptRequest {
  generation: number;
  resultSha256: string;
}

export interface StartExecutionRequest {
  generation: number;
}

export interface EvidenceRequest {
  generation: number;
  sha256: string;
}

export interface FinishExecutionRequest {
  generation: number;
  lifecycle: 'succeeded' | 'failed' | 'interrupted';
}

const RUN_PERMS = new Set(['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant']);

const QUERY_INPUT_KEYS = ['text', 'sha256'] as const;
const ACCEPT_QUERY_KEYS = [
  'installationId',
  'caseId',
  'taskId',
  'input',
  'inputAttachments',
  'modelSpend',
] as const;

function parseQueryInputBody(value: unknown): { text?: string; sha256?: string } {
  const body = asRecord(value);
  assertExactKeys(body, QUERY_INPUT_KEYS);
  const parsed: { text?: string; sha256?: string } = {};
  if ('text' in body) {
    const text = body['text'];
    if (typeof text !== 'string') throw new Error('validation_failed');
    if (text === '') throw new Error('validation_failed');
    if (text.length > 65536) throw new Error('validation_failed');
    parsed.text = text;
  }
  if ('sha256' in body) {
    const sha256 = body['sha256'];
    if (typeof sha256 !== 'string') throw new Error('validation_failed');
    if (!SHA256.test(sha256)) throw new Error('validation_failed');
    parsed.sha256 = sha256;
  }
  if (parsed.text === undefined && parsed.sha256 === undefined) {
    throw new Error('validation_failed');
  }
  if (parsed.text !== undefined && parsed.sha256 !== undefined) {
    const digest = createHash('sha256').update(parsed.text, 'utf8').digest('hex');
    if (digest !== parsed.sha256) throw new Error('validation_failed');
  }
  return parsed;
}

export function parseAcceptQueryRequest(value: unknown): AcceptQueryRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  assertExactKeys(record, ACCEPT_QUERY_KEYS);
  const request: AcceptQueryRequest = {
    input: parseQueryInputBody(record['input']),
  };
  if ('inputAttachments' in record)
    request.inputAttachments = parseInputAttachments(record['inputAttachments']);
  if ('modelSpend' in record) {
    request.modelSpend = parseModelSpendCap(record['modelSpend']);
  }
  const installationId = optionalString(record, 'installationId');
  const caseId = optionalString(record, 'caseId');
  const taskId = optionalString(record, 'taskId');
  if (installationId) request.installationId = installationId;
  if (caseId) request.caseId = caseId;
  if (taskId) request.taskId = taskId;
  return request;
}

export function parseCancelRunRequest(value: unknown): CancelRunRequest {
  return { expectedVersion: requireInteger(asRecord(value), 'expectedVersion') };
}

export function parseGrantRunAccessRequest(value: unknown): GrantRunAccessRequest {
  const record = asRecord(value);
  if ('tenantId' in record) throw new Error('tenant_scope_violation');
  const permissions = record['permissions'];
  if (!Array.isArray(permissions) || permissions.length === 0) {
    throw new Error('validation_failed');
  }
  const parsed: GrantRunAccessRequest['permissions'] = [];
  for (const item of permissions) {
    if (typeof item !== 'string' || !RUN_PERMS.has(item)) throw new Error('validation_failed');
    parsed.push(item as GrantRunAccessRequest['permissions'][number]);
  }
  return { principalId: requireString(record, 'principalId'), permissions: parsed };
}

export function parseClaimWorkRequest(value: unknown): ClaimWorkRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  assertExactKeys(record, ['poolId']);
  return 'poolId' in record ? { poolId: requireUuid(record, 'poolId').toLowerCase() } : {};
}

export function parseWorkerAttemptRequest(value: unknown): WorkerAttemptRequest {
  return { generation: requireInteger(asRecord(value), 'generation') };
}

export function parseFailAttemptRequest(value: unknown): FailAttemptRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  assertExactKeys(record, ['generation', 'retryable']);
  const generation = requireInteger(record, 'generation');
  if (generation < 1) throw new Error('validation_failed');
  if (!('retryable' in record)) return { generation };
  if (typeof record['retryable'] !== 'boolean') throw new Error('validation_failed');
  return { generation, retryable: record['retryable'] };
}

export function parseParkAttemptRequest(value: unknown): ParkAttemptRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  assertExactKeys(record, ['generation', 'checkpointId']);
  return {
    generation: requireInteger(record, 'generation'),
    checkpointId: requireUuid(record, 'checkpointId'),
  };
}

export function parseCompleteAttemptRequest(value: unknown): CompleteAttemptRequest {
  const record = asRecord(value);
  assertExactKeys(record, ['generation', 'resultSha256']);
  const resultSha256 = requireString(record, 'resultSha256').toLowerCase();
  if (!SHA256.test(resultSha256)) throw new Error('validation_failed');
  return { generation: requireInteger(record, 'generation'), resultSha256 };
}

export function parseEvidenceRequest(value: unknown): EvidenceRequest {
  const record = asRecord(value);
  const sha256 = requireString(record, 'sha256').toLowerCase();
  if (!SHA256.test(sha256)) throw new Error('validation_failed');
  return { generation: requireInteger(record, 'generation'), sha256 };
}

export function parseFinishExecutionRequest(value: unknown): FinishExecutionRequest {
  const record = asRecord(value);
  const lifecycle = requireString(record, 'lifecycle');
  if (lifecycle !== 'succeeded' && lifecycle !== 'failed' && lifecycle !== 'interrupted') {
    throw new Error('validation_failed');
  }
  return { generation: requireInteger(record, 'generation'), lifecycle };
}
