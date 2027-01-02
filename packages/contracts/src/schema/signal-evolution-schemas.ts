import { AGENTDB_ID, ISO_TIMESTAMP, NON_EMPTY_STRING, VERSION_INT } from './primitives.js';
import { responseObject, strictRequest, strictRequestOptional } from './types.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';

/** Free-form bounded JSON object carried through unchanged (validated by the parsers). */
const OPEN_OBJECT: JsonSchema = { type: 'object', additionalProperties: true, maxProperties: 256 };
const NULLABLE_ID: JsonSchema = { oneOf: [AGENTDB_ID, { enum: [null] }] };
const NULLABLE_TS: JsonSchema = { oneOf: [ISO_TIMESTAMP, { enum: [null] }] };
const NULLABLE_OBJECT: JsonSchema = { oneOf: [OPEN_OBJECT, { enum: [null] }] };
const FINGERPRINT: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    policy_set_digest: NON_EMPTY_STRING(128),
    hook_spec_digest: NON_EMPTY_STRING(128),
    agent_version_id: NON_EMPTY_STRING(128),
    model_id: NON_EMPTY_STRING(128),
    prompt_digest: NON_EMPTY_STRING(128),
  },
};

export const SIGNAL_EVOLUTION_SCHEMAS: ContractSchemaRegistry = {
  IngestSignalRequest: strictRequestOptional(
    {
      contractVersion: {
        type: 'string',
        enum: ['agentdb.signal-instance.v1', 'agentdb.signal-instance.v2'],
      },
      signalId: AGENTDB_ID,
      sourceIdentity: NON_EMPTY_STRING(256),
      signalTypeKey: NON_EMPTY_STRING(128),
      typeVersion: VERSION_INT,
      severity: { type: 'string', enum: ['low', 'medium', 'high', 'critical'] },
      recoverability: NON_EMPTY_STRING(64),
      consumerPlanes: { type: 'array', maxItems: 8, items: NON_EMPTY_STRING(64) },
      visibilityTier: { type: 'string', enum: ['worker', 'orchestrator', 'owner_audit'] },
      relatedObjects: { type: 'array', maxItems: 32, items: OPEN_OBJECT },
      scopeRefs: OPEN_OBJECT,
      requestId: { oneOf: [NON_EMPTY_STRING(128), { enum: [null] }] },
      ruleId: { oneOf: [NON_EMPTY_STRING(128), { enum: [null] }] },
      configFingerprint: FINGERPRINT,
      sourceEvidence: OPEN_OBJECT,
      normalizedCode: NON_EMPTY_STRING(128),
      details: OPEN_OBJECT,
      provenance: OPEN_OBJECT,
      outputHashHex: NON_EMPTY_STRING(64),
      classification: {
        type: 'string',
        enum: ['public', 'internal', 'confidential', 'restricted'],
      },
      retention: OPEN_OBJECT,
      supersededSignalId: NULLABLE_ID,
      occurredAt: ISO_TIMESTAMP,
    },
    ['sourceIdentity', 'signalTypeKey', 'severity', 'recoverability', 'normalizedCode'],
  ),
  ProjectedSignalResource: responseObject(
    {
      signalId: AGENTDB_ID,
      tenantId: AGENTDB_ID,
      signalTypeKey: NON_EMPTY_STRING(128),
      status: { type: 'string', enum: ['active', 'resolved', 'superseded'] },
      occurredAt: ISO_TIMESTAMP,
      recordedAt: ISO_TIMESTAMP,
    },
    ['signalId', 'signalTypeKey', 'status'],
  ),
  IngestSignalResponse: responseObject(
    {
      signal: { $ref: '#/components/schemas/ProjectedSignalResource' },
      deduplicated: { type: 'boolean' },
      supersededSignalId: NULLABLE_ID,
      eventId: NULLABLE_ID,
    },
    ['signal', 'deduplicated'],
  ),
  ProjectedSignalPage: responseObject(
    {
      role: { type: 'string', enum: ['worker', 'orchestrator', 'owner', 'auditor'] },
      items: {
        type: 'array',
        maxItems: 200,
        items: { $ref: '#/components/schemas/ProjectedSignalResource' },
      },
      nextCursorRecordedAt: NULLABLE_TS,
      nextCursorSignalId: NULLABLE_ID,
    },
    ['items'],
  ),
  CreateLearningRequest: strictRequestOptional(
    {
      learningId: AGENTDB_ID,
      proposalKey: NON_EMPTY_STRING(256),
      targetSurface: NON_EMPTY_STRING(256),
      ruleId: { oneOf: [NON_EMPTY_STRING(128), { enum: [null] }] },
      isWall: { type: 'boolean' },
      tier: { type: 'integer', enum: [1, 2, 3] },
      status: {
        type: 'string',
        enum: ['proposed', 'replayed', 'trial', 'adopted', 'rejected', 'retired'],
      },
      configFingerprint: FINGERPRINT,
      evidenceSignalIds: { type: 'array', maxItems: 256, items: AGENTDB_ID },
      replayEvidence: OPEN_OBJECT,
      predictionInterval: NULLABLE_OBJECT,
      proposedDiff: OPEN_OBJECT,
      rationale: NON_EMPTY_STRING(4096),
      proposedByPrincipalId: NULLABLE_ID,
    },
    ['proposalKey', 'targetSurface', 'tier', 'rationale'],
  ),
  LearningResource: responseObject(
    {
      tenantId: AGENTDB_ID,
      learningId: AGENTDB_ID,
      proposalKey: NON_EMPTY_STRING(256),
      targetSurface: NON_EMPTY_STRING(256),
      isWall: { type: 'boolean' },
      tier: { type: 'integer', enum: [1, 2, 3] },
      status: NON_EMPTY_STRING(32),
      createdAt: ISO_TIMESTAMP,
      updatedAt: ISO_TIMESTAMP,
    },
    ['learningId', 'proposalKey', 'targetSurface', 'isWall', 'tier', 'status'],
  ),
  LearningPage: responseObject(
    {
      items: {
        type: 'array',
        maxItems: 200,
        items: { $ref: '#/components/schemas/LearningResource' },
      },
    },
    ['items'],
  ),
  CreateExperimentRequest: strictRequestOptional(
    {
      experimentId: AGENTDB_ID,
      learningId: NULLABLE_ID,
      experimentKind: {
        type: 'string',
        enum: ['aa', 'paired_ablation', 'shadow_trial', 'budget_pacing'],
      },
      isWall: { type: 'boolean' },
      status: { type: 'string', enum: ['planned', 'running', 'completed', 'aborted'] },
      controlFingerprint: FINGERPRINT,
      treatmentFingerprint: FINGERPRINT,
      metrics: OPEN_OBJECT,
      predictionInterval: NULLABLE_OBJECT,
      startedAt: NULLABLE_TS,
      finishedAt: NULLABLE_TS,
    },
    ['experimentKind'],
  ),
  ExperimentResource: responseObject(
    {
      tenantId: AGENTDB_ID,
      experimentId: AGENTDB_ID,
      learningId: NULLABLE_ID,
      experimentKind: NON_EMPTY_STRING(32),
      isWall: { type: 'boolean' },
      status: NON_EMPTY_STRING(32),
      createdAt: ISO_TIMESTAMP,
    },
    ['experimentId', 'experimentKind', 'isWall', 'status'],
  ),
  ExperimentPage: responseObject(
    {
      items: {
        type: 'array',
        maxItems: 200,
        items: { $ref: '#/components/schemas/ExperimentResource' },
      },
    },
    ['items'],
  ),
  HoldProcessingItemRequest: strictRequest({ reason: NON_EMPTY_STRING(512) }, ['reason']),
  ProcessingItemHoldResource: responseObject(
    {
      processingId: AGENTDB_ID,
      tenantId: AGENTDB_ID,
      state: NON_EMPTY_STRING(32),
      holdReason: NON_EMPTY_STRING(512),
      heldByPrincipalId: NULLABLE_ID,
      heldAt: ISO_TIMESTAMP,
      version: VERSION_INT,
    },
    ['processingId', 'state', 'version'],
  ),
  ProcessingItemReleaseResource: responseObject(
    {
      processingId: AGENTDB_ID,
      tenantId: AGENTDB_ID,
      installationId: NULLABLE_ID,
      queueName: { oneOf: [NON_EMPTY_STRING(256), { enum: [null] }] },
      state: NON_EMPTY_STRING(32),
      releasedByPrincipalId: NULLABLE_ID,
      version: VERSION_INT,
    },
    ['processingId', 'state', 'version'],
  ),
};
