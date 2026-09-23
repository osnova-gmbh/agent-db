import { parseInputAttachments, type InputAttachment } from './binary-artifacts.js';
import type { AgentDbId } from './ids.js';
import {
  asRecord,
  optionalString,
  rejectCallerIdentity,
  requireInteger,
  requireNonNegativeInteger,
  requireString,
  SHA256,
} from './parse.js';

export type IntakeClassification = 'public' | 'internal' | 'confidential' | 'restricted';
export type ResolutionDisposition = 'attach' | 'create' | 'reject' | 'unresolved';

export interface ArtifactCommitmentRequest {
  sha256: string;
  byteLength: number;
  mediaType: string;
  classification: IntakeClassification;
}

export interface AcceptCaseIntakeRequest {
  inboxId?: AgentDbId;
  source: string;
  externalEventId: string;
  artifactId: AgentDbId;
  artifact: ArtifactCommitmentRequest;
  sourceType: string;
  sourceMetadata?: Record<string, unknown>;
  fingerprint?: string;
}

export interface IntakeTransitionRequest {
  expectedVersion: number;
  reasonCode?: string;
}

export interface AdmitCaseIntakeTriageRequest {
  inputAttachments?: InputAttachment[];
  installationId?: AgentDbId;
}

interface ResolutionCandidateCommon {
  expectedVersion: number;
  resolverVersion: string;
  confidence?: number;
  evidenceRefs: string[];
}

export type RecordResolutionCandidateRequest = ResolutionCandidateCommon &
  (
    | { disposition: 'attach'; candidateCaseId: AgentDbId }
    | { disposition: 'create' | 'reject' | 'unresolved' }
  );

interface ResolutionRequestCommon {
  expectedVersion: number;
  candidateId: AgentDbId;
}

export type ResolveCaseIntakeRequest =
  | (ResolutionRequestCommon & {
      disposition: 'attach';
      caseId: AgentDbId;
    })
  | (ResolutionRequestCommon & {
      disposition: 'create';
      caseTitle: string;
      startTemplateKey?: undefined;
      startTemplateVersion?: undefined;
    })
  | (ResolutionRequestCommon & {
      disposition: 'create';
      caseTitle: string;
      startTemplateKey: string;
      startTemplateVersion: number;
    })
  | (ResolutionRequestCommon & {
      disposition: 'reject' | 'unresolved';
    });

export interface CaseStartTemplateTask {
  title: string;
  required?: boolean;
}

export interface CreateCaseStartTemplateRequest {
  templateKey: string;
  templateVersion: number;
  installationId?: AgentDbId;
  tasks: CaseStartTemplateTask[];
}

const CLASSIFICATIONS = new Set<IntakeClassification>([
  'public',
  'internal',
  'confidential',
  'restricted',
]);
const CANDIDATE_DISPOSITIONS = new Set(['attach', 'create', 'reject', 'unresolved']);
const SOURCE_TYPE = /^[a-z][a-z0-9._]{1,63}$/;
const TEMPLATE_KEY = /^[a-z][a-z0-9._-]{1,127}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function only(record: Record<string, unknown>, keys: readonly string[]): void {
  const allowed = new Set(keys);
  if (Object.keys(record).some((key) => !allowed.has(key))) throw new Error('validation_failed');
}

function bounded(value: string, maximum: number): string {
  if (value.length > maximum) throw new Error('validation_failed');
  return value;
}

function uuid(record: Record<string, unknown>, key: string): AgentDbId {
  const value = requireString(record, key);
  if (!UUID.test(value)) throw new Error('validation_failed');
  return value;
}

function optionalUuid(record: Record<string, unknown>, key: string): AgentDbId | undefined {
  const value = optionalString(record, key);
  if (value !== undefined && !UUID.test(value)) throw new Error('validation_failed');
  return value;
}

function artifact(value: unknown): ArtifactCommitmentRequest {
  const record = asRecord(value);
  only(record, ['sha256', 'byteLength', 'mediaType', 'classification']);
  const sha256 = requireString(record, 'sha256');
  const classification = requireString(record, 'classification') as IntakeClassification;
  if (!SHA256.test(sha256) || !CLASSIFICATIONS.has(classification)) {
    throw new Error('validation_failed');
  }
  return {
    sha256,
    byteLength: requireNonNegativeInteger(record, 'byteLength'),
    mediaType: bounded(requireString(record, 'mediaType'), 128),
    classification,
  };
}

export function parseAcceptCaseIntakeRequest(value: unknown): AcceptCaseIntakeRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  only(record, [
    'inboxId',
    'source',
    'externalEventId',
    'artifactId',
    'artifact',
    'sourceType',
    'sourceMetadata',
    'fingerprint',
  ]);
  const sourceType = requireString(record, 'sourceType');
  const sourceMetadata = asRecord(record['sourceMetadata'] ?? {});
  const fingerprint = optionalString(record, 'fingerprint');
  if (
    !SOURCE_TYPE.test(sourceType) ||
    Object.keys(sourceMetadata).length > 64 ||
    (fingerprint !== undefined && !SHA256.test(fingerprint))
  ) {
    throw new Error('validation_failed');
  }
  const request: AcceptCaseIntakeRequest = {
    source: bounded(requireString(record, 'source'), 128),
    externalEventId: bounded(requireString(record, 'externalEventId'), 256),
    artifactId: uuid(record, 'artifactId'),
    artifact: artifact(record['artifact']),
    sourceType,
    sourceMetadata,
  };
  const inboxId = optionalUuid(record, 'inboxId');
  if (inboxId !== undefined) request.inboxId = inboxId;
  if (fingerprint !== undefined) request.fingerprint = fingerprint;
  return request;
}

function parseTransition(value: unknown, reasonRequired: boolean): IntakeTransitionRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  only(record, ['expectedVersion', 'reasonCode']);
  const reasonCode = optionalString(record, 'reasonCode');
  if (reasonRequired && reasonCode === undefined) throw new Error('validation_failed');
  const request: IntakeTransitionRequest = {
    expectedVersion: requireInteger(record, 'expectedVersion'),
  };
  if (reasonCode !== undefined) request.reasonCode = bounded(reasonCode, 128);
  return request;
}

export function parseRejectCaseIntakeRequest(value: unknown): IntakeTransitionRequest {
  return parseTransition(value, false);
}

export function parseQuarantineCaseIntakeRequest(value: unknown): IntakeTransitionRequest {
  return parseTransition(value, true);
}

export function parseAdmitCaseIntakeTriageRequest(value: unknown): AdmitCaseIntakeTriageRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  only(record, ['installationId', 'inputAttachments']);
  const installationId = optionalUuid(record, 'installationId');
  const result: AdmitCaseIntakeTriageRequest =
    installationId === undefined ? {} : { installationId };
  if ('inputAttachments' in record)
    result.inputAttachments = parseInputAttachments(record['inputAttachments']);
  return result;
}

export function parseRecordResolutionCandidateRequest(
  value: unknown,
): RecordResolutionCandidateRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  only(record, [
    'expectedVersion',
    'candidateCaseId',
    'disposition',
    'resolverVersion',
    'confidence',
    'evidenceRefs',
  ]);
  const disposition = requireString(record, 'disposition');
  const evidenceRefs = record['evidenceRefs'];
  if (!CANDIDATE_DISPOSITIONS.has(disposition) || !Array.isArray(evidenceRefs)) {
    throw new Error('validation_failed');
  }
  if (
    evidenceRefs.length > 32 ||
    evidenceRefs.some((item) => typeof item !== 'string' || item.length === 0 || item.length > 256)
  ) {
    throw new Error('validation_failed');
  }
  const candidateCaseId = optionalUuid(record, 'candidateCaseId');
  if ((disposition === 'attach') !== (candidateCaseId !== undefined)) {
    throw new Error('validation_failed');
  }
  const confidence = record['confidence'];
  if (
    confidence !== undefined &&
    (typeof confidence !== 'number' ||
      !Number.isFinite(confidence) ||
      confidence < 0 ||
      confidence > 1)
  ) {
    throw new Error('validation_failed');
  }
  const common: ResolutionCandidateCommon = {
    expectedVersion: requireInteger(record, 'expectedVersion'),
    resolverVersion: bounded(requireString(record, 'resolverVersion'), 128),
    evidenceRefs: [...evidenceRefs] as string[],
  };
  if (typeof confidence === 'number') common.confidence = confidence;
  return disposition === 'attach'
    ? { ...common, disposition, candidateCaseId: candidateCaseId! }
    : {
        ...common,
        disposition: disposition as 'create' | 'reject' | 'unresolved',
      };
}

export function parseCreateCaseStartTemplateRequest(
  value: unknown,
): CreateCaseStartTemplateRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  only(record, ['templateKey', 'templateVersion', 'installationId', 'tasks']);
  const templateKey = requireString(record, 'templateKey');
  const tasks = record['tasks'];
  if (
    !TEMPLATE_KEY.test(templateKey) ||
    !Array.isArray(tasks) ||
    tasks.length < 1 ||
    tasks.length > 32
  ) {
    throw new Error('validation_failed');
  }
  const parsedTasks = tasks.map((taskValue) => {
    const task = asRecord(taskValue);
    only(task, ['title', 'required']);
    const title = bounded(requireString(task, 'title'), 256);
    const required = task['required'];
    if (required !== undefined && typeof required !== 'boolean') {
      throw new Error('validation_failed');
    }
    return required === undefined ? { title } : { title, required };
  });
  const templateVersion = requireInteger(record, 'templateVersion');
  if (templateVersion < 1) throw new Error('validation_failed');
  const request: CreateCaseStartTemplateRequest = {
    templateKey,
    templateVersion,
    tasks: parsedTasks,
  };
  const installationId = optionalUuid(record, 'installationId');
  if (installationId !== undefined) request.installationId = installationId;
  return request;
}

export function parseResolveCaseIntakeRequest(value: unknown): ResolveCaseIntakeRequest {
  const record = asRecord(value);
  rejectCallerIdentity(record);
  only(record, [
    'expectedVersion',
    'candidateId',
    'disposition',
    'caseId',
    'caseTitle',
    'startTemplateKey',
    'startTemplateVersion',
  ]);
  const disposition = requireString(record, 'disposition');
  if (!CANDIDATE_DISPOSITIONS.has(disposition)) throw new Error('validation_failed');
  const caseId = optionalUuid(record, 'caseId');
  const caseTitle = optionalString(record, 'caseTitle');
  if (disposition === 'attach' && (caseId === undefined || caseTitle !== undefined)) {
    throw new Error('validation_failed');
  }
  if (disposition === 'create' && (caseId !== undefined || caseTitle === undefined)) {
    throw new Error('validation_failed');
  }
  const startTemplateKey = optionalString(record, 'startTemplateKey');
  const startTemplateVersion =
    record['startTemplateVersion'] === undefined
      ? undefined
      : requireInteger(record, 'startTemplateVersion');
  if ((startTemplateKey === undefined) !== (startTemplateVersion === undefined)) {
    throw new Error('validation_failed');
  }
  if (
    disposition === 'attach' &&
    (startTemplateKey !== undefined || startTemplateVersion !== undefined)
  ) {
    throw new Error('validation_failed');
  }
  if (startTemplateKey !== undefined && !TEMPLATE_KEY.test(startTemplateKey)) {
    throw new Error('validation_failed');
  }
  if (startTemplateVersion !== undefined && startTemplateVersion < 1) {
    throw new Error('validation_failed');
  }
  if (
    (disposition === 'reject' || disposition === 'unresolved') &&
    (caseId !== undefined ||
      caseTitle !== undefined ||
      startTemplateKey !== undefined ||
      startTemplateVersion !== undefined)
  ) {
    throw new Error('validation_failed');
  }
  const common: ResolutionRequestCommon = {
    expectedVersion: requireInteger(record, 'expectedVersion'),
    candidateId: uuid(record, 'candidateId'),
  };
  if (disposition === 'attach') {
    return { ...common, disposition, caseId: caseId! };
  }
  if (disposition === 'create') {
    const create = {
      ...common,
      disposition: 'create' as const,
      caseTitle: bounded(caseTitle!, 256),
    };
    return startTemplateKey === undefined
      ? create
      : {
          ...create,
          startTemplateKey,
          startTemplateVersion: startTemplateVersion!,
        };
  }
  return {
    ...common,
    disposition: disposition as 'reject' | 'unresolved',
  };
}
