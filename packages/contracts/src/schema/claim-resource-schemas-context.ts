import {
  AGENTDB_ID,
  AUTHORITY_CLASS,
  CLASSIFICATION,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  POSITIVE_INT,
  SHA256_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import { CLAIM_RESOURCE_LIMITS } from '../claim-resource-types.js';
import type { JsonSchema } from './types.js';
import { strictRequest } from './types.js';
import {
  CLAIM_ARTIFACT_PROPERTIES,
  CLAIM_ARTIFACT_REQUIRED,
  CLAIM_DELIVERABLE_CONTENT,
} from './claim-resource-schemas-parts.js';

const CHECKPOINT_FORMAT = {
  type: 'string',
  enum: ['agentdb.checkpoint.v1', 'agentdb.checkpoint.v2'],
} as const;

export const CLAIM_CONTEXT_MANIFEST_ITEM: JsonSchema = strictRequest(
  {
    itemId: AGENTDB_ID,
    itemVersion: VERSION_INT,
    authorityClass: AUTHORITY_CLASS,
    position: POSITIVE_INT,
  },
  ['itemId', 'itemVersion', 'authorityClass', 'position'],
);

export const CLAIM_CONTEXT_MANIFEST: JsonSchema = strictRequest(
  {
    manifestId: AGENTDB_ID,
    maxClassification: CLASSIFICATION,
    classificationRegistryVersion: VERSION_INT,
    itemCount: NON_NEGATIVE_INT,
    byteLength: NON_NEGATIVE_INT,
    items: {
      type: 'array',
      items: CLAIM_CONTEXT_MANIFEST_ITEM,
      maxItems: CLAIM_RESOURCE_LIMITS.maxManifestItems,
    },
  },
  [
    'manifestId',
    'maxClassification',
    'classificationRegistryVersion',
    'itemCount',
    'byteLength',
    'items',
  ],
);

export const CLAIM_CONTEXT_SNAPSHOT_PROVENANCE: JsonSchema = strictRequest(
  {
    compilerVersion: VERSION_INT,
    configurationDigest: SHA256_SCHEMA,
    redactionPolicyVersion: VERSION_INT,
    modelId: NON_EMPTY_STRING(CLAIM_RESOURCE_LIMITS.maxModelIdLength),
    tokenizerId: NON_EMPTY_STRING(CLAIM_RESOURCE_LIMITS.maxModelIdLength),
  },
  ['compilerVersion', 'configurationDigest', 'redactionPolicyVersion'],
);

export const CLAIM_CONTEXT_SNAPSHOT_ITEM_VERSION: JsonSchema = strictRequest(
  {
    itemId: AGENTDB_ID,
    itemVersion: VERSION_INT,
    authorityClass: AUTHORITY_CLASS,
    sha256: SHA256_SCHEMA,
  },
  ['itemId', 'itemVersion', 'authorityClass', 'sha256'],
);

export const CLAIM_CONTEXT_SNAPSHOT: JsonSchema = strictRequest(
  {
    ...CLAIM_ARTIFACT_PROPERTIES,
    snapshotId: AGENTDB_ID,
    manifestId: AGENTDB_ID,
    provenance: { $ref: '#/components/schemas/ClaimContextSnapshotProvenance' },
    delivery: CLAIM_DELIVERABLE_CONTENT,
    itemVersions: {
      type: 'array',
      items: CLAIM_CONTEXT_SNAPSHOT_ITEM_VERSION,
      maxItems: CLAIM_RESOURCE_LIMITS.maxSnapshotItemVersions,
    },
  },
  [
    ...CLAIM_ARTIFACT_REQUIRED,
    'snapshotId',
    'manifestId',
    'provenance',
    'delivery',
    'itemVersions',
  ],
);

export const CLAIM_CONTEXT_DELIVERY: JsonSchema = strictRequest(
  {
    manifest: { $ref: '#/components/schemas/ClaimContextManifest' },
    snapshot: { $ref: '#/components/schemas/ClaimContextSnapshot' },
  },
  ['manifest', 'snapshot'],
);

export const CLAIM_RESUME_STATE: JsonSchema = strictRequest(
  {
    ...CLAIM_ARTIFACT_PROPERTIES,
    checkpointId: AGENTDB_ID,
    checkpointFormat: CHECKPOINT_FORMAT,
    priorExecutionId: AGENTDB_ID,
    delivery: CLAIM_DELIVERABLE_CONTENT,
  },
  [...CLAIM_ARTIFACT_REQUIRED, 'checkpointId', 'checkpointFormat', 'priorExecutionId', 'delivery'],
);
