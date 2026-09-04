import { EXACT_UNPADDED_STRING_PATTERN } from '../signal-exact-string.js';
import { SIGNAL_TYPE_KEY_PATTERN } from '../signal-key.js';
import { NORMALIZED_CODE_PATTERN, NORMALIZED_CODE_MAX_LENGTH } from '../normalized-code.js';
import { SIGNAL_TYPE_CONTRACT_VERSION, SIGNAL_TYPE_LIMITS } from '../signal-type-types.js';
import { ifThen } from './conditional-schema.js';
import { SHA256_SCHEMA, VERSION_INT } from './primitives.js';
import type { ContractSchemaRegistry, JsonSchema } from './types.js';
import { strictRequest } from './types.js';

export { EXACT_UNPADDED_STRING_PATTERN } from '../signal-exact-string.js';
export { SIGNAL_TYPE_CONTRACT_VERSION, SIGNAL_TYPE_LIMITS };

export const SIGNAL_TYPE_KEY_SCHEMA: JsonSchema = {
  type: 'string',
  pattern: SIGNAL_TYPE_KEY_PATTERN,
  minLength: 2,
  maxLength: SIGNAL_TYPE_LIMITS.maxTypeKeyLength,
};

export const EXACT_UNPADDED_STRING = (maxLength: number): JsonSchema => ({
  type: 'string',
  minLength: 1,
  maxLength,
  pattern: EXACT_UNPADDED_STRING_PATTERN,
});

export const SIGNAL_SEVERITY = {
  type: 'string',
  enum: ['low', 'medium', 'high', 'critical'],
} as const;

export const SIGNAL_RECOVERABILITY = {
  type: 'string',
  enum: [
    'automatic_retry',
    'agent_replan',
    'requires_user_input',
    'requires_operator',
    'nonrecoverable',
  ],
} as const;

export const SIGNAL_COMPATIBILITY_MODE = {
  type: 'string',
  enum: ['initial', 'additive', 'breaking'],
} as const;

const NULL_SCHEMA: JsonSchema = { enum: [null] };

const COMPATIBILITY_BASE: JsonSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    mode: SIGNAL_COMPATIBILITY_MODE,
    replacesTypeVersion: { oneOf: [VERSION_INT, NULL_SCHEMA] },
  },
  required: ['mode'],
};

export const SIGNAL_TYPE_SCHEMAS: ContractSchemaRegistry = {
  SignalSchemaRef: strictRequest(
    {
      schemaKey: SIGNAL_TYPE_KEY_SCHEMA,
      schemaVersion: VERSION_INT,
      schemaSha256: SHA256_SCHEMA,
    },
    ['schemaKey', 'schemaVersion', 'schemaSha256'],
  ),
  SignalTypeCompatibility: {
    ...COMPATIBILITY_BASE,
    allOf: [
      ifThen(
        { properties: { mode: { const: 'initial' } }, required: ['mode'] },
        { properties: { replacesTypeVersion: { oneOf: [NULL_SCHEMA] } } },
      ),
      ifThen(
        { properties: { mode: { enum: ['additive', 'breaking'] } }, required: ['mode'] },
        {
          required: ['replacesTypeVersion'],
          properties: { replacesTypeVersion: VERSION_INT },
        },
      ),
    ],
  },
  SignalTypeVersionInput: strictRequest(
    {
      contractVersion: { type: 'string', const: SIGNAL_TYPE_CONTRACT_VERSION },
      signalTypeKey: SIGNAL_TYPE_KEY_SCHEMA,
      displayName: EXACT_UNPADDED_STRING(SIGNAL_TYPE_LIMITS.maxDisplayNameLength),
      typeVersion: VERSION_INT,
      inputSchema: { $ref: '#/components/schemas/SignalSchemaRef' },
      outputSchema: { $ref: '#/components/schemas/SignalSchemaRef' },
      defaultSeverity: SIGNAL_SEVERITY,
      defaultRecoverability: SIGNAL_RECOVERABILITY,
      normalizerKey: SIGNAL_TYPE_KEY_SCHEMA,
      normalizerVersion: VERSION_INT,
      compatibility: { $ref: '#/components/schemas/SignalTypeCompatibility' },
      defaultClassification: { $ref: '#/components/schemas/EventClassificationCommitment' },
      defaultRetention: { $ref: '#/components/schemas/EventRetentionCommitment' },
    },
    [
      'contractVersion',
      'signalTypeKey',
      'displayName',
      'typeVersion',
      'inputSchema',
      'outputSchema',
      'defaultSeverity',
      'defaultRecoverability',
      'normalizerKey',
      'normalizerVersion',
      'compatibility',
      'defaultClassification',
      'defaultRetention',
    ],
  ),
};

export const NORMALIZED_CODE_SCHEMA: JsonSchema = {
  type: 'string',
  pattern: NORMALIZED_CODE_PATTERN,
  minLength: 1,
  maxLength: NORMALIZED_CODE_MAX_LENGTH,
};
