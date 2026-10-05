import type { AgentDbId } from './ids.js';
import { parseInputAttachments, type InputAttachment } from './binary-artifacts.js';
import {
  asRecord,
  optionalString,
  rejectCallerIdentity,
  requireInteger,
  requireNonNegativeInteger,
  requireString,
  SHA256,
} from './parse.js';

const CLASSES = new Set(['public', 'internal', 'confidential', 'restricted']);
const AUTHORITY = new Set([
  'typed_state',
  'command_guards',
  'user_request',
  'evidence',
  'preferences',
  'summaries',
]);

export interface AllocateArtifactUploadRequest {
  mediaType: string;
  classification: string;
  sha256?: string;
  byteLength?: number;
}

export interface FinalizeArtifactUploadRequest {
  sha256: string;
  byteLength: number;
}

export interface CreateContextItemRequest {
  authorityClass: string;
  provenance: string;
  classification: string;
  purpose?: string;
  slot?: string;
  content?: string;
  artifactId?: AgentDbId;
  itemId?: AgentDbId;
}

export interface CreateContextManifestRequest {
  caseId?: AgentDbId;
  maxClassification: string;
  purpose?: string;
  budgetBytes?: number;
  budgetItems?: number;
  budgetTokens?: number;
  itemIds?: AgentDbId[];
}

export interface PrepareActionRequest {
  provider: string;
  credentialAccount: string;
  operation: string;
  idempotencyKey: string;
  inputSha256: string;
  inputArtifactId?: AgentDbId;
  inputAttachments?: InputAttachment[];
  caseId?: AgentDbId;
}

export interface ProviderCallbackRequest {
  credentialAccount: string;
  operation: string;
  idempotencyKey: string;
  deliveryId: string;
  result: 'succeeded' | 'failed';
}

export interface WorkerPrepareActionRequest extends PrepareActionRequest {
  generation: number;
  governanceSnapshotId?: string;
  governanceFacts?: Record<string, unknown>;
  evidenceArtifactId?: string;
  evidenceSha256?: string;
}

function requireClass(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key);
  if (!CLASSES.has(value)) throw new Error('validation_failed');
  return value;
}

function requireSha(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value;
}

export function parseAllocateArtifactUploadRequest(value: unknown): AllocateArtifactUploadRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const request: AllocateArtifactUploadRequest = {
    mediaType: requireString(record, 'mediaType'),
    classification: requireClass(record, 'classification'),
  };
  const sha256 = optionalString(record, 'sha256');
  if (sha256) {
    if (!SHA256.test(sha256)) throw new Error('validation_failed');
    request.sha256 = sha256;
  }
  if (typeof record['byteLength'] === 'number' && Number.isInteger(record['byteLength'])) {
    request.byteLength = record['byteLength'] as number;
  }
  return request;
}

export function parseFinalizeArtifactUploadRequest(value: unknown): FinalizeArtifactUploadRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  return {
    sha256: requireSha(record, 'sha256'),
    byteLength: requireNonNegativeInteger(record, 'byteLength'),
  };
}

export function parseCreateContextItemRequest(value: unknown): CreateContextItemRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const authorityClass = requireString(record, 'authorityClass');
  if (!AUTHORITY.has(authorityClass)) throw new Error('validation_failed');
  const request: CreateContextItemRequest = {
    authorityClass,
    provenance: requireString(record, 'provenance'),
    classification: requireClass(record, 'classification'),
  };
  const purpose = optionalString(record, 'purpose');
  const slot = optionalString(record, 'slot');
  const content = optionalString(record, 'content');
  const artifactId = optionalString(record, 'artifactId');
  const itemId = optionalString(record, 'itemId');
  if (purpose) request.purpose = purpose;
  if (slot) request.slot = slot;
  if (content) request.content = content;
  if (artifactId) request.artifactId = artifactId;
  if (itemId) request.itemId = itemId;
  return request;
}

export function parseCreateContextManifestRequest(value: unknown): CreateContextManifestRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const request: CreateContextManifestRequest = {
    maxClassification: requireClass(record, 'maxClassification'),
  };
  const caseId = optionalString(record, 'caseId');
  const purpose = optionalString(record, 'purpose');
  if (caseId) request.caseId = caseId;
  if (purpose) request.purpose = purpose;
  if (typeof record['budgetBytes'] === 'number')
    request.budgetBytes = record['budgetBytes'] as number;
  if (typeof record['budgetItems'] === 'number')
    request.budgetItems = record['budgetItems'] as number;
  if (typeof record['budgetTokens'] === 'number')
    request.budgetTokens = record['budgetTokens'] as number;
  if (Array.isArray(record['itemIds'])) {
    request.itemIds = record['itemIds'].filter((id): id is string => typeof id === 'string');
  }
  return request;
}

export function parsePrepareActionRequest(value: unknown): PrepareActionRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  const request: PrepareActionRequest = {
    provider: requireString(record, 'provider'),
    credentialAccount: requireString(record, 'credentialAccount'),
    operation: requireString(record, 'operation'),
    idempotencyKey: requireString(record, 'idempotencyKey'),
    inputSha256: requireSha(record, 'inputSha256'),
  };
  const caseId = optionalString(record, 'caseId');
  if (caseId) request.caseId = caseId;
  const inputArtifactId = optionalString(record, 'inputArtifactId');
  if (inputArtifactId) request.inputArtifactId = inputArtifactId;
  const inputAttachments = parseInputAttachments(record['inputAttachments']);
  if (inputAttachments !== undefined) request.inputAttachments = inputAttachments;
  return request;
}

export function parseProviderCallbackRequest(value: unknown): ProviderCallbackRequest {
  const record = asRecord(value);
  const result = requireString(record, 'result');
  if (result !== 'succeeded' && result !== 'failed') throw new Error('validation_failed');
  return {
    credentialAccount: requireString(record, 'credentialAccount'),
    operation: requireString(record, 'operation'),
    idempotencyKey: requireString(record, 'idempotencyKey'),
    deliveryId: requireString(record, 'deliveryId'),
    result,
  };
}

export function parseWorkerPrepareActionRequest(value: unknown): WorkerPrepareActionRequest {
  const record = asRecord(value);
  if (record['governanceSnapshotId'] !== undefined) {
    const allowed = new Set([
      'provider',
      'credentialAccount',
      'operation',
      'idempotencyKey',
      'inputSha256',
      'caseId',
      'inputArtifactId',
      'inputAttachments',
      'generation',
      'governanceSnapshotId',
      'governanceFacts',
      'evidenceArtifactId',
      'evidenceSha256',
    ]);
    if (Object.keys(record).some((key) => !allowed.has(key))) throw new Error('validation_failed');
  }
  return {
    ...parsePrepareActionRequest(value),
    generation: requireInteger(asRecord(value), 'generation'),
    ...(record['governanceSnapshotId'] === undefined
      ? {}
      : {
          governanceSnapshotId: requireString(record, 'governanceSnapshotId'),
          governanceFacts: asRecord(record['governanceFacts']),
          evidenceArtifactId: requireString(record, 'evidenceArtifactId'),
          evidenceSha256: requireSha(record, 'evidenceSha256'),
        }),
  };
}
