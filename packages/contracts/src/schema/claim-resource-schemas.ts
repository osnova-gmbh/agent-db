import {
  API_VERSION,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
} from '../catalog.js';
import { CLAIM_RESOURCE_CONTRACT_VERSION, CLAIM_RESOURCE_LIMITS } from '../claim-resource-types.js';
import { QUEUE_DELIVERY_CONTRACT_VERSION } from '../queue-delivery-contract.js';
import { RFC3339_UTC_TIMESTAMP } from './event-schemas.js';
import { ifThen } from './conditional-schema.js';
import { AGENTDB_ID, POSITIVE_INT } from './primitives.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { responseObject, strictRequest } from './types.js';
import {
  CLAIM_AUTHORIZED_FETCH_REF,
  CLAIM_ARTIFACT_COMMITMENT,
  CLAIM_DELIVERABLE_CONTENT,
  CLAIM_EXACT_COMMITMENT,
  CLAIM_IMMUTABLE_ROUTE,
  CLAIM_WORK_PARENTS,
} from './claim-resource-schemas-parts.js';
import {
  CLAIM_CONTEXT_DELIVERY,
  CLAIM_CONTEXT_MANIFEST,
  CLAIM_CONTEXT_MANIFEST_ITEM,
  CLAIM_CONTEXT_SNAPSHOT,
  CLAIM_CONTEXT_SNAPSHOT_ITEM_VERSION,
  CLAIM_CONTEXT_SNAPSHOT_PROVENANCE,
  CLAIM_RESUME_STATE,
} from './claim-resource-schemas-context.js';

export {
  CLAIM_RESOURCE_CONTRACT_VERSION,
  CLAIM_RESOURCE_LIMITS,
  FORBIDDEN_CLAIM_QUEUE_FIELDS,
  CLAIM_FETCH_OPERATION_ID,
  CLAIM_FETCH_AUTHORIZATION,
  CLAIM_FETCH_PATH_TEMPLATE,
} from '../claim-resource-types.js';

const CLAIM_PARENT_SHAPE = {
  type: 'string',
  enum: ['run', 'task', 'run_plus_task'],
} as const;

export const QUEUE_DELIVERY_CLAIM: JsonSchema = responseObject(
  {
    contractVersion: { type: 'string', const: QUEUE_DELIVERY_CONTRACT_VERSION },
    jobId: AGENTDB_ID,
    deliveryGeneration: { type: 'integer', minimum: 0 },
    businessKey: { type: 'string', minLength: 1, maxLength: 512 },
    attemptId: AGENTDB_ID,
    token: { type: 'string', minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' },
  },
  ['contractVersion', 'jobId', 'deliveryGeneration', 'businessKey', 'attemptId', 'token'],
);

export const CLAIM_RELEASE_COMPATIBILITY: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    productVersion: { type: 'string', const: PRODUCT_VERSION },
    apiVersion: { type: 'string', const: API_VERSION },
    schemaSurface: { type: 'string', const: SCHEMA_SURFACE },
    queueSurface: { type: 'string', const: QUEUE_SURFACE },
    sdkSurface: { type: 'string', const: SDK_SURFACE },
    claimPayloadVersion: { type: 'integer', const: CLAIM_RESOURCE_LIMITS.claimPayloadVersion },
  },
  required: [
    'productVersion',
    'apiVersion',
    'schemaSurface',
    'queueSurface',
    'sdkSurface',
    'claimPayloadVersion',
  ],
};

/** Portable invocation authority has only exact empty/core or module scope. */
export const CLAIM_EFFECTIVE_CAPABILITY: JsonSchema = strictRequest(
  {
    name: {
      type: 'string',
      minLength: 2,
      maxLength: 128,
      pattern: '^[a-z][a-z0-9._-]{1,127}$',
    },
    scope: strictRequest(
      {
        moduleKey: {
          type: 'string',
          minLength: 2,
          maxLength: 96,
          pattern: '^[a-z][a-z0-9._-]{1,95}$',
        },
      },
      [],
    ),
  },
  ['name', 'scope'],
);

export const CLAIM_RESOURCE_SCHEMAS: ContractSchemaRegistry = {
  QueueDeliveryClaim: QUEUE_DELIVERY_CLAIM,
  ClaimArtifactCommitment: CLAIM_ARTIFACT_COMMITMENT,
  ClaimAuthorizedFetchRef: CLAIM_AUTHORIZED_FETCH_REF,
  ClaimDeliverableContent: CLAIM_DELIVERABLE_CONTENT,
  ClaimExactCommitment: CLAIM_EXACT_COMMITMENT,
  ClaimImmutableRoute: CLAIM_IMMUTABLE_ROUTE,
  ClaimWorkParents: CLAIM_WORK_PARENTS,
  ClaimInputCommitment: CLAIM_EXACT_COMMITMENT,
  ClaimContextManifestItem: CLAIM_CONTEXT_MANIFEST_ITEM,
  ClaimContextManifest: CLAIM_CONTEXT_MANIFEST,
  ClaimContextSnapshotProvenance: CLAIM_CONTEXT_SNAPSHOT_PROVENANCE,
  ClaimContextSnapshotItemVersion: CLAIM_CONTEXT_SNAPSHOT_ITEM_VERSION,
  ClaimContextSnapshot: CLAIM_CONTEXT_SNAPSHOT,
  ClaimContextDelivery: CLAIM_CONTEXT_DELIVERY,
  ClaimResumeState: CLAIM_RESUME_STATE,
  ClaimReleaseCompatibility: CLAIM_RELEASE_COMPATIBILITY,
  ClaimEffectiveCapability: CLAIM_EFFECTIVE_CAPABILITY,
  ClaimResource: {
    ...responseObject(
      {
        contractVersion: { type: 'string', const: CLAIM_RESOURCE_CONTRACT_VERSION },
        tenantId: AGENTDB_ID,
        tenantDerived: { type: 'boolean', const: true },
        principalId: AGENTDB_ID,
        effectiveCapabilities: {
          type: 'array',
          maxItems: CLAIM_RESOURCE_LIMITS.maxEffectiveCapabilities,
          items: { $ref: '#/components/schemas/ClaimEffectiveCapability' },
        },
        workItemId: AGENTDB_ID,
        dispatchId: AGENTDB_ID,
        attemptId: AGENTDB_ID,
        generation: POSITIVE_INT,
        token: { type: 'string', minLength: 64, maxLength: 64, pattern: '^[0-9a-f]{64}$' },
        delivery: { $ref: '#/components/schemas/QueueDeliveryClaim' },
        leaseExpiresAt: RFC3339_UTC_TIMESTAMP,
        route: { $ref: '#/components/schemas/ClaimImmutableRoute' },
        parentShape: CLAIM_PARENT_SHAPE,
        parents: { $ref: '#/components/schemas/ClaimWorkParents' },
        input: { $ref: '#/components/schemas/ClaimInputCommitment' },
        context: { $ref: '#/components/schemas/ClaimContextDelivery' },
        resume: { $ref: '#/components/schemas/ClaimResumeState' },
        release: { $ref: '#/components/schemas/ClaimReleaseCompatibility' },
        processing: { $ref: '#/components/schemas/ProcessingClaim' },
        runId: AGENTDB_ID,
        modelSpend: { $ref: '#/components/schemas/ClaimModelSpend' },
      },
      [
        'contractVersion',
        'tenantId',
        'tenantDerived',
        'principalId',
        'effectiveCapabilities',
        'workItemId',
        'dispatchId',
        'attemptId',
        'generation',
        'token',
        'leaseExpiresAt',
        'route',
        'parentShape',
        'parents',
        'input',
        'context',
        'release',
      ],
    ),
    allOf: [
      ifThen(
        {
          properties: { parentShape: { enum: ['run', 'run_plus_task'] } },
          required: ['parentShape'],
        },
        { type: 'object', required: ['runId'] },
      ),
      ifThen(
        { properties: { parentShape: { const: 'task' } }, required: ['parentShape'] },
        { type: 'object', not: { required: ['runId'] } },
      ),
      ifThen(
        { properties: { parentShape: { const: 'task' } }, required: ['parentShape'] },
        { type: 'object', not: { required: ['modelSpend'] } },
      ),
    ],
  },
};
