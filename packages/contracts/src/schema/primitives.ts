import { SLUG, SHA256 } from '../parse.js';
import type { JsonSchema } from './types.js';

export const AGENTDB_ID: JsonSchema = {
  type: 'string',
  format: 'uuid',
  minLength: 36,
  maxLength: 36,
};

export const ISO_TIMESTAMP: JsonSchema = {
  type: 'string',
  format: 'date-time',
  minLength: 20,
  maxLength: 40,
};

export const SLUG_SCHEMA: JsonSchema = {
  type: 'string',
  pattern: SLUG.source,
  minLength: 2,
  maxLength: 63,
};

export const SHA256_SCHEMA: JsonSchema = {
  type: 'string',
  pattern: SHA256.source,
  minLength: 64,
  maxLength: 64,
};

export const NON_EMPTY_STRING = (maxLength: number): JsonSchema => ({
  type: 'string',
  minLength: 1,
  maxLength,
});

export const OPTIONAL_STRING = (maxLength: number): JsonSchema => ({
  type: 'string',
  minLength: 1,
  maxLength,
});

export const POSITIVE_INT: JsonSchema = {
  type: 'integer',
  minimum: 1,
};

export const NON_NEGATIVE_INT: JsonSchema = {
  type: 'integer',
  minimum: 0,
};

export const VERSION_INT: JsonSchema = {
  type: 'integer',
  minimum: 1,
  maximum: 2_147_483_647,
};

export const CLASSIFICATION: JsonSchema = {
  type: 'string',
  enum: ['public', 'internal', 'confidential', 'restricted'],
};

export const AUTHORITY_CLASS: JsonSchema = {
  type: 'string',
  enum: ['typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries'],
};

export const PRINCIPAL_KIND: JsonSchema = {
  type: 'string',
  enum: ['user', 'agent', 'service'],
};

export const MEMBERSHIP_ROLE: JsonSchema = {
  type: 'string',
  enum: ['tenant_admin', 'member', 'viewer'],
};

export const PARTICIPANT_ROLE: JsonSchema = {
  type: 'string',
  enum: ['owner', 'member', 'completer'],
};

export const RUN_PERMISSION: JsonSchema = {
  type: 'string',
  enum: ['run.read', 'run.events', 'run.result', 'run.cancel', 'run.grant'],
};

export const CASE_LIFECYCLE_TRANSITION: JsonSchema = {
  type: 'string',
  enum: ['open', 'waiting'],
};

export const TASK_LIFECYCLE: JsonSchema = {
  type: 'string',
  enum: ['blocked', 'ready', 'in_progress', 'waiting', 'completed', 'failed', 'cancelled'],
};

export const WAIT_KIND: JsonSchema = {
  type: 'string',
  enum: ['time', 'human', 'api'],
};

export const EXECUTION_LIFECYCLE: JsonSchema = {
  type: 'string',
  enum: ['succeeded', 'failed', 'interrupted'],
};

export const ACTION_CALLBACK_RESULT: JsonSchema = {
  type: 'string',
  enum: ['succeeded', 'failed'],
};

export const ERROR_DETAIL_VALUE: JsonSchema = {
  oneOf: [
    { type: 'string', maxLength: 256 },
    { type: 'integer' },
    { type: 'boolean' },
    { type: 'null' },
  ],
};

export const BOUNDED_ERROR_DETAILS: JsonSchema = {
  type: 'object',
  additionalProperties: ERROR_DETAIL_VALUE,
  maxProperties: 16,
};
