import { CAMEL_CASE_PAYLOAD_KEY } from '../event-payload-rules.js';
import { SIGNAL_INSTANCE_LIMITS } from '../signal-instance-types.js';
import type { JsonSchema } from './types.js';

const FINITE_NUMBER: JsonSchema = {
  type: 'number',
  minimum: -1.7976931348623157e308,
  maximum: 1.7976931348623157e308,
};

export const SIGNAL_DETAILS_PROPERTY_NAMES: JsonSchema = {
  type: 'string',
  pattern: CAMEL_CASE_PAYLOAD_KEY.source,
};

function buildSignalBoundedDetailsValueSchema(remainingContainerDepth: number): JsonSchema {
  const leaf: JsonSchema = {
    anyOf: [
      { enum: [null] },
      { type: 'boolean' },
      FINITE_NUMBER,
      { type: 'string', maxLength: SIGNAL_INSTANCE_LIMITS.maxDetailsStringLength },
    ],
  };
  if (remainingContainerDepth <= 0) return leaf;
  const nested = buildSignalBoundedDetailsValueSchema(remainingContainerDepth - 1);
  return {
    anyOf: [
      ...((leaf.anyOf ?? [leaf]) as JsonSchema[]),
      {
        type: 'array',
        maxItems: SIGNAL_INSTANCE_LIMITS.maxDetailsArrayItems,
        items: nested,
      },
      {
        type: 'object',
        propertyNames: SIGNAL_DETAILS_PROPERTY_NAMES,
        additionalProperties: nested,
        maxProperties: SIGNAL_INSTANCE_LIMITS.maxDetailsProperties,
      },
    ],
  };
}

/**
 * Bounded JSON value for normalized signal details.
 * Runtime depth 1..maxDetailsDepth allows containers only below maxDetailsDepth; depth
 * maxDetailsDepth accepts scalars only. Schema uses maxDetailsDepth - 1 container levels.
 */
export const SIGNAL_BOUNDED_DETAILS_VALUE: JsonSchema = buildSignalBoundedDetailsValueSchema(
  SIGNAL_INSTANCE_LIMITS.maxDetailsDepth - 1,
);

export const SIGNAL_DETAILS_OBJECT: JsonSchema = {
  type: 'object',
  propertyNames: SIGNAL_DETAILS_PROPERTY_NAMES,
  additionalProperties: { $ref: '#/components/schemas/SignalBoundedDetailsValue' },
  maxProperties: SIGNAL_INSTANCE_LIMITS.maxDetailsProperties,
};
