import { CAMEL_CASE_PAYLOAD_KEY } from '../event-payload-rules.js';
import { CASE_TYPE_LIMITS } from '../case-type-types.js';
import type { JsonSchema } from './types.js';

const FINITE_NUMBER: JsonSchema = {
  type: 'number',
  minimum: -1.7976931348623157e308,
  maximum: 1.7976931348623157e308,
};

export const CASE_BOUNDED_STATE_PROPERTY_NAMES: JsonSchema = {
  type: 'string',
  pattern: CAMEL_CASE_PAYLOAD_KEY.source,
};

function buildCaseBoundedStateValueSchema(remainingContainerDepth: number): JsonSchema {
  const leaf: JsonSchema = {
    anyOf: [
      { enum: [null] },
      { type: 'boolean' },
      FINITE_NUMBER,
      { type: 'string', maxLength: CASE_TYPE_LIMITS.maxStateStringLength },
    ],
  };
  if (remainingContainerDepth <= 0) return leaf;
  const nested = buildCaseBoundedStateValueSchema(remainingContainerDepth - 1);
  return {
    anyOf: [
      ...((leaf.anyOf ?? [leaf]) as JsonSchema[]),
      {
        type: 'array',
        maxItems: CASE_TYPE_LIMITS.maxStateArrayItems,
        items: nested,
      },
      {
        type: 'object',
        propertyNames: CASE_BOUNDED_STATE_PROPERTY_NAMES,
        additionalProperties: nested,
        maxProperties: CASE_TYPE_LIMITS.maxStateProperties,
      },
    ],
  };
}

/**
 * Bounded JSON value for operational case state.
 * Runtime depth 1..maxStateDepth allows containers only below maxStateDepth; depth
 * maxStateDepth accepts scalars only. Schema uses maxStateDepth - 1 container levels.
 */
export const CASE_BOUNDED_STATE_VALUE: JsonSchema = buildCaseBoundedStateValueSchema(
  CASE_TYPE_LIMITS.maxStateDepth - 1,
);
