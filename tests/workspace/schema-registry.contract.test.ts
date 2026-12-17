import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  collectCatalogSchemaNames,
  CONTRACT_SCHEMA_REGISTRY,
  expandCatalogSchemaNames,
  getContractSchema,
  HTTP_OPERATIONS,
  parseAcceptQueryRequest,
  parseCreateTenantRequest,
  parseFinalizeArtifactUploadRequest,
  parsePrepareActionRequest,
} from '../../packages/contracts/src/index.ts';
import type {
  ContractSchemaRegistry,
  JsonSchema,
} from '../../packages/contracts/src/schema/types.ts';
import { expectClaimResourceHappySchemaShape } from './claim-resource.helpers.ts';

function isEmptyObjectSchema(schema: JsonSchema): boolean {
  if (schema.$ref) return false;
  if (schema.type !== 'object' && schema.type !== undefined) return false;
  const props = schema.properties ?? {};
  const hasProps = Object.keys(props).length > 0;
  const strictEmpty =
    schema.additionalProperties === true &&
    !hasProps &&
    (schema.required === undefined || schema.required.length === 0) &&
    schema.maxProperties === undefined;
  const bareObject =
    !hasProps && schema.additionalProperties === undefined && schema.type === 'object';
  return strictEmpty || bareObject;
}

function schemaHasBounds(schema: JsonSchema, depth = 0): boolean {
  if (depth > 12) return true;
  if (Array.isArray(schema.type)) {
    return schema.type.every((type) => schemaHasBounds({ ...schema, type }, depth + 1));
  }
  if (schema.$ref) return true;
  if (schema.enum !== undefined && schema.enum.length > 0) return true;
  if (schema.const !== undefined) return true;
  if (schema.not !== undefined) {
    return schemaHasBounds(schema.not, depth + 1);
  }
  if (schema.if !== undefined && schema.then !== undefined) {
    return schemaHasBounds(schema.if, depth + 1) && schemaHasBounds(schema.then, depth + 1);
  }
  if (schema.allOf !== undefined) {
    const branchesOk = schema.allOf.every((branch) => schemaHasBounds(branch, depth + 1));
    if (
      schema.type !== 'object' ||
      !schema.properties ||
      Object.keys(schema.properties).length === 0
    ) {
      return branchesOk;
    }
    return (
      branchesOk &&
      Object.values(schema.properties).every((branch) => schemaHasBounds(branch, depth + 1))
    );
  }
  if (schema.oneOf !== undefined) {
    return schema.oneOf.every((branch) => schemaHasBounds(branch, depth + 1));
  }
  if (schema.anyOf !== undefined) return schema.anyOf.every((s) => schemaHasBounds(s, depth + 1));
  if (
    Array.isArray(schema.required) &&
    schema.required.length > 0 &&
    schema.properties === undefined
  ) {
    return true;
  }
  if (schema.type === 'object' || schema.properties !== undefined) {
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
  if (schema.type === 'boolean' || schema.type === 'null') return true;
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
    const jsonRequests = new Set(
      HTTP_OPERATIONS.filter(
        ({ request, requestContentType }) => request && !requestContentType,
      ).map(({ request }) => request),
    );
    const responses = new Set(HTTP_OPERATIONS.map(({ response }) => response));
    for (const [name, schema] of Object.entries(CONTRACT_SCHEMA_REGISTRY)) {
      expect(isEmptyObjectSchema(schema), `${name} is an empty object schema`).toBe(false);
      expect(schemaHasBounds(schema), `${name} lacks bounds`).toBe(true);
      if (
        (jsonRequests.has(name) && name !== 'ModuleInput') ||
        (name.endsWith('Request') && !responses.has(name)) ||
        (name.endsWith('Input') && name !== 'ModuleInput') ||
        name === 'InputAttachment' ||
        name === 'AgentSpecializationContract' ||
        name === 'MailboxAttachmentTarget' ||
        name === 'MessageIntent'
      ) {
        expectStrictRequest(schema);
      } else if (
        name.startsWith('Event') &&
        name !== 'EventPage' &&
        name !== 'EventBoundedPayloadValue' &&
        name !== 'EventTimelineItem' &&
        name !== 'EventTimelineRedaction'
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
      } else if (name.startsWith('Claim') && name !== 'ClaimResource') {
        if (name === 'ClaimDeliverableContent' || name === 'ClaimWorkParents') {
          expect(schema.oneOf?.length).toBeGreaterThan(0);
        } else {
          expectStrictRequest(schema);
        }
      } else if (name.startsWith('CompiledContext')) {
        if (name === 'CompiledContextPolicyBindingVersion') {
          expect(schema.oneOf?.length).toBe(2);
        } else {
          expectStrictRequest(schema);
        }
      } else if (name === 'ProviderDispatchResource') {
        expect(schema.allOf).toHaveLength(2);
        expect(schema.allOf?.[0]).toEqual({ $ref: '#/components/schemas/ActionResource' });
        expectResponse(schema.allOf![1]);
      } else if (name === 'ActionGovernanceSnapshotResource') {
        expect(schema.oneOf).toHaveLength(2);
        expect(schema.oneOf?.[0]).toEqual({
          $ref: '#/components/schemas/GovernanceSnapshotResource',
        });
        expectResponse(schema.oneOf![1]);
      } else if (name === 'SpecializationExtensionField') {
        expect(schema.oneOf).toHaveLength(2);
        for (const variant of schema.oneOf!) expectStrictRequest(variant);
      } else if (name === 'ArtifactBytes') {
        expect(schema).toEqual({ type: 'string', format: 'binary' });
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

    const helloDigest = createHash('sha256').update('hello', 'utf8').digest('hex');
    const query = parseAcceptQueryRequest({
      installationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      input: { text: 'hello', sha256: helloDigest },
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

    const acceptQuerySchema = getContractSchema('AcceptQueryRequest');
    expect(acceptQuerySchema?.required).toContain('input');
    expect(acceptQuerySchema?.properties?.input?.anyOf).toEqual([
      { required: ['text'] },
      { required: ['sha256'] },
    ]);
  });

  it('ClaimResource schema includes full happy-path shape fields', () => {
    expectClaimResourceHappySchemaShape();
  });

  it('collectCatalogSchemaNames expands ClaimResource nested local schema refs', () => {
    const catalog = new Set(collectCatalogSchemaNames());
    const claimRefClosure = [
      'ClaimResource',
      'ClaimImmutableRoute',
      'ClaimWorkParents',
      'ClaimInputCommitment',
      'ClaimContextDelivery',
      'ClaimContextManifest',
      'ClaimContextSnapshot',
      'ClaimContextSnapshotProvenance',
      'ClaimResumeState',
      'ClaimReleaseCompatibility',
    ];
    for (const name of claimRefClosure) {
      expect(catalog.has(name), `missing ${name}`).toBe(true);
    }
    const claimResource = getContractSchema('ClaimResource')!;
    for (const ref of collectLocalRefs(claimResource)) {
      expect(catalog.has(ref), `unexpanded ref ${ref}`).toBe(true);
    }
  });

  it('expandCatalogSchemaNames fails explicitly on dangling local schema refs', () => {
    const broken: ContractSchemaRegistry = {
      BrokenRoot: {
        type: 'object',
        properties: { child: { $ref: '#/components/schemas/MissingChild' } },
      },
    };
    expect(() => expandCatalogSchemaNames(['BrokenRoot'], broken)).toThrow(
      'dangling local schema ref: MissingChild',
    );
  });
});

function collectLocalRefs(schema: JsonSchema): string[] {
  const refs: string[] = [];
  walkSchema(schema, (node) => {
    if (node.$ref?.startsWith('#/components/schemas/')) {
      refs.push(node.$ref.slice('#/components/schemas/'.length));
    }
  });
  return refs;
}

function walkSchema(schema: JsonSchema, visit: (node: JsonSchema) => void): void {
  visit(schema);
  if (schema.properties) {
    for (const child of Object.values(schema.properties)) walkSchema(child, visit);
  }
  if (schema.items) walkSchema(schema.items, visit);
  if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
    walkSchema(schema.additionalProperties, visit);
  }
  if (schema.allOf) for (const branch of schema.allOf) walkSchema(branch, visit);
  if (schema.oneOf) for (const branch of schema.oneOf) walkSchema(branch, visit);
  if (schema.anyOf) for (const branch of schema.anyOf) walkSchema(branch, visit);
  if (schema.not) walkSchema(schema.not, visit);
  if (schema.if) walkSchema(schema.if, visit);
  if (schema.then) walkSchema(schema.then, visit);
}
