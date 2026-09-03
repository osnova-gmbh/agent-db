import type { AgentDbId } from './ids.js';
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
  input?: { text?: string; sha256?: string };
}

export interface CancelRunRequest {
  expectedVersion: number;
}

export interface GrantRunAccessRequest {
  principalId: AgentDbId;
  permissions: Array<'run.read' | 'run.events' | 'run.result' | 'run.cancel' | 'run.grant'>;
}

export interface ClaimWorkRequest {
  dispatchId?: AgentDbId;
}

export interface WorkerAttemptRequest {
  generation: number;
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

export function parseAcceptQueryRequest(value: unknown): AcceptQueryRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  if (
    'deploymentId' in record ||
    'poolId' in record ||
    'queueName' in record ||
    'attemptId' in record ||
    'executionId' in record
  ) {
    throw new Error('validation_failed');
  }
  const request: AcceptQueryRequest = {};
  const installationId = optionalString(record, 'installationId');
  const caseId = optionalString(record, 'caseId');
  const taskId = optionalString(record, 'taskId');
  if (installationId) request.installationId = installationId;
  if (caseId) request.caseId = caseId;
  if (taskId) request.taskId = taskId;
  const input = record['input'];
  if (input !== undefined) {
    const body = asRecord(input);
    const parsed: { text?: string; sha256?: string } = {};
    const text = optionalString(body, 'text');
    const sha256 = optionalString(body, 'sha256');
    if (text) parsed.text = text;
    if (sha256) {
      if (!SHA256.test(sha256.toLowerCase())) throw new Error('validation_failed');
      parsed.sha256 = sha256.toLowerCase();
    }
    request.input = parsed;
  }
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
  const request: ClaimWorkRequest = {};
  const dispatchId = optionalString(record, 'dispatchId');
  if (dispatchId) request.dispatchId = dispatchId;
  return request;
}

export function parseWorkerAttemptRequest(value: unknown): WorkerAttemptRequest {
  return { generation: requireInteger(asRecord(value), 'generation') };
}

export function parseCompleteAttemptRequest(value: unknown): CompleteAttemptRequest {
  const record = asRecord(value);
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
