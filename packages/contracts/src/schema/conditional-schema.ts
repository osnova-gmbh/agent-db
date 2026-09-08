import type { JsonSchema } from './types.js';

/** Conditional fragment for allOf; does not set additionalProperties. */
export function conditionalFragment(schema: JsonSchema): JsonSchema {
  return schema;
}

export function ifThen(ifSchema: JsonSchema, thenSchema: JsonSchema): JsonSchema {
  return conditionalFragment({ if: ifSchema, then: thenSchema });
}
