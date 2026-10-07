import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import {
  API_VERSION,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
} from '../../packages/contracts/src/catalog.js';
import { getContractSchema, parseClaimResource } from '../../packages/contracts/src/index.ts';
import {
  CLAIM_FETCH_AUTHORIZATION,
  CLAIM_FETCH_OPERATION_ID,
  CLAIM_FETCH_PATH_TEMPLATE,
  CLAIM_RESOURCE_CONTRACT_VERSION,
  CLAIM_RESOURCE_LIMITS,
  type ClaimArtifactCommitment,
  type ClaimParentShape,
  type ClaimWorkParents,
} from '../../packages/contracts/src/claim-resource-types.js';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';

const CLAIM_ARTIFACT_KEYS = [
  'artifactId',
  'sha256',
  'byteLength',
  'mediaType',
  'classification',
  'classificationRegistryVersion',
] as const;

function expectStrictRequest(schema: JsonSchema): void {
  expect(schema.type).toBe('object');
  expect(schema.additionalProperties).toBe(false);
}

export function expectStrictArtifactBackedSchema(
  name: string,
  extraRequired: readonly string[],
): void {
  const schema = getContractSchema(name)!;
  expectStrictRequest(schema);
  expect(schema.allOf).toBeUndefined();
  for (const key of CLAIM_ARTIFACT_KEYS) {
    expect(schema.properties?.[key], `${name}.${key}`).toBeDefined();
    expect(schema.required).toContain(key);
  }
  for (const key of extraRequired) {
    expect(schema.properties?.[key], `${name}.${key}`).toBeDefined();
    expect(schema.required).toContain(key);
  }
}

export function expectClaimResourceHappySchemaShape(): void {
  const schema = getContractSchema('ClaimResource')!;
  const required = [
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
  ] as const;
  for (const key of required) {
    expect(schema.properties?.[key], `ClaimResource.${key}`).toBeDefined();
    expect(schema.required).toContain(key);
  }
  expect(schema.properties?.input?.$ref).toContain('ClaimInputCommitment');
  expect(schema.properties?.context?.$ref).toContain('ClaimContextDelivery');
  expect(schema.properties?.resume?.$ref).toContain('ClaimResumeState');
  expect(schema.properties?.release?.$ref).toContain('ClaimReleaseCompatibility');
  expect(parseClaimResource(baseClaimResource('run'))).toBeDefined();
}

export const TENANT = '11111111-1111-4111-8111-111111111111';
export const WORK = '22222222-2222-4222-8222-222222222222';
export const DISPATCH = '33333333-3333-4333-8333-333333333333';
export const ATTEMPT = '44444444-4444-4444-8444-444444444444';
export const RUN = '55555555-5555-4555-8555-555555555555';
export const CASE = '66666666-6666-4666-8666-666666666666';
export const TASK = '77777777-7777-4777-8777-777777777777';
export const INTAKE = '88888888-8888-4888-8888-888888888888';
export const INSTALL = '99999999-9999-4999-8999-999999999999';
export const DEF = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const VER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const DEPLOY = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const POOL = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const AGENT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const INPUT_ART = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
export const SNAPSHOT_ART = '12121212-1212-4212-8212-121212121212';
export const CHECKPOINT_ART = '13131313-1313-4313-8313-131313131313';
export const MANIFEST = '10101010-1010-4101-8101-101010101010';
export const SNAPSHOT = '20202020-2020-4202-8202-202020202020';
export const CHECKPOINT = '30303030-3030-4303-8303-303030303030';
export const PRIOR_EXEC = '40404040-4040-4404-8404-404040404040';
export const ITEM = '50505050-5050-4505-8505-505050505050';
export const ROUTE_SHA = 'c'.repeat(64);
export const TOKEN = 'b'.repeat(64);
export const LEASE = '2026-09-04T12:00:00.000Z';
export const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const ROUTE = {
  installationId: INSTALL,
  definitionId: DEF,
  versionId: VER,
  deploymentId: DEPLOY,
  poolId: POOL,
  agentPrincipalId: AGENT,
  executableSha256: ROUTE_SHA,
  manifestSha256: ROUTE_SHA,
};

export function utf8Digest(text: string): { sha256: string; byteLength: number } {
  const bytes = Buffer.from(text, 'utf8');
  return {
    sha256: createHash('sha256').update(bytes).digest('hex'),
    byteLength: bytes.length,
  };
}

function artifactCommitment(
  artifactId: string,
  text: string,
  overrides?: Partial<ClaimArtifactCommitment>,
): ClaimArtifactCommitment {
  const digest = utf8Digest(text);
  return {
    artifactId,
    sha256: digest.sha256,
    byteLength: digest.byteLength,
    mediaType: 'text/plain',
    classification: 'internal',
    classificationRegistryVersion: 1,
    ...overrides,
  };
}

function fetchRef(commitment: ClaimArtifactCommitment) {
  return {
    ...commitment,
    operationId: CLAIM_FETCH_OPERATION_ID,
    authorization: CLAIM_FETCH_AUTHORIZATION,
    pathTemplate: CLAIM_FETCH_PATH_TEMPLATE,
  };
}

const INPUT_TEXT = 'hello world';
const SNAPSHOT_TEXT = 'compiled context';
const CHECKPOINT_TEXT = '{"format":"agentdb.checkpoint.v1"}';

const inputCommitment = artifactCommitment(INPUT_ART, INPUT_TEXT);
const snapshotCommitment = artifactCommitment(SNAPSHOT_ART, SNAPSHOT_TEXT);
const checkpointCommitment = artifactCommitment(CHECKPOINT_ART, CHECKPOINT_TEXT);

const INPUT = {
  ...inputCommitment,
  delivery: { inlineUtf8: INPUT_TEXT },
};

const CONTEXT = {
  manifest: {
    manifestId: MANIFEST,
    maxClassification: 'internal' as const,
    classificationRegistryVersion: 1,
    itemCount: 1,
    byteLength: snapshotCommitment.byteLength,
    items: [
      {
        itemId: ITEM,
        itemVersion: 1,
        authorityClass: 'evidence' as const,
        position: 1,
      },
    ],
  },
  snapshot: {
    ...snapshotCommitment,
    snapshotId: SNAPSHOT,
    manifestId: MANIFEST,
    provenance: {
      compilerVersion: 1,
      configurationDigest: ROUTE_SHA,
      redactionPolicyVersion: 1,
    },
    delivery: { inlineUtf8: SNAPSHOT_TEXT },
    itemVersions: [
      {
        itemId: ITEM,
        itemVersion: 1,
        authorityClass: 'evidence' as const,
        sha256: ROUTE_SHA,
      },
    ],
  },
};

const RELEASE = {
  productVersion: PRODUCT_VERSION,
  apiVersion: API_VERSION,
  schemaSurface: SCHEMA_SURFACE,
  queueSurface: QUEUE_SURFACE,
  sdkSurface: SDK_SURFACE,
  claimPayloadVersion: CLAIM_RESOURCE_LIMITS.claimPayloadVersion,
};

function parentsFor(shape: ClaimParentShape, triage = false): ClaimWorkParents {
  if (shape === 'run') {
    return triage
      ? { parentShape: 'run', runId: RUN, intakeId: INTAKE }
      : { parentShape: 'run', runId: RUN };
  }
  if (shape === 'task') return { parentShape: 'task', caseId: CASE, taskId: TASK };
  return { parentShape: 'run_plus_task', runId: RUN, caseId: CASE, taskId: TASK };
}

export function baseClaimResource(
  parentShape: ClaimParentShape,
  options?: { triage?: boolean; resume?: boolean; additive?: Record<string, unknown> },
) {
  const parents = parentsFor(parentShape, options?.triage);
  const body: Record<string, unknown> = {
    contractVersion: CLAIM_RESOURCE_CONTRACT_VERSION,
    tenantId: TENANT,
    tenantDerived: true,
    principalId: AGENT,
    effectiveCapabilities: [],
    workItemId: WORK,
    dispatchId: DISPATCH,
    attemptId: ATTEMPT,
    generation: 1,
    token: TOKEN,
    leaseExpiresAt: LEASE,
    route: ROUTE,
    parentShape,
    parents,
    input: INPUT,
    context: CONTEXT,
    release: RELEASE,
    ...(parentShape === 'task' ? {} : { runId: RUN }),
    ...(options?.resume
      ? {
          resume: {
            ...checkpointCommitment,
            checkpointId: CHECKPOINT,
            checkpointFormat: 'agentdb.checkpoint.v1',
            priorExecutionId: PRIOR_EXEC,
            delivery: { inlineUtf8: CHECKPOINT_TEXT },
          },
        }
      : {}),
    ...(options?.additive ?? {}),
  };
  return body;
}

export { fetchRef, inputCommitment, snapshotCommitment, checkpointCommitment, INPUT_TEXT };
