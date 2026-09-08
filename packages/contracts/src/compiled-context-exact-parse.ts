import type {
  CompiledContextExactRecordInput,
  CompiledContextPolicyBindingVersion,
  CompiledContextRedactionResult,
} from './compiled-context-exact-types.js';
import {
  COMPILED_CONTEXT_EXACT_CONTRACT_VERSION,
  COMPILED_CONTEXT_EXACT_LIMITS,
} from './compiled-context-exact-types.js';
import type { ClaimContextSnapshotItemVersion } from './claim-resource-types.js';
import {
  asRecord,
  assertExactKeys,
  requireNonNegativeInt,
  requirePositiveInt,
  requireString,
  requireUuid,
  requireVersionInt,
  SHA256,
} from './event-parse-primitives.js';
import { requireExactEnum } from './signal-exact-string.js';

const AUTHORITY_CLASSES = new Set<ClaimContextSnapshotItemVersion['authorityClass']>([
  'typed_state',
  'command_guards',
  'user_request',
  'evidence',
  'preferences',
  'summaries',
]);

function requireSha256(record: Record<string, unknown>, key: string): string {
  const value = requireString(record, key, 64);
  if (!SHA256.test(value)) throw new Error('validation_failed');
  return value.toLowerCase();
}

function parsePolicyBinding(value: unknown): CompiledContextPolicyBindingVersion {
  const record = asRecord(value);
  const hasBindingKey = record['bindingKey'] !== undefined;
  const hasBindingVersion = record['bindingVersion'] !== undefined;
  if (hasBindingKey !== hasBindingVersion) throw new Error('validation_failed');
  if (hasBindingKey) {
    assertExactKeys(record, ['policyKey', 'policyVersion', 'bindingKey', 'bindingVersion']);
    return {
      policyKey: requireString(record, 'policyKey', 128),
      policyVersion: requireVersionInt(record, 'policyVersion'),
      bindingKey: requireString(record, 'bindingKey', 128),
      bindingVersion: requireVersionInt(record, 'bindingVersion'),
    };
  }
  assertExactKeys(record, ['policyKey', 'policyVersion']);
  return {
    policyKey: requireString(record, 'policyKey', 128),
    policyVersion: requireVersionInt(record, 'policyVersion'),
  };
}

function parseRedactionResult(value: unknown): CompiledContextRedactionResult {
  const record = asRecord(value);
  assertExactKeys(record, ['redactedFieldCount', 'redactedTokenCount', 'digest']);
  const result: CompiledContextRedactionResult = {
    redactedFieldCount: requireNonNegativeInt(record, 'redactedFieldCount'),
    digest: requireSha256(record, 'digest'),
  };
  if (result.redactedFieldCount > COMPILED_CONTEXT_EXACT_LIMITS.maxRedactedFieldCount) {
    throw new Error('validation_failed');
  }
  if (record['redactedTokenCount'] !== undefined) {
    result.redactedTokenCount = requireNonNegativeInt(record, 'redactedTokenCount');
    if (result.redactedTokenCount > COMPILED_CONTEXT_EXACT_LIMITS.maxRedactedFieldCount) {
      throw new Error('validation_failed');
    }
  }
  return result;
}

function parseItemVersion(value: unknown): ClaimContextSnapshotItemVersion {
  const record = asRecord(value);
  assertExactKeys(record, ['itemId', 'itemVersion', 'authorityClass', 'sha256']);
  return {
    itemId: requireUuid(record, 'itemId'),
    itemVersion: requireVersionInt(record, 'itemVersion'),
    authorityClass: requireExactEnum(record, 'authorityClass', AUTHORITY_CLASSES),
    sha256: requireSha256(record, 'sha256'),
  };
}

export function parseCompiledContextExactRecordInput(
  value: unknown,
): CompiledContextExactRecordInput {
  const record = asRecord(value);
  if (record['contractVersion'] !== COMPILED_CONTEXT_EXACT_CONTRACT_VERSION) {
    throw new Error('validation_failed');
  }
  assertExactKeys(record, [
    'contractVersion',
    'manifestId',
    'snapshotId',
    'executionId',
    'renderedArtifactId',
    'renderedSha256',
    'templateVersion',
    'compilerVersion',
    'configurationDigest',
    'redactionPolicyVersion',
    'redactionResult',
    'policyBindingVersions',
    'modelId',
    'tokenizerId',
    'tokenCount',
    'itemVersions',
  ]);
  const bindingsRaw = record['policyBindingVersions'];
  if (
    !Array.isArray(bindingsRaw) ||
    bindingsRaw.length > COMPILED_CONTEXT_EXACT_LIMITS.maxPolicyBindings
  ) {
    throw new Error('validation_failed');
  }
  const itemVersionsRaw = record['itemVersions'];
  if (!Array.isArray(itemVersionsRaw) || itemVersionsRaw.length > 256) {
    throw new Error('validation_failed');
  }
  const input: CompiledContextExactRecordInput = {
    contractVersion: COMPILED_CONTEXT_EXACT_CONTRACT_VERSION,
    manifestId: requireUuid(record, 'manifestId'),
    snapshotId: requireUuid(record, 'snapshotId'),
    renderedArtifactId: requireUuid(record, 'renderedArtifactId'),
    renderedSha256: requireSha256(record, 'renderedSha256'),
    templateVersion: requirePositiveInt(record, 'templateVersion'),
    compilerVersion: requirePositiveInt(record, 'compilerVersion'),
    configurationDigest: requireSha256(record, 'configurationDigest'),
    redactionPolicyVersion: requirePositiveInt(record, 'redactionPolicyVersion'),
    redactionResult: parseRedactionResult(record['redactionResult']),
    policyBindingVersions: bindingsRaw.map(parsePolicyBinding),
    tokenCount: requireNonNegativeInt(record, 'tokenCount'),
    itemVersions: itemVersionsRaw.map(parseItemVersion),
  };
  if (record['executionId'] !== undefined) {
    input.executionId = requireUuid(record, 'executionId');
  }
  if (record['modelId'] !== undefined) {
    input.modelId = requireString(
      record,
      'modelId',
      COMPILED_CONTEXT_EXACT_LIMITS.maxModelIdLength,
    );
  }
  if (record['tokenizerId'] !== undefined) {
    input.tokenizerId = requireString(
      record,
      'tokenizerId',
      COMPILED_CONTEXT_EXACT_LIMITS.maxModelIdLength,
    );
  }
  return input;
}
