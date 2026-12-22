import { expect } from 'vitest';
import { HTTP_OPERATIONS } from '../../packages/contracts/src/catalog-operations.ts';
import { getContractSchema } from '../../packages/contracts/src/index.ts';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';

/**
 * Checks a real response body against the contract schema that generated clients decode it
 * with. It covers the JSON Schema keywords the contract registry uses (packages/contracts
 * schema/types.ts) and resolves `#/components/schemas/<Name>` through the registry. It
 * returns one line per violation, so an empty list means the body conforms.
 */
const SCHEMA_REF = '#/components/schemas/';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function jsonType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function typeMatches(expected: string, actual: string): boolean {
  return expected === actual || (expected === 'number' && actual === 'integer');
}

function resolve(schema: JsonSchema): JsonSchema | string {
  if (schema.$ref === undefined) return schema;
  if (!schema.$ref.startsWith(SCHEMA_REF)) return `unsupported $ref ${schema.$ref}`;
  const name = schema.$ref.slice(SCHEMA_REF.length);
  const target = getContractSchema(name);
  return target ?? `unknown schema ${name}`;
}

function stringViolations(schema: JsonSchema, value: string, path: string): string[] {
  const out: string[] = [];
  const length = [...value].length;
  if (schema.minLength !== undefined && length < schema.minLength)
    out.push(`${path}: shorter than ${schema.minLength}`);
  if (schema.maxLength !== undefined && length > schema.maxLength)
    out.push(`${path}: longer than ${schema.maxLength}`);
  if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value))
    out.push(`${path}: does not match ${schema.pattern}`);
  if (schema.format === 'uuid' && !UUID.test(value)) out.push(`${path}: not a uuid`);
  if (schema.format === 'date-time' && (!DATE_TIME.test(value) || Number.isNaN(Date.parse(value))))
    out.push(`${path}: not a date-time`);
  return out;
}

function objectViolations(
  schema: JsonSchema,
  value: Record<string, unknown>,
  path: string,
): string[] {
  const out: string[] = [];
  const properties = schema.properties ?? {};
  for (const key of schema.required ?? [])
    if (value[key] === undefined) out.push(`${path}.${key}: required`);
  if (schema.maxProperties !== undefined && Object.keys(value).length > schema.maxProperties)
    out.push(`${path}: more than ${schema.maxProperties} properties`);
  for (const [key, child] of Object.entries(value)) {
    const childPath = `${path}.${key}`;
    if (schema.propertyNames)
      out.push(...schemaViolations(schema.propertyNames, key, `${childPath} (name)`));
    const declared = properties[key];
    if (declared) out.push(...schemaViolations(declared, child, childPath));
    else if (schema.additionalProperties === false) out.push(`${childPath}: not allowed`);
    else if (typeof schema.additionalProperties === 'object')
      out.push(...schemaViolations(schema.additionalProperties, child, childPath));
  }
  return out;
}

function arrayViolations(schema: JsonSchema, value: unknown[], path: string): string[] {
  const out: string[] = [];
  if (schema.minItems !== undefined && value.length < schema.minItems)
    out.push(`${path}: fewer than ${schema.minItems} items`);
  if (schema.maxItems !== undefined && value.length > schema.maxItems)
    out.push(`${path}: more than ${schema.maxItems} items`);
  if (schema.uniqueItems && new Set(value.map((item) => JSON.stringify(item))).size < value.length)
    out.push(`${path}: items are not unique`);
  if (schema.items)
    value.forEach((item, index) =>
      out.push(...schemaViolations(schema.items!, item, `${path}[${index}]`)),
    );
  return out;
}

export function schemaViolations(schema: JsonSchema, value: unknown, path = '$'): string[] {
  const resolved = resolve(schema);
  if (typeof resolved === 'string') return [`${path}: ${resolved}`];
  const actual = jsonType(value);
  if (actual === 'null' && resolved.nullable) return [];
  if (resolved.type !== undefined) {
    const types = Array.isArray(resolved.type) ? resolved.type : [resolved.type];
    if (!types.some((type) => typeMatches(type, actual)))
      return [`${path}: expected ${types.join('|')}, got ${actual}`];
  }
  const out: string[] = [];
  if (resolved.enum && !resolved.enum.some((option) => option === value))
    out.push(`${path}: ${JSON.stringify(value)} is not one of ${JSON.stringify(resolved.enum)}`);
  if (resolved.const !== undefined && resolved.const !== value)
    out.push(`${path}: ${JSON.stringify(value)} is not ${JSON.stringify(resolved.const)}`);
  if (typeof value === 'string') out.push(...stringViolations(resolved, value, path));
  if (typeof value === 'number') {
    if (resolved.minimum !== undefined && value < resolved.minimum)
      out.push(`${path}: below ${resolved.minimum}`);
    if (resolved.maximum !== undefined && value > resolved.maximum)
      out.push(`${path}: above ${resolved.maximum}`);
  }
  if (actual === 'array') out.push(...arrayViolations(resolved, value as unknown[], path));
  if (actual === 'object')
    out.push(...objectViolations(resolved, value as Record<string, unknown>, path));
  for (const part of resolved.allOf ?? []) out.push(...schemaViolations(part, value, path));
  if (resolved.anyOf && !resolved.anyOf.some((part) => !schemaViolations(part, value, path).length))
    out.push(`${path}: matches none of anyOf`);
  if (resolved.oneOf) {
    const matches = resolved.oneOf.filter((part) => !schemaViolations(part, value, path).length);
    if (matches.length !== 1) out.push(`${path}: matches ${matches.length} of oneOf, not 1`);
  }
  if (resolved.not && !schemaViolations(resolved.not, value, path).length)
    out.push(`${path}: matches a forbidden schema`);
  if (resolved.if && resolved.then && !schemaViolations(resolved.if, value, path).length)
    out.push(...schemaViolations(resolved.then, value, path));
  return out;
}

/** The success response schema of a catalog operation, by operationId. */
export function operationResponseSchema(operationId: string): string {
  const operation = HTTP_OPERATIONS.find((candidate) => candidate.operationId === operationId);
  if (!operation?.response) throw new Error(`no response schema for ${operationId}`);
  return operation.response;
}

/** The violations of a body against the success response of a catalog operation. */
export function operationResponseViolations(operationId: string, body: unknown): string[] {
  return schemaViolations({ $ref: SCHEMA_REF + operationResponseSchema(operationId) }, body);
}

export function expectOperationResponse(operationId: string, body: unknown): void {
  expect(
    operationResponseViolations(operationId, body),
    `${operationId} answers its ${operationResponseSchema(operationId)} contract`,
  ).toEqual([]);
}
