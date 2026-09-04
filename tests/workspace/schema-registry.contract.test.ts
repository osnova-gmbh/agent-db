import { describe, expect, it } from 'vitest';
import {
  collectCatalogSchemaNames,
  CONTRACT_SCHEMA_REGISTRY,
  getContractSchema,
  parseAcceptQueryRequest,
  parseCreateTenantRequest,
  parseFinalizeArtifactUploadRequest,
  parsePrepareActionRequest,
} from '../../packages/contracts/src/index.ts';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';

function isEmptyObjectSchema(schema: JsonSchema): boolean {
  if (schema.$ref) return false;
  if (schema.type !== 'object' && schema.type !== undefined) return false;
  const props = schema.properties ?? {};
  const hasProps = Object.keys(props).length > 0;
  const strictEmpty =
    schema.additionalProperties === true &&
    !hasProps &&
    (schema.required === undefined || schema.required.length === 0);
  const bareObject =
    !hasProps && schema.additionalProperties === undefined && schema.type === 'object';
  return strictEmpty || bareObject;
}

function schemaHasBounds(schema: JsonSchema, depth = 0): boolean {
  if (depth > 12) return true;
  if (schema.$ref) return true;
  if (schema.enum !== undefined && schema.enum.length > 0) return true;
  if (schema.const !== undefined) return true;
  if (schema.oneOf !== undefined) return schema.oneOf.every((s) => schemaHasBounds(s, depth + 1));
  if (schema.anyOf !== undefined) return schema.anyOf.every((s) => schemaHasBounds(s, depth + 1));
  if (schema.type === 'object') {
    const props = schema.properties ?? {};
    if (Object.keys(props).length === 0) {
      if (schema.maxProperties !== undefined) return true;
      if (schema.additionalProperties === true) return false;
    }
    return Object.values(props).every((s) => schemaHasBounds(s, depth + 1));
  }
  if (schema.type === 'array') {
    if (schema.maxItems === undefined) return false;
    return schema.items ? schemaHasBounds(schema.items, depth + 1) : false;
  }
  if (schema.type === 'string') {
    return (
      schema.maxLength !== undefined ||
      schema.minLength !== undefined ||
      schema.pattern !== undefined ||
      schema.format !== undefined
    );
  }
  if (schema.type === 'integer' || schema.type === 'number') {
    return schema.minimum !== undefined || schema.maximum !== undefined;
  }
  if (schema.type === 'boolean') return true;
  return false;
}

function expectStrictRequest(schema: JsonSchema): void {
  expect(schema.type).toBe('object');
  expect(schema.additionalProperties).toBe(false);
  expect(isEmptyObjectSchema(schema)).toBe(false);
}

function expectResponse(schema: JsonSchema): void {
  expect(schema.type).toBe('object');
  expect(schema.additionalProperties).toBe(true);
  expect(isEmptyObjectSchema(schema)).toBe(false);
}

describe('contract schema registry', () => {
  it('covers every catalog schema name with a concrete registry entry', () => {
    const catalog = collectCatalogSchemaNames();
    expect(catalog.length).toBeGreaterThan(0);
    for (const name of catalog) {
      expect(CONTRACT_SCHEMA_REGISTRY[name], `missing schema ${name}`).toBeDefined();
      expect(getContractSchema(name)).toBe(CONTRACT_SCHEMA_REGISTRY[name]);
    }
    expect(Object.keys(CONTRACT_SCHEMA_REGISTRY).length).toBeGreaterThanOrEqual(catalog.length);
  });

  it('rejects empty or unbounded known schemas', () => {
    for (const [name, schema] of Object.entries(CONTRACT_SCHEMA_REGISTRY)) {
      expect(isEmptyObjectSchema(schema), `${name} is an empty object schema`).toBe(false);
      expect(schemaHasBounds(schema), `${name} lacks bounds`).toBe(true);
      if (name.endsWith('Request') || name.endsWith('Input')) {
        expectStrictRequest(schema);
      } else if (
        name.startsWith('Event') &&
        name !== 'EventPage' &&
        name !== 'EventBoundedPayloadValue'
      ) {
        expectStrictRequest(schema);
      } else if (
        name === 'EventBoundedPayloadValue' ||
        name === 'CaseBoundedStateValue' ||
        name === 'SignalBoundedDetailsValue'
      ) {
        expect(schema.anyOf?.length).toBeGreaterThan(0);
        expect(schema.oneOf).toBeUndefined();
      } else if (name.startsWith('Signal') && !name.endsWith('Input')) {
        expectStrictRequest(schema);
      } else if (name === 'AgentDbError') {
        expectResponse(schema);
        const details = schema.properties?.details;
        expect(details?.maxProperties).toBe(16);
      } else {
        expectResponse(schema);
      }
    }
  });

  it('aligns representative request parsers with strict request schemas', () => {
    const tenant = parseCreateTenantRequest({ slug: 'acme', displayName: 'Acme Corp' });
    expect(tenant.slug).toMatch(/^[a-z][a-z0-9-]{1,62}$/);
    expect(tenant.displayName.length).toBeGreaterThan(0);

    const query = parseAcceptQueryRequest({
      installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      input: { text: 'hello', sha256: 'a'.repeat(64) },
    });
    expect(query.installationId).toMatch(/^aaaaaaaa/);
    expect(query.input?.sha256).toHaveLength(64);

    const finalize = parseFinalizeArtifactUploadRequest({
      sha256: 'b'.repeat(64),
      byteLength: 0,
    });
    expect(finalize.byteLength).toBeGreaterThanOrEqual(0);

    const action = parsePrepareActionRequest({
      provider: 'test',
      credentialAccount: 'acct',
      operation: 'run',
      idempotencyKey: 'key-1',
      inputSha256: 'c'.repeat(64),
    });
    expect(action.provider.length).toBeLessThanOrEqual(64);
    expect(action.idempotencyKey.length).toBeLessThanOrEqual(256);

    const createTenantSchema = getContractSchema('CreateTenantRequest');
    expect(createTenantSchema?.required).toEqual(['slug', 'displayName']);
    expect(createTenantSchema?.properties?.slug?.pattern).toBeDefined();

    const grantSchema = getContractSchema('GrantRunAccessRequest');
    expect(grantSchema?.properties?.permissions?.maxItems).toBe(8);
  });
});
