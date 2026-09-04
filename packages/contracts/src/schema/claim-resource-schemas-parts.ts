import {
  AGENTDB_ID,
  CLASSIFICATION,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  SHA256_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import {
  CLAIM_FETCH_AUTHORIZATION,
  CLAIM_FETCH_OPERATION_ID,
  CLAIM_FETCH_PATH_TEMPLATE,
  CLAIM_RESOURCE_LIMITS,
} from '../claim-resource-types.js';
import type { JsonSchema } from './types.js';
import { strictRequest } from './types.js';

/** Character bound; UTF-8 byte length enforced at runtime (see claim-resource.contract.test). */
export const CLAIM_INLINE_UTF8: JsonSchema = {
  type: 'string',
  minLength: 0,
  maxLength: CLAIM_RESOURCE_LIMITS.maxInlineUtf8Bytes,
};

export const CLAIM_ARTIFACT_PROPERTIES = {
  artifactId: AGENTDB_ID,
  sha256: SHA256_SCHEMA,
  byteLength: NON_NEGATIVE_INT,
  mediaType: NON_EMPTY_STRING(CLAIM_RESOURCE_LIMITS.maxMediaTypeLength),
  classification: CLASSIFICATION,
  classificationRegistryVersion: VERSION_INT,
} as const;

export const CLAIM_ARTIFACT_REQUIRED = [
  'artifactId',
  'sha256',
  'byteLength',
  'mediaType',
  'classification',
  'classificationRegistryVersion',
] as const;

export const CLAIM_ARTIFACT_COMMITMENT: JsonSchema = strictRequest(
  { ...CLAIM_ARTIFACT_PROPERTIES },
  [...CLAIM_ARTIFACT_REQUIRED],
);

export const CLAIM_AUTHORIZED_FETCH_REF: JsonSchema = strictRequest(
  {
    ...CLAIM_ARTIFACT_PROPERTIES,
    operationId: { type: 'string', const: CLAIM_FETCH_OPERATION_ID },
    authorization: { type: 'string', const: CLAIM_FETCH_AUTHORIZATION },
    pathTemplate: { type: 'string', const: CLAIM_FETCH_PATH_TEMPLATE },
  },
  [...CLAIM_ARTIFACT_REQUIRED, 'operationId', 'authorization', 'pathTemplate'],
);

export const CLAIM_DELIVERABLE_CONTENT: JsonSchema = {
  oneOf: [
    strictRequest({ inlineUtf8: CLAIM_INLINE_UTF8 }, ['inlineUtf8']),
    strictRequest({ fetch: CLAIM_AUTHORIZED_FETCH_REF }, ['fetch']),
  ],
};

export const CLAIM_EXACT_COMMITMENT: JsonSchema = strictRequest(
  {
    ...CLAIM_ARTIFACT_PROPERTIES,
    delivery: CLAIM_DELIVERABLE_CONTENT,
  },
  [...CLAIM_ARTIFACT_REQUIRED, 'delivery'],
);

const ROUTE_PROPERTIES = {
  installationId: AGENTDB_ID,
  definitionId: AGENTDB_ID,
  versionId: AGENTDB_ID,
  deploymentId: AGENTDB_ID,
  poolId: AGENTDB_ID,
  agentPrincipalId: AGENTDB_ID,
  executableSha256: SHA256_SCHEMA,
  manifestSha256: SHA256_SCHEMA,
} as const;

export const CLAIM_IMMUTABLE_ROUTE: JsonSchema = strictRequest(
  ROUTE_PROPERTIES,
  Object.keys(ROUTE_PROPERTIES),
);

const CLAIM_CASE_LESS_TRIAGE_PARENTS: JsonSchema = strictRequest(
  {
    parentShape: { type: 'string', const: 'run' },
    runId: AGENTDB_ID,
    intakeId: AGENTDB_ID,
  },
  ['parentShape', 'runId', 'intakeId'],
);

const CLAIM_RUN_ONLY_PARENTS: JsonSchema = strictRequest(
  {
    parentShape: { type: 'string', const: 'run' },
    runId: AGENTDB_ID,
  },
  ['parentShape', 'runId'],
);

const CLAIM_TASK_ONLY_PARENTS: JsonSchema = strictRequest(
  {
    parentShape: { type: 'string', const: 'task' },
    caseId: AGENTDB_ID,
    taskId: AGENTDB_ID,
  },
  ['parentShape', 'caseId', 'taskId'],
);

const CLAIM_RUN_PLUS_TASK_PARENTS: JsonSchema = strictRequest(
  {
    parentShape: { type: 'string', const: 'run_plus_task' },
    runId: AGENTDB_ID,
    caseId: AGENTDB_ID,
    taskId: AGENTDB_ID,
  },
  ['parentShape', 'runId', 'caseId', 'taskId'],
);

export const CLAIM_WORK_PARENTS: JsonSchema = {
  oneOf: [
    CLAIM_CASE_LESS_TRIAGE_PARENTS,
    CLAIM_RUN_ONLY_PARENTS,
    CLAIM_TASK_ONLY_PARENTS,
    CLAIM_RUN_PLUS_TASK_PARENTS,
  ],
};
