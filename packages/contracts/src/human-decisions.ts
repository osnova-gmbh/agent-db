import type { AgentDbId } from './ids.js';
import { asRecord, rejectCallerIdentity, requireInteger, requireString, SHA256 } from './parse.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const OPERATION = /^[a-z][a-z0-9._-]{1,127}$/;
const ISO_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function exactKeys(record: Record<string, unknown>, keys: readonly string[]): void {
  if (Object.keys(record).some((key) => !keys.includes(key))) throw new Error('validation_failed');
}

function uuid(record: Record<string, unknown>, key: string): AgentDbId {
  const value = requireString(record, key);
  if (!UUID.test(value)) throw new Error('validation_failed');
  return value;
}

function sha(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value;
}

export interface RequestHumanDecisionRequest {
  generation: number;
  operationId: string;
  payloadSha256: string;
  authorizedDeciderId: AgentDbId;
  expiresAt: string;
}

export function parseRequestHumanDecisionRequest(value: unknown): RequestHumanDecisionRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  exactKeys(record, [
    'generation',
    'operationId',
    'payloadSha256',
    'authorizedDeciderId',
    'expiresAt',
  ]);
  const operationId = requireString(record, 'operationId');
  if (!OPERATION.test(operationId)) throw new Error('validation_failed');
  const expiresAt = requireString(record, 'expiresAt');
  if (
    expiresAt.length > 40 ||
    !ISO_DATE_TIME.test(expiresAt) ||
    !Number.isFinite(Date.parse(expiresAt))
  ) {
    throw new Error('validation_failed');
  }
  return {
    generation: requireInteger(record, 'generation'),
    operationId,
    payloadSha256: sha(record, 'payloadSha256'),
    authorizedDeciderId: uuid(record, 'authorizedDeciderId'),
    expiresAt,
  };
}

export interface DecideHumanRequest {
  decision: 'approve' | 'reject';
  operationId: string;
  payloadSha256: string;
  agentVersionId: AgentDbId;
  packagePinsSha256: string;
}

export function parseDecideHumanRequest(value: unknown): DecideHumanRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  exactKeys(record, [
    'decision',
    'operationId',
    'payloadSha256',
    'agentVersionId',
    'packagePinsSha256',
  ]);
  const decision = requireString(record, 'decision');
  const operationId = requireString(record, 'operationId');
  if ((decision !== 'approve' && decision !== 'reject') || !OPERATION.test(operationId)) {
    throw new Error('validation_failed');
  }
  return {
    decision,
    operationId,
    payloadSha256: sha(record, 'payloadSha256'),
    agentVersionId: uuid(record, 'agentVersionId'),
    packagePinsSha256: sha(record, 'packagePinsSha256'),
  };
}
