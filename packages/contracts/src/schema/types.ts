/** OpenAPI 3.1 / JSON Schema draft 2020-12 compatible schema objects (no runtime validator). */
export type JsonSchema = {
  type?: string | string[];
  enum?: readonly (string | number | boolean | null)[];
  const?: string | number | boolean;
  format?: string;
  pattern?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  maxProperties?: number;
  uniqueItems?: boolean;
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  propertyNames?: JsonSchema;
  not?: JsonSchema;
  if?: JsonSchema;
  then?: JsonSchema;
  allOf?: JsonSchema[];
  anyOf?: JsonSchema[];
  $ref?: string;
  description?: string;
  nullable?: boolean;
  oneOf?: JsonSchema[];
};

export type ContractSchemaRegistry = Readonly<Record<string, JsonSchema>>;

export function strictRequest(
  properties: Record<string, JsonSchema>,
  required: string[],
): JsonSchema {
  return {
    type: 'object',
    additionalProperties: false,
    properties,
    required,
  };
}

export function strictRequestOptional(
  properties: Record<string, JsonSchema>,
  required: string[] = [],
): JsonSchema {
  return {
    type: 'object',
    additionalProperties: false,
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

/** Response bodies tolerate unknown additive fields per build spec §17. */
export function responseObject(
  properties: Record<string, JsonSchema>,
  required: string[] = [],
): JsonSchema {
  return {
    type: 'object',
    additionalProperties: true,
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}

export function ref(name: string): JsonSchema {
  return { $ref: `#/components/schemas/${name}` };
}
