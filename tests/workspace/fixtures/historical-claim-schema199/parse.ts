// Frozen schema-199 fixture parser; see README.md for provenance and scope.
import {
  API_VERSION,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
} from './catalog.js';
import {
  CLAIM_RESOURCE_CONTRACT_VERSION,
  CLAIM_RESOURCE_LIMITS,
  FORBIDDEN_CLAIM_QUEUE_FIELDS,
  type ClaimEffectiveCapability,
  type ClaimImmutableRoute,
  type ClaimModelSpend,
  type ClaimParentShape,
  type ClaimReleaseCompatibility,
  type ClaimResource,
  type ClaimResumeState,
  type ClaimWorkParents,
} from './types.js';
import { parseClaimContextDelivery } from '../../../../packages/contracts/src/claim-resource-parse-context.js';
import { QUEUE_DELIVERY_CONTRACT_VERSION } from '../../../../packages/contracts/src/queue-delivery-contract.js';
import {
  parseClaimArtifactCommitment,
  parseClaimDeliverableContent,
  parseClaimExactCommitment,
} from '../../../../packages/contracts/src/claim-resource-parse-commitment.js';
import {
  asRecord,
  assertExactKeys,
  requirePositiveInt,
  requireString,
  requireUtcTimestamp,
  requireUuid,
  SHA256,
} from '../../../../packages/contracts/src/event-parse-primitives.js';
import { requireExactEnum } from '../../../../packages/contracts/src/signal-exact-string.js';

export {
  parseClaimArtifactCommitment,
  parseClaimAuthorizedFetchRef,
  parseClaimDeliverableContent,
  parseClaimExactCommitment,
} from '../../../../packages/contracts/src/claim-resource-parse-commitment.js';
export { parseClaimContextDelivery } from '../../../../packages/contracts/src/claim-resource-parse-context.js';

const PARENT_SHAPES = new Set<ClaimParentShape>(['run', 'task', 'run_plus_task']);
const CHECKPOINT_FORMATS = new Set<ClaimResumeState['checkpointFormat']>([
  'agentdb.checkpoint.v1',
  'agentdb.checkpoint.v2',
]);

const FORBIDDEN_STORAGE_KEYS = ['handle', 'storageHandle', 'uploadUrl', 'downloadUrl'] as const;
const DECIMAL = /^(0|[1-9][0-9]{0,23})(\.[0-9]{1,12})?$/;
const SIGNED_DECIMAL = /^-?(0|[1-9][0-9]{0,23})(\.[0-9]{1,12})?$/;

function parseModelSpendClaim(value: unknown, runId: string): ClaimModelSpend {
  const record = asRecord(value);
  assertExactKeys(record, [
    'runId',
    'installationId',
    'settingsVersionId',
    'settingsSha256',
    'priceVersion',
    'currency',
    'cap',
    'spent',
    'outstanding',
    'available',
  ]);
  if (requireUuid(record, 'runId') !== runId) throw new Error('validation_failed');
  const settingId = record['settingsVersionId'];
  const settingHash = record['settingsSha256'];
  const priceVersion = record['priceVersion'];
  const currency = record['currency'];
  if ((settingId === null) !== (settingHash === null)) throw new Error('validation_failed');
  if ((settingId === null) !== (priceVersion === null)) throw new Error('validation_failed');
  if ((settingId === null) !== (currency === null)) throw new Error('validation_failed');
  if (settingId !== null) requireUuid(record, 'settingsVersionId');
  if (settingHash !== null && (typeof settingHash !== 'string' || !SHA256.test(settingHash)))
    throw new Error('validation_failed');
  if (
    priceVersion !== null &&
    (typeof priceVersion !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,127}$/.test(priceVersion))
  )
    throw new Error('validation_failed');
  if (currency !== null && (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)))
    throw new Error('validation_failed');
  for (const key of ['cap', 'spent', 'outstanding'] as const) {
    if (typeof record[key] !== 'string' || !DECIMAL.test(record[key]))
      throw new Error('validation_failed');
  }
  if (typeof record['available'] !== 'string' || !SIGNED_DECIMAL.test(record['available']))
    throw new Error('validation_failed');
  return {
    runId,
    installationId: requireUuid(record, 'installationId'),
    settingsVersionId: settingId as string | null,
    settingsSha256: settingHash as string | null,
    priceVersion: priceVersion as string | null,
    currency: currency as string | null,
    cap: record['cap'] as string,
    spent: record['spent'] as string,
    outstanding: record['outstanding'] as string,
    available: record['available'],
  };
}

function requireSha256(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key, 64);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value.toLowerCase();
}

function rejectForbiddenStorage(record: Record<string, unknown>): void {
  for (const key of FORBIDDEN_STORAGE_KEYS) {
    if (key in record) throw new Error('validation_failed');
  }
}

export function parseClaimImmutableRoute(value: unknown): ClaimImmutableRoute {
  const record = asRecord(value);
  assertExactKeys(record, [
    'installationId',
    'definitionId',
    'versionId',
    'deploymentId',
    'poolId',
    'agentPrincipalId',
    'executableSha256',
    'manifestSha256',
  ]);
  return {
    installationId: requireUuid(record, 'installationId'),
    definitionId: requireUuid(record, 'definitionId'),
    versionId: requireUuid(record, 'versionId'),
    deploymentId: requireUuid(record, 'deploymentId'),
    poolId: requireUuid(record, 'poolId'),
    agentPrincipalId: requireUuid(record, 'agentPrincipalId'),
    executableSha256: requireSha256(record, 'executableSha256'),
    manifestSha256: requireSha256(record, 'manifestSha256'),
  };
}

function parseResumeState(value: unknown): ClaimResumeState {
  const record = asRecord(value);
  assertExactKeys(record, [
    'artifactId',
    'sha256',
    'byteLength',
    'mediaType',
    'classification',
    'classificationRegistryVersion',
    'checkpointId',
    'checkpointFormat',
    'priorExecutionId',
    'delivery',
  ]);
  rejectForbiddenStorage(record);
  const commitment = parseClaimArtifactCommitment({
    artifactId: record['artifactId'],
    sha256: record['sha256'],
    byteLength: record['byteLength'],
    mediaType: record['mediaType'],
    classification: record['classification'],
    classificationRegistryVersion: record['classificationRegistryVersion'],
  });
  if (record['delivery'] === undefined) throw new Error('validation_failed');
  const delivery = parseClaimDeliverableContent(record['delivery'], commitment);
  return {
    ...commitment,
    checkpointId: requireUuid(record, 'checkpointId'),
    checkpointFormat: requireExactEnum(record, 'checkpointFormat', CHECKPOINT_FORMATS),
    priorExecutionId: requireUuid(record, 'priorExecutionId'),
    delivery,
  };
}

function parseReleaseCompatibility(value: unknown): ClaimReleaseCompatibility {
  const record = asRecord(value);
  assertExactKeys(record, [
    'productVersion',
    'apiVersion',
    'schemaSurface',
    'queueSurface',
    'sdkSurface',
    'claimPayloadVersion',
  ]);
  if (record['productVersion'] !== PRODUCT_VERSION) throw new Error('validation_failed');
  if (record['apiVersion'] !== API_VERSION) throw new Error('validation_failed');
  if (record['schemaSurface'] !== SCHEMA_SURFACE) throw new Error('validation_failed');
  if (record['queueSurface'] !== QUEUE_SURFACE) throw new Error('validation_failed');
  if (record['sdkSurface'] !== SDK_SURFACE) throw new Error('validation_failed');
  if (record['claimPayloadVersion'] !== CLAIM_RESOURCE_LIMITS.claimPayloadVersion) {
    throw new Error('validation_failed');
  }
  return {
    productVersion: PRODUCT_VERSION,
    apiVersion: API_VERSION,
    schemaSurface: SCHEMA_SURFACE,
    queueSurface: QUEUE_SURFACE,
    sdkSurface: SDK_SURFACE,
    claimPayloadVersion: CLAIM_RESOURCE_LIMITS.claimPayloadVersion,
  };
}

const CAPABILITY_NAME = /^[a-z][a-z0-9._-]{1,127}$/;
const MODULE_KEY = /^[a-z][a-z0-9._-]{1,95}$/;

export function parseClaimEffectiveCapabilities(value: unknown): ClaimEffectiveCapability[] {
  if (!Array.isArray(value) || value.length > CLAIM_RESOURCE_LIMITS.maxEffectiveCapabilities) {
    throw new Error('validation_failed');
  }
  const seen = new Set<string>();
  const parsed = value.map((item): ClaimEffectiveCapability => {
    const record = asRecord(item);
    assertExactKeys(record, ['name', 'scope']);
    const name = requireString(record, 'name', 128);
    if (name !== record['name'] || !CAPABILITY_NAME.test(name)) {
      throw new Error('validation_failed');
    }
    const scope = asRecord(record['scope']);
    assertExactKeys(scope, ['moduleKey']);
    let parsedScope: ClaimEffectiveCapability['scope'] = {};
    if ('moduleKey' in scope) {
      const moduleKey = requireString(scope, 'moduleKey', 96);
      if (moduleKey !== scope['moduleKey'] || !MODULE_KEY.test(moduleKey)) {
        throw new Error('validation_failed');
      }
      parsedScope = { moduleKey };
    }
    const identity = `${name}\u0000${'moduleKey' in parsedScope ? parsedScope.moduleKey : ''}`;
    if (seen.has(identity)) throw new Error('validation_failed');
    seen.add(identity);
    return { name, scope: parsedScope };
  });
  if (
    new TextEncoder().encode(JSON.stringify(parsed)).length >
    CLAIM_RESOURCE_LIMITS.maxEffectiveCapabilitiesUtf8Bytes
  ) {
    throw new Error('validation_failed');
  }
  return parsed;
}

function hasUuid(record: Record<string, unknown>, key: string): boolean {
  return record[key] !== undefined;
}

export function parseClaimWorkParents(value: unknown): ClaimWorkParents {
  const record = asRecord(value);
  assertExactKeys(record, ['parentShape', 'runId', 'caseId', 'taskId', 'intakeId']);
  const parentShape = requireExactEnum(record, 'parentShape', PARENT_SHAPES);
  const runId = hasUuid(record, 'runId') ? requireUuid(record, 'runId') : undefined;
  const caseId = hasUuid(record, 'caseId') ? requireUuid(record, 'caseId') : undefined;
  const taskId = hasUuid(record, 'taskId') ? requireUuid(record, 'taskId') : undefined;
  const intakeId = hasUuid(record, 'intakeId') ? requireUuid(record, 'intakeId') : undefined;

  if (parentShape === 'run') {
    if (!runId) throw new Error('validation_failed');
    if (caseId || taskId) throw new Error('validation_failed');
    if (intakeId) return { parentShape, runId, intakeId };
    return { parentShape, runId };
  }
  if (parentShape === 'task') {
    if (!caseId || !taskId || runId || intakeId) throw new Error('validation_failed');
    return { parentShape, caseId, taskId };
  }
  if (!runId || !caseId || !taskId || intakeId) throw new Error('validation_failed');
  return { parentShape, runId, caseId, taskId };
}

function rejectQueuePayloadFields(record: Record<string, unknown>): void {
  for (const key of FORBIDDEN_CLAIM_QUEUE_FIELDS) {
    if (key in record) throw new Error('validation_failed');
  }
}

function requireToken(record: Record<string, unknown>): string {
  const token = requireString(record, 'token', 64);
  if (!SHA256.test(token)) throw new Error('validation_failed');
  return token;
}

function parseDelivery(value: unknown, attemptId: string, token: string) {
  const record = asRecord(value);
  assertExactKeys(record, [
    'contractVersion',
    'jobId',
    'deliveryGeneration',
    'businessKey',
    'attemptId',
    'token',
  ]);
  if (record['contractVersion'] !== QUEUE_DELIVERY_CONTRACT_VERSION) {
    throw new Error('validation_failed');
  }
  const deliveryGeneration = record['deliveryGeneration'];
  if (!Number.isInteger(deliveryGeneration) || (deliveryGeneration as number) < 0) {
    throw new Error('validation_failed');
  }
  const delivery = {
    contractVersion: QUEUE_DELIVERY_CONTRACT_VERSION,
    jobId: requireUuid(record, 'jobId'),
    deliveryGeneration: deliveryGeneration as number,
    businessKey: requireString(record, 'businessKey', 512),
    attemptId: requireUuid(record, 'attemptId'),
    token: requireToken(record),
  };
  if (delivery.attemptId !== attemptId || delivery.token !== token) {
    throw new Error('validation_failed');
  }
  return delivery;
}

export function parseClaimResource(value: unknown): ClaimResource {
  const record = asRecord(value);
  rejectQueuePayloadFields(record);
  rejectForbiddenStorage(record);
  if (record['contractVersion'] !== CLAIM_RESOURCE_CONTRACT_VERSION) {
    throw new Error('validation_failed');
  }
  if (record['tenantDerived'] !== true) throw new Error('validation_failed');

  const parentShape = requireExactEnum(record, 'parentShape', PARENT_SHAPES);
  const parents = parseClaimWorkParents(record['parents']);
  if (parents.parentShape !== parentShape) throw new Error('validation_failed');

  const claim: ClaimResource = {
    contractVersion: CLAIM_RESOURCE_CONTRACT_VERSION,
    tenantId: requireUuid(record, 'tenantId'),
    tenantDerived: true,
    principalId: requireUuid(record, 'principalId'),
    effectiveCapabilities: parseClaimEffectiveCapabilities(record['effectiveCapabilities']),
    workItemId: requireUuid(record, 'workItemId'),
    dispatchId: requireUuid(record, 'dispatchId'),
    attemptId: requireUuid(record, 'attemptId'),
    generation: requirePositiveInt(record, 'generation'),
    token: requireToken(record),
    leaseExpiresAt: requireUtcTimestamp(record, 'leaseExpiresAt'),
    route: parseClaimImmutableRoute(record['route']),
    parentShape,
    parents,
    input: parseClaimExactCommitment(record['input']),
    context: parseClaimContextDelivery(record['context']),
    release: parseReleaseCompatibility(record['release']),
  };
  if (claim.principalId !== claim.route.agentPrincipalId) throw new Error('validation_failed');

  if (record['delivery'] !== undefined) {
    claim.delivery = parseDelivery(record['delivery'], claim.attemptId, claim.token);
  }

  if (parentShape === 'task') {
    if ('runId' in record) throw new Error('validation_failed');
    if ('modelSpend' in record) throw new Error('validation_failed');
  } else {
    claim.runId = requireUuid(record, 'runId');
    const expectedRunId =
      parents.parentShape === 'run' || parents.parentShape === 'run_plus_task'
        ? parents.runId
        : undefined;
    if (!expectedRunId || claim.runId !== expectedRunId) throw new Error('validation_failed');
    if (record['modelSpend'] !== undefined) {
      claim.modelSpend = parseModelSpendClaim(record['modelSpend'], claim.runId);
    }
  }

  if (record['processing'] !== undefined) {
    const p = asRecord(record['processing']);
    const sha = requireString(p, 'contentSha256', 64);
    const configurationSha = requireString(p, 'configurationSha256', 64);
    if (!SHA256.test(sha) || !SHA256.test(configurationSha)) throw new Error('validation_failed');
    claim.processing = {
      processingId: requireUuid(p, 'processingId'),
      namespace: requireString(p, 'namespace', 128),
      contentSha256: sha,
      configurationSha256: configurationSha,
      sourceArtifactId: requireUuid(p, 'sourceArtifactId'),
      attempts: requirePositiveInt(p, 'attempts'),
      maxAttempts: requirePositiveInt(p, 'maxAttempts'),
    };
  }
  if (record['resume'] !== undefined) {
    claim.resume = parseResumeState(record['resume']);
  }

  return claim;
}
