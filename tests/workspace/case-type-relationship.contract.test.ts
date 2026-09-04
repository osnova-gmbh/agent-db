import { describe, expect, it } from 'vitest';
import {
  CASE_TYPE_CONTRACT_VERSION,
  CASE_TYPE_LIMITS,
  CONTRACT_SCHEMA_REGISTRY,
  GRAPH_REACHABILITY_GRANTS_AUTHORITY,
  OBJECT_TYPE_KEY,
  OBJECT_TYPE_KEY_MAX_LENGTH,
  RELATIONSHIP_TYPE_CONTRACT_VERSION,
  VERSION_INT_MAX,
  authorityFromGraphReachability,
  assertObjectTypeKey,
  assertRelationshipGraphHasNoSelfLoops,
  getContractSchema,
  parseCaseBoundedStateInput,
  parseCaseObjectGraphInput,
  parseCaseTypeVersionInput,
  parseCreateCaseRequest,
  parseObjectCaseParticipationInput,
  parseObjectRelationshipGraphInput,
  parseObjectRelationshipLinkInput,
  parseObjectRelationshipTypeVersionInput,
  validateRelationshipAuthoritySemantics,
} from '../../packages/contracts/src/index.ts';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';

const CASE_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CASE_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const OBJECT_X = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OBJECT_Y = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const REL_A = '11111111-1111-4111-8111-111111111111';
const REL_B = '22222222-2222-4222-8222-222222222222';
const REL_C = '33333333-3333-4333-8333-333333333333';
const VALID_TS = '2026-01-02T03:04:05.006Z';

function expectStrictContractSchema(schema: JsonSchema): void {
  expect(schema.type).toBe('object');
  expect(schema.additionalProperties).toBe(false);
}

function baseCaseTypeVersion(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: CASE_TYPE_CONTRACT_VERSION,
    caseTypeKey: 'generic_case',
    typeVersion: 1,
    objectTypeKey: 'case',
    objectTypeVersion: 1,
    lifecyclePolicy: {
      policyKey: 'default_lifecycle',
      policyVersion: 1,
      allowedLifecycles: ['open', 'waiting', 'completed', 'cancelled'],
    },
    completionPolicy: { policyVersion: 1 },
    defaultClassification: {
      classification: 'internal',
      classificationRegistryVersion: 1,
    },
    defaultRetention: {
      retentionRegistryVersion: 1,
      retentionProfileVersion: 1,
    },
    stateSchemaVersion: 1,
    relationshipConstraints: [
      {
        relationshipTypeKey: 'case_includes',
        direction: 'case_to_object',
        allowedCounterpartTypeKeys: ['artifact', 'action'],
        maxLinksPerCase: 256,
      },
    ],
    ...overrides,
  };
}

function baseRelationshipType(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: RELATIONSHIP_TYPE_CONTRACT_VERSION,
    relationshipTypeKey: 'case_includes',
    typeVersion: 1,
    direction: 'directed',
    authorityClass: 'structural',
    grantsDerivedAuthority: false,
    allowedSourceTypeKeys: ['case'],
    allowedTargetTypeKeys: ['artifact', 'action'],
    cardinality: 'many_to_many',
    temporalBehavior: 'append_only',
    ...overrides,
  };
}

function nestedState(depth: number): Record<string, unknown> {
  if (depth <= 1) return { leaf: 'ok' };
  return { nested: nestedState(depth - 1) };
}

function scalarAtDepth4(): Record<string, unknown> {
  return { a: { b: { c: 'scalar-at-depth-4' } } };
}

function emptyContainerAtDepth4(kind: 'object' | 'array'): Record<string, unknown> {
  if (kind === 'array') {
    return { a: { b: { c: [[]] } } };
  }
  return { a: { b: { c: { d: {} } } } };
}

function countContainerLevels(schema: JsonSchema): number {
  const branches = schema.anyOf ?? [];
  const objectBranch = branches.find((branch) => branch.type === 'object');
  if (!objectBranch || typeof objectBranch.additionalProperties !== 'object') return 0;
  return 1 + countContainerLevels(objectBranch.additionalProperties);
}

function assertLeafOnlySchema(schema: JsonSchema): void {
  for (const branch of schema.anyOf ?? []) {
    expect(branch.type === 'object' || branch.type === 'array').toBe(false);
  }
}

describe('case-type and relationship contracts (WS2-T01)', () => {
  it('registers case-type and relationship schemas in CONTRACT_SCHEMA_REGISTRY', () => {
    expect(getContractSchema('CaseTypeVersionInput')).toBe(
      CONTRACT_SCHEMA_REGISTRY.CaseTypeVersionInput,
    );
    expect(getContractSchema('CaseBoundedStateValue')).toBe(
      CONTRACT_SCHEMA_REGISTRY.CaseBoundedStateValue,
    );
    expect(getContractSchema('ObjectRelationshipTypeVersionInput')).toBe(
      CONTRACT_SCHEMA_REGISTRY.ObjectRelationshipTypeVersionInput,
    );
    expect(getContractSchema('CaseObjectGraphInput')).toBeDefined();
    expect(getContractSchema('ObjectRelationshipGraphInput')).toBeDefined();
  });

  it('uses strict bounded schemas for contract inputs', () => {
    expectStrictContractSchema(getContractSchema('CaseTypeVersionInput')!);
    expectStrictContractSchema(getContractSchema('ObjectRelationshipTypeVersionInput')!);
    expectStrictContractSchema(getContractSchema('CaseObjectGraphMembershipInput')!);
    expect(
      getContractSchema('CaseTypeVersionInput')?.properties?.relationshipConstraints?.maxItems,
    ).toBe(64);
  });

  it('aligns object type-key schema with runtime and baseline underscore keys', () => {
    const schema = getContractSchema('CaseTypeVersionInput')?.properties?.caseTypeKey;
    expect(schema?.pattern).toBe(OBJECT_TYPE_KEY.source);
    expect(schema?.minLength).toBe(2);
    expect(schema?.maxLength).toBe(OBJECT_TYPE_KEY_MAX_LENGTH);

    for (const key of ['agent_definition', 'context_item', 'generic_case']) {
      expect(() => assertObjectTypeKey(key)).not.toThrow();
      expect(OBJECT_TYPE_KEY.test(key)).toBe(true);
      expect(() =>
        parseCaseTypeVersionInput(baseCaseTypeVersion({ caseTypeKey: key, objectTypeKey: 'case' })),
      ).not.toThrow();
    }

    expect(() => assertObjectTypeKey('a')).toThrow(/validation_failed/);
    expect(() => assertObjectTypeKey('agent-definition')).toThrow(/validation_failed/);
    expect(() => assertObjectTypeKey(`a${'b'.repeat(64)}`)).toThrow(/validation_failed/);
    expect(() =>
      parseCaseTypeVersionInput(baseCaseTypeVersion({ caseTypeKey: 'bad-key' })),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCaseTypeVersionInput(baseCaseTypeVersion({ caseTypeKey: ' generic_case' })),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCaseTypeVersionInput(baseCaseTypeVersion({ caseTypeKey: 'generic_case ' })),
    ).toThrow(/validation_failed/);
  });

  it('parses a versioned case-type contract aligned with implemented lifecycle states', () => {
    const contract = parseCaseTypeVersionInput(baseCaseTypeVersion());
    expect(contract.lifecyclePolicy.allowedLifecycles).toEqual([
      'open',
      'waiting',
      'completed',
      'cancelled',
    ]);
    expect(contract.completionPolicy.policyVersion).toBe(1);
    expect(contract.defaultClassification.classification).toBe('internal');
    expect(contract.relationshipConstraints[0]?.direction).toBe('case_to_object');
  });

  it('rejects version fields above VERSION_INT max', () => {
    expect(() =>
      parseCaseTypeVersionInput(baseCaseTypeVersion({ typeVersion: VERSION_INT_MAX + 1 })),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseObjectRelationshipTypeVersionInput(
        baseRelationshipType({ typeVersion: VERSION_INT_MAX + 1 }),
      ),
    ).toThrow(/validation_failed/);
  });

  it('rejects unknown fields and invalid lifecycle states', () => {
    expect(() => parseCaseTypeVersionInput({ ...baseCaseTypeVersion(), invoiceId: 'x' })).toThrow(
      /validation_failed/,
    );
    expect(() =>
      parseCaseTypeVersionInput({
        ...baseCaseTypeVersion(),
        lifecyclePolicy: {
          policyKey: 'default_lifecycle',
          policyVersion: 1,
          allowedLifecycles: ['pending'],
        },
      }),
    ).toThrow(/validation_failed/);
  });

  it('mirrors bounded case state limits in schema and runtime', () => {
    const valuesSchema = getContractSchema('CaseBoundedStateInput')?.properties?.values;
    expect(valuesSchema?.maxProperties).toBe(CASE_TYPE_LIMITS.maxStateProperties);
    expect(valuesSchema?.propertyNames?.pattern).toBe('^[a-z][a-zA-Z0-9]*$');
    expect(valuesSchema?.additionalProperties?.$ref).toBe(
      '#/components/schemas/CaseBoundedStateValue',
    );

    const boundedValue = getContractSchema('CaseBoundedStateValue')!;
    const stringBranch = (boundedValue.anyOf ?? []).find((branch) => branch.type === 'string');
    expect(stringBranch?.maxLength).toBe(CASE_TYPE_LIMITS.maxStateStringLength);
    expect(countContainerLevels(boundedValue)).toBe(CASE_TYPE_LIMITS.maxStateDepth - 1);
    const objectBranch = (boundedValue.anyOf ?? []).find((branch) => branch.type === 'object');
    let deepest = objectBranch?.additionalProperties;
    for (let level = 1; level < CASE_TYPE_LIMITS.maxStateDepth - 1; level += 1) {
      expect(typeof deepest).toBe('object');
      deepest = (deepest as JsonSchema).anyOf?.find(
        (branch) => branch.type === 'object',
      )?.additionalProperties;
    }
    assertLeafOnlySchema(deepest as JsonSchema);

    const atLimitKeys = Object.fromEntries(
      Array.from({ length: CASE_TYPE_LIMITS.maxStateProperties }, (_, index) => [`k${index}`, 'x']),
    );
    expect(() =>
      parseCaseBoundedStateInput({ stateVersion: 1, values: atLimitKeys }),
    ).not.toThrow();
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: { ...atLimitKeys, overflow: 'x' },
      }),
    ).toThrow(/validation_failed/);

    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: { note: 'x'.repeat(CASE_TYPE_LIMITS.maxStateStringLength) },
      }),
    ).not.toThrow();
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: { note: 'x'.repeat(CASE_TYPE_LIMITS.maxStateStringLength + 1) },
      }),
    ).toThrow(/validation_failed/);

    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: {
          items: Array.from({ length: CASE_TYPE_LIMITS.maxStateArrayItems }, () => 'x'),
        },
      }),
    ).not.toThrow();
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: {
          items: Array.from({ length: CASE_TYPE_LIMITS.maxStateArrayItems + 1 }, () => 'x'),
        },
      }),
    ).toThrow(/validation_failed/);

    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: nestedState(3),
      }),
    ).not.toThrow();
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: scalarAtDepth4(),
      }),
    ).not.toThrow();
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: emptyContainerAtDepth4('object'),
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: emptyContainerAtDepth4('array'),
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: nestedState(5),
      }),
    ).toThrow(/validation_failed/);
  });

  it('requires calendar-correct UTC timestamps ending in Z', () => {
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: {},
        updatedAt: VALID_TS,
      }),
    ).not.toThrow();
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: {},
        updatedAt: '2026-02-30T00:00:00.000Z',
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCaseBoundedStateInput({
        stateVersion: 1,
        values: {},
        updatedAt: '2026-01-02T03:04:05.006+00:00',
      }),
    ).toThrow(/validation_failed/);

    expect(() =>
      parseObjectRelationshipLinkInput({
        relationshipId: REL_A,
        fromObjectId: OBJECT_X,
        toObjectId: OBJECT_Y,
        relationshipTypeKey: 'related_to',
        validFrom: VALID_TS,
        validUntil: null,
      }),
    ).not.toThrow();
    expect(() =>
      parseObjectRelationshipLinkInput({
        relationshipId: REL_A,
        fromObjectId: OBJECT_X,
        toObjectId: OBJECT_Y,
        relationshipTypeKey: 'related_to',
        validUntil: 'not-a-date',
      }),
    ).toThrow(/validation_failed/);

    expect(() =>
      parseObjectRelationshipLinkInput({
        relationshipId: REL_A,
        fromObjectId: OBJECT_X,
        toObjectId: OBJECT_Y,
        relationshipTypeKey: 'related_to',
        validFrom: '2026-01-02T03:04:05.006Z',
        validUntil: '2026-01-02T03:04:05.006Z',
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseObjectRelationshipLinkInput({
        relationshipId: REL_A,
        fromObjectId: OBJECT_X,
        toObjectId: OBJECT_Y,
        relationshipTypeKey: 'related_to',
        validFrom: '2026-01-02T03:04:06.000Z',
        validUntil: '2026-01-02T03:04:05.999999999Z',
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseObjectRelationshipLinkInput({
        relationshipId: REL_A,
        fromObjectId: OBJECT_X,
        toObjectId: OBJECT_Y,
        relationshipTypeKey: 'related_to',
        validFrom: '2026-01-02T03:04:05.006Z',
        validUntil: '2026-01-02T03:04:05.006000001Z',
      }),
    ).not.toThrow();
  });

  it('supports many-to-many case-object graph membership shapes', () => {
    const graph = parseCaseObjectGraphInput({
      memberships: [
        {
          caseId: CASE_A,
          objectId: OBJECT_X,
          relationshipTypeKey: 'case_includes',
          relationshipId: REL_A,
        },
        {
          caseId: CASE_A,
          objectId: OBJECT_Y,
          relationshipTypeKey: 'case_includes',
          relationshipId: REL_B,
        },
        {
          caseId: CASE_B,
          objectId: OBJECT_X,
          relationshipTypeKey: 'case_includes',
          relationshipId: REL_C,
        },
      ],
    });
    expect(graph.memberships).toHaveLength(3);

    const oneObjectManyCases = parseObjectCaseParticipationInput({
      objectId: OBJECT_X,
      caseIds: [CASE_A, CASE_B],
    });
    expect(oneObjectManyCases.caseIds).toEqual([CASE_A, CASE_B]);
  });

  it('rejects duplicate relationshipId only in graph batches', () => {
    const membership = {
      caseId: CASE_A,
      objectId: OBJECT_X,
      relationshipTypeKey: 'case_includes',
      relationshipId: REL_A,
    };
    expect(() =>
      parseCaseObjectGraphInput({ memberships: [membership, { ...membership }] }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseCaseObjectGraphInput({
        memberships: [membership, { ...membership, relationshipId: REL_B }],
      }),
    ).not.toThrow();

    const link = {
      relationshipId: REL_A,
      fromObjectId: OBJECT_X,
      toObjectId: OBJECT_Y,
      relationshipTypeKey: 'related_to',
    };
    expect(() => parseObjectRelationshipGraphInput({ links: [link, { ...link }] })).toThrow(
      /validation_failed/,
    );
    expect(() =>
      parseObjectRelationshipGraphInput({
        links: [
          link,
          {
            ...link,
            relationshipId: REL_B,
            validFrom: '2026-01-01T00:00:00.000Z',
          },
        ],
      }),
    ).not.toThrow();
  });

  it('allows nested, cyclic, and direct cross-case graph links without granting authority', () => {
    const nestedLinks = parseObjectRelationshipGraphInput({
      links: [
        {
          relationshipId: REL_A,
          fromObjectId: CASE_A,
          toObjectId: CASE_B,
          relationshipTypeKey: 'parent_case',
        },
        {
          relationshipId: REL_B,
          fromObjectId: CASE_B,
          toObjectId: OBJECT_X,
          relationshipTypeKey: 'case_includes',
        },
        {
          relationshipId: REL_C,
          fromObjectId: OBJECT_X,
          toObjectId: OBJECT_Y,
          relationshipTypeKey: 'related_to',
        },
        {
          relationshipId: '44444444-4444-4444-8444-444444444444',
          fromObjectId: OBJECT_Y,
          toObjectId: OBJECT_X,
          relationshipTypeKey: 'related_to',
        },
      ],
    }).links;
    assertRelationshipGraphHasNoSelfLoops(nestedLinks);
    expect(GRAPH_REACHABILITY_GRANTS_AUTHORITY).toBe(false);
    expect(authorityFromGraphReachability()).toBe(false);

    expect(() =>
      parseObjectRelationshipGraphInput({
        links: [
          {
            relationshipId: REL_A,
            fromObjectId: CASE_A,
            toObjectId: CASE_A,
            relationshipTypeKey: 'related_to',
          },
        ],
      }),
    ).toThrow(/validation_failed/);
  });

  it('requires explicit relationship authority semantics and rejects inferred/proposed grants', () => {
    const structural = parseObjectRelationshipTypeVersionInput(baseRelationshipType());
    expect(structural.authorityClass).toBe('structural');
    expect(structural.grantsDerivedAuthority).toBe(false);

    expect(() =>
      parseObjectRelationshipTypeVersionInput(
        baseRelationshipType({ authorityClass: 'inferred', grantsDerivedAuthority: true }),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseObjectRelationshipTypeVersionInput(
        baseRelationshipType({ authorityClass: 'proposed', grantsDerivedAuthority: true }),
      ),
    ).toThrow(/validation_failed/);
    expect(() => validateRelationshipAuthoritySemantics('proposed', true)).toThrow(
      /validation_failed/,
    );
  });

  it('preserves additive compatibility for existing case request parsers', () => {
    expect(parseCreateCaseRequest({ title: 'Investigation' })).toEqual({ title: 'Investigation' });
    expect(() => parseCreateCaseRequest({ title: 'Case', tenantId: 'x' })).toThrow(
      /tenant_scope_violation/,
    );
  });
});
