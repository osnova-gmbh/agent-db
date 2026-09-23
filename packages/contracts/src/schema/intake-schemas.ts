import {
  AGENTDB_ID,
  CLASSIFICATION,
  ISO_TIMESTAMP,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  SHA256_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { ref, responseObject, strictRequest, strictRequestOptional } from './types.js';

const ARTIFACT_COMMITMENT: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    sha256: SHA256_SCHEMA,
    byteLength: NON_NEGATIVE_INT,
    mediaType: NON_EMPTY_STRING(128),
    classification: CLASSIFICATION,
  },
  required: ['sha256', 'byteLength', 'mediaType', 'classification'],
};

const EVIDENCE_REFS: JsonSchema = {
  type: 'array',
  maxItems: 32,
  items: NON_EMPTY_STRING(256),
};

const CASE_START_TASK_REQUEST: JsonSchema = strictRequestOptional(
  {
    title: NON_EMPTY_STRING(256),
    required: { type: 'boolean' },
  },
  ['title'],
);

const CASE_START_TASK_RESPONSE: JsonSchema = responseObject(
  {
    title: NON_EMPTY_STRING(256),
    required: { type: 'boolean' },
  },
  ['title', 'required'],
);

export const INTAKE_SCHEMAS: ContractSchemaRegistry = {
  AcceptCaseIntakeRequest: strictRequestOptional(
    {
      inboxId: AGENTDB_ID,
      source: NON_EMPTY_STRING(128),
      externalEventId: NON_EMPTY_STRING(256),
      artifactId: AGENTDB_ID,
      artifact: ARTIFACT_COMMITMENT,
      sourceType: {
        type: 'string',
        pattern: '^[a-z][a-z0-9._]{1,63}$',
        minLength: 2,
        maxLength: 64,
      },
      sourceMetadata: {
        type: 'object',
        additionalProperties: true,
        maxProperties: 64,
      },
      fingerprint: SHA256_SCHEMA,
    },
    ['source', 'externalEventId', 'artifactId', 'artifact', 'sourceType'],
  ),
  RejectCaseIntakeRequest: strictRequestOptional(
    {
      expectedVersion: VERSION_INT,
      reasonCode: NON_EMPTY_STRING(128),
    },
    ['expectedVersion'],
  ),
  QuarantineCaseIntakeRequest: strictRequest(
    {
      expectedVersion: VERSION_INT,
      reasonCode: NON_EMPTY_STRING(128),
    },
    ['expectedVersion', 'reasonCode'],
  ),
  AdmitCaseIntakeTriageRequest: strictRequestOptional({
    installationId: AGENTDB_ID,
    inputAttachments: {
      type: 'array',
      items: { $ref: '#/components/schemas/InputAttachment' },
      maxItems: 32,
    },
  }),
  RecordResolutionCandidateRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      expectedVersion: VERSION_INT,
      candidateCaseId: AGENTDB_ID,
      disposition: {
        type: 'string',
        enum: ['attach', 'create', 'reject', 'unresolved'],
      },
      resolverVersion: NON_EMPTY_STRING(128),
      confidence: { type: 'number', minimum: 0, maximum: 1 },
      evidenceRefs: EVIDENCE_REFS,
    },
    oneOf: [
      strictRequestOptional(
        {
          expectedVersion: VERSION_INT,
          candidateCaseId: AGENTDB_ID,
          disposition: { const: 'attach' },
          resolverVersion: NON_EMPTY_STRING(128),
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidenceRefs: EVIDENCE_REFS,
        },
        ['expectedVersion', 'candidateCaseId', 'disposition', 'resolverVersion', 'evidenceRefs'],
      ),
      strictRequestOptional(
        {
          expectedVersion: VERSION_INT,
          disposition: {
            type: 'string',
            enum: ['create', 'reject', 'unresolved'],
          },
          resolverVersion: NON_EMPTY_STRING(128),
          confidence: { type: 'number', minimum: 0, maximum: 1 },
          evidenceRefs: EVIDENCE_REFS,
        },
        ['expectedVersion', 'disposition', 'resolverVersion', 'evidenceRefs'],
      ),
    ],
  },
  ResolveCaseIntakeRequest: {
    type: 'object',
    additionalProperties: false,
    properties: {
      expectedVersion: VERSION_INT,
      candidateId: AGENTDB_ID,
      disposition: {
        type: 'string',
        enum: ['attach', 'create', 'reject', 'unresolved'],
      },
      caseId: AGENTDB_ID,
      caseTitle: NON_EMPTY_STRING(256),
      startTemplateKey: {
        type: 'string',
        pattern: '^[a-z][a-z0-9._-]{1,127}$',
        minLength: 2,
        maxLength: 128,
      },
      startTemplateVersion: VERSION_INT,
    },
    oneOf: [
      strictRequest(
        {
          expectedVersion: VERSION_INT,
          candidateId: AGENTDB_ID,
          disposition: { const: 'attach' },
          caseId: AGENTDB_ID,
        },
        ['expectedVersion', 'candidateId', 'disposition', 'caseId'],
      ),
      strictRequest(
        {
          expectedVersion: VERSION_INT,
          candidateId: AGENTDB_ID,
          disposition: { const: 'create' },
          caseTitle: NON_EMPTY_STRING(256),
        },
        ['expectedVersion', 'candidateId', 'disposition', 'caseTitle'],
      ),
      strictRequest(
        {
          expectedVersion: VERSION_INT,
          candidateId: AGENTDB_ID,
          disposition: { const: 'create' },
          caseTitle: NON_EMPTY_STRING(256),
          startTemplateKey: {
            type: 'string',
            pattern: '^[a-z][a-z0-9._-]{1,127}$',
            minLength: 2,
            maxLength: 128,
          },
          startTemplateVersion: VERSION_INT,
        },
        [
          'expectedVersion',
          'candidateId',
          'disposition',
          'caseTitle',
          'startTemplateKey',
          'startTemplateVersion',
        ],
      ),
      strictRequest(
        {
          expectedVersion: VERSION_INT,
          candidateId: AGENTDB_ID,
          disposition: {
            type: 'string',
            enum: ['reject', 'unresolved'],
          },
        },
        ['expectedVersion', 'candidateId', 'disposition'],
      ),
    ],
  },
  CreateCaseStartTemplateRequest: strictRequestOptional(
    {
      templateKey: {
        type: 'string',
        pattern: '^[a-z][a-z0-9._-]{1,127}$',
        minLength: 2,
        maxLength: 128,
      },
      templateVersion: VERSION_INT,
      installationId: AGENTDB_ID,
      tasks: {
        type: 'array',
        minItems: 1,
        maxItems: 32,
        items: CASE_START_TASK_REQUEST,
      },
    },
    ['templateKey', 'templateVersion', 'tasks'],
  ),
  CaseIntakeResource: responseObject(
    {
      intakeId: AGENTDB_ID,
      inboxId: AGENTDB_ID,
      source: NON_EMPTY_STRING(128),
      externalEventId: NON_EMPTY_STRING(256),
      artifactId: AGENTDB_ID,
      artifact: ARTIFACT_COMMITMENT,
      sourceType: NON_EMPTY_STRING(64),
      sourceMetadata: {
        type: 'object',
        additionalProperties: true,
        maxProperties: 64,
      },
      fingerprint: SHA256_SCHEMA,
      lifecycle: {
        type: 'string',
        enum: [
          'accepted',
          'normalizing',
          'resolving',
          'attached',
          'created_case',
          'unresolved',
          'rejected',
          'reattached',
        ],
      },
      quarantineStatus: {
        type: 'string',
        enum: ['none', 'quarantined', 'released'],
      },
      quarantinedAt: ISO_TIMESTAMP,
      quarantineReasonCode: NON_EMPTY_STRING(128),
      triageRunId: AGENTDB_ID,
      triageWorkItemId: AGENTDB_ID,
      triageDispatchId: AGENTDB_ID,
      resolvedCaseId: AGENTDB_ID,
      currentDecisionId: AGENTDB_ID,
      version: VERSION_INT,
      receivedAt: ISO_TIMESTAMP,
      updatedAt: ISO_TIMESTAMP,
    },
    [
      'intakeId',
      'source',
      'externalEventId',
      'artifactId',
      'artifact',
      'sourceType',
      'sourceMetadata',
      'lifecycle',
      'quarantineStatus',
      'version',
      'receivedAt',
      'updatedAt',
    ],
  ),
  TriageAdmissionResource: responseObject(
    {
      intakeId: AGENTDB_ID,
      runId: AGENTDB_ID,
      workItemId: AGENTDB_ID,
      dispatchId: AGENTDB_ID,
      rootWorkItemId: AGENTDB_ID,
      parentShape: { type: 'string', enum: ['run'] },
    },
    ['intakeId', 'runId', 'workItemId', 'dispatchId', 'rootWorkItemId', 'parentShape'],
  ),
  ResolutionCandidateResource: responseObject(
    {
      candidateId: AGENTDB_ID,
      intakeId: AGENTDB_ID,
      sequence: VERSION_INT,
      candidateCaseId: AGENTDB_ID,
      disposition: {
        type: 'string',
        enum: ['attach', 'create', 'reject', 'unresolved'],
      },
      resolverVersion: NON_EMPTY_STRING(128),
      confidence: { type: 'number', minimum: 0, maximum: 1 },
      evidenceRefs: EVIDENCE_REFS,
      requiresAttention: { type: 'boolean' },
      createdAt: ISO_TIMESTAMP,
    },
    [
      'candidateId',
      'intakeId',
      'sequence',
      'disposition',
      'resolverVersion',
      'evidenceRefs',
      'requiresAttention',
      'createdAt',
    ],
  ),
  CaseStartTemplateResource: responseObject(
    {
      templateKey: NON_EMPTY_STRING(128),
      templateVersion: VERSION_INT,
      installationId: AGENTDB_ID,
      tasks: {
        type: 'array',
        minItems: 1,
        maxItems: 32,
        items: CASE_START_TASK_RESPONSE,
      },
      createdAt: ISO_TIMESTAMP,
    },
    ['templateKey', 'templateVersion', 'tasks', 'createdAt'],
  ),
  CaseStartedWorkResource: responseObject(
    {
      taskId: AGENTDB_ID,
      runId: AGENTDB_ID,
      workItemId: AGENTDB_ID,
      dispatchId: AGENTDB_ID,
      rootWorkItemId: AGENTDB_ID,
    },
    ['taskId', 'runId', 'workItemId', 'dispatchId', 'rootWorkItemId'],
  ),
  ResolveCaseIntakeResult: responseObject(
    {
      intake: ref('CaseIntakeResource'),
      case: ref('CaseResource'),
      decisionId: AGENTDB_ID,
      resolutionEventId: AGENTDB_ID,
      startTemplateKey: NON_EMPTY_STRING(128),
      startTemplateVersion: VERSION_INT,
      startedWork: {
        type: 'array',
        maxItems: 32,
        items: ref('CaseStartedWorkResource'),
      },
    },
    ['intake', 'decisionId', 'resolutionEventId', 'startedWork'],
  ),
};
