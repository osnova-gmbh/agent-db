import {
  COMPILED_CONTEXT_EXACT_CONTRACT_VERSION,
  COMPILED_CONTEXT_EXACT_LIMITS,
} from '../compiled-context-exact-types.js';
import {
  AGENTDB_ID,
  AUTHORITY_CLASS,
  NON_EMPTY_STRING,
  NON_NEGATIVE_INT,
  POSITIVE_INT,
  SHA256_SCHEMA,
  VERSION_INT,
} from './primitives.js';
import type { JsonSchema } from './types.js';
import { strictRequest } from './types.js';

export { COMPILED_CONTEXT_EXACT_CONTRACT_VERSION, COMPILED_CONTEXT_EXACT_LIMITS };

const REDACTED_COUNT: JsonSchema = {
  type: 'integer',
  minimum: 0,
  maximum: COMPILED_CONTEXT_EXACT_LIMITS.maxRedactedFieldCount,
};

const POLICY_BINDING_BASE: JsonSchema = strictRequest(
  { policyKey: NON_EMPTY_STRING(128), policyVersion: VERSION_INT },
  ['policyKey', 'policyVersion'],
);

const POLICY_BINDING_BOUND: JsonSchema = strictRequest(
  {
    policyKey: NON_EMPTY_STRING(128),
    policyVersion: VERSION_INT,
    bindingKey: NON_EMPTY_STRING(128),
    bindingVersion: VERSION_INT,
  },
  ['policyKey', 'policyVersion', 'bindingKey', 'bindingVersion'],
);

const POLICY_BINDING: JsonSchema = {
  oneOf: [POLICY_BINDING_BASE, POLICY_BINDING_BOUND],
};

const REDACTION_RESULT: JsonSchema = strictRequest(
  {
    redactedFieldCount: REDACTED_COUNT,
    redactedTokenCount: REDACTED_COUNT,
    digest: SHA256_SCHEMA,
  },
  ['redactedFieldCount', 'digest'],
);

const ITEM_VERSION: JsonSchema = strictRequest(
  {
    itemId: AGENTDB_ID,
    itemVersion: VERSION_INT,
    authorityClass: AUTHORITY_CLASS,
    sha256: SHA256_SCHEMA,
  },
  ['itemId', 'itemVersion', 'authorityClass', 'sha256'],
);

export const COMPILED_CONTEXT_EXACT_SCHEMAS = {
  CompiledContextPolicyBindingBase: POLICY_BINDING_BASE,
  CompiledContextPolicyBindingBound: POLICY_BINDING_BOUND,
  CompiledContextPolicyBindingVersion: POLICY_BINDING,
  CompiledContextRedactionResult: REDACTION_RESULT,
  CompiledContextExactRecordInput: strictRequest(
    {
      contractVersion: { type: 'string', const: COMPILED_CONTEXT_EXACT_CONTRACT_VERSION },
      manifestId: AGENTDB_ID,
      snapshotId: AGENTDB_ID,
      executionId: AGENTDB_ID,
      renderedArtifactId: AGENTDB_ID,
      renderedSha256: SHA256_SCHEMA,
      templateVersion: POSITIVE_INT,
      compilerVersion: POSITIVE_INT,
      configurationDigest: SHA256_SCHEMA,
      redactionPolicyVersion: POSITIVE_INT,
      redactionResult: { $ref: '#/components/schemas/CompiledContextRedactionResult' },
      policyBindingVersions: {
        type: 'array',
        items: { $ref: '#/components/schemas/CompiledContextPolicyBindingVersion' },
        maxItems: COMPILED_CONTEXT_EXACT_LIMITS.maxPolicyBindings,
      },
      modelId: NON_EMPTY_STRING(COMPILED_CONTEXT_EXACT_LIMITS.maxModelIdLength),
      tokenizerId: NON_EMPTY_STRING(COMPILED_CONTEXT_EXACT_LIMITS.maxModelIdLength),
      tokenCount: NON_NEGATIVE_INT,
      itemVersions: { type: 'array', items: ITEM_VERSION, maxItems: 256 },
    },
    [
      'contractVersion',
      'manifestId',
      'snapshotId',
      'renderedArtifactId',
      'renderedSha256',
      'templateVersion',
      'compilerVersion',
      'configurationDigest',
      'redactionPolicyVersion',
      'redactionResult',
      'policyBindingVersions',
      'tokenCount',
      'itemVersions',
    ],
  ),
} as const satisfies Record<string, JsonSchema>;
