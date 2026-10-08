import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  API_VERSION,
  CLAIM_FETCH_AUTHORIZATION,
  CLAIM_FETCH_OPERATION_ID,
  CLAIM_FETCH_PATH_TEMPLATE,
  CLAIM_RESOURCE_CONTRACT_VERSION,
  CLAIM_RESOURCE_LIMITS,
  CONTRACT_SCHEMA_REGISTRY,
  FORBIDDEN_CLAIM_QUEUE_FIELDS,
  PRODUCT_VERSION,
  QUEUE_SURFACE,
  SCHEMA_SURFACE,
  SDK_SURFACE,
  getContractSchema,
  parseClaimDeliverableContent,
  parseClaimExactCommitment,
  parseClaimEffectiveCapabilities,
  parseClaimResource,
  parseClaimWorkParents,
} from '../../packages/contracts/src/index.ts';
import type { JsonSchema } from '../../packages/contracts/src/schema/types.ts';
import {
  EMPTY_SHA256,
  baseClaimResource,
  expectClaimResourceHappySchemaShape,
  expectStrictArtifactBackedSchema,
  fetchRef,
  inputCommitment,
} from './claim-resource.helpers.ts';

describe('ClaimResource contract (WS3-T01)', () => {
  it('registers claim resource schemas including expanded ClaimResource', () => {
    expect(getContractSchema('ClaimResource')).toBe(CONTRACT_SCHEMA_REGISTRY.ClaimResource);
    expect(getContractSchema('ClaimWorkParents')?.oneOf?.length).toBe(4);
    expect(getContractSchema('ClaimDeliverableContent')?.oneOf?.length).toBe(2);
    expect(getContractSchema('ClaimArtifactCommitment')).toBeDefined();
    expectClaimResourceHappySchemaShape();
  });

  it('uses single strict objects for artifact-backed commitment shapes', () => {
    expectStrictArtifactBackedSchema('ClaimExactCommitment', ['delivery']);
    expectStrictArtifactBackedSchema('ClaimInputCommitment', ['delivery']);
    expectStrictArtifactBackedSchema('ClaimContextSnapshot', [
      'snapshotId',
      'manifestId',
      'provenance',
      'delivery',
      'itemVersions',
    ]);
    expectStrictArtifactBackedSchema('ClaimResumeState', [
      'checkpointId',
      'checkpointFormat',
      'priorExecutionId',
      'delivery',
    ]);
  });

  it('pins dedicated worker fetch target in schema and parser', () => {
    const fetchSchema = getContractSchema('ClaimAuthorizedFetchRef')!;
    expect(fetchSchema.properties?.operationId?.const).toBe('getClaimArtifactContent');
    expect(fetchSchema.properties?.authorization?.const).toBe('attempt');
    expect(fetchSchema.properties?.pathTemplate?.const).toBe(CLAIM_FETCH_PATH_TEMPLATE);
    const claim = parseClaimResource({
      ...baseClaimResource('run'),
      input: {
        ...inputCommitment,
        delivery: { fetch: fetchRef(inputCommitment) },
      },
    });
    if ('fetch' in claim.input.delivery) {
      expect(claim.input.delivery.fetch.operationId).toBe(CLAIM_FETCH_OPERATION_ID);
      expect(claim.input.delivery.fetch.authorization).toBe(CLAIM_FETCH_AUTHORIZATION);
      expect(claim.input.delivery.fetch.pathTemplate).toBe(CLAIM_FETCH_PATH_TEMPLATE);
    }
  });

  it('rejects wrong fetch operationId, authorization, and pathTemplate', () => {
    const badFetch = (overrides: Record<string, unknown>) =>
      parseClaimResource({
        ...baseClaimResource('run'),
        input: {
          ...inputCommitment,
          delivery: { fetch: { ...fetchRef(inputCommitment), ...overrides } },
        },
      });
    expect(() => badFetch({ operationId: 'getArtifactContent' })).toThrow(/validation_failed/);
    expect(() => badFetch({ authorization: 'client' })).toThrow(/validation_failed/);
    expect(() => badFetch({ pathTemplate: '/v1/artifacts/{artifactId}/content' })).toThrow(
      /validation_failed/,
    );
  });

  it('parses all four parent shapes', () => {
    expect(parseClaimResource(baseClaimResource('run')).parents).toMatchObject({
      parentShape: 'run',
    });
    expect(parseClaimResource(baseClaimResource('run', { triage: true })).parents).toMatchObject({
      parentShape: 'run',
      intakeId: expect.any(String),
    });
    expect(parseClaimResource(baseClaimResource('task')).parents).toMatchObject({
      parentShape: 'task',
    });
    expect(parseClaimResource(baseClaimResource('run_plus_task')).parents).toMatchObject({
      parentShape: 'run_plus_task',
    });
  });

  it('requires core server-derived fields, pinned release, and tenantDerived true', () => {
    const claim = parseClaimResource(baseClaimResource('run'));
    expect(claim.contractVersion).toBe(CLAIM_RESOURCE_CONTRACT_VERSION);
    expect(claim.tenantDerived).toBe(true);
    expect(claim.principalId).toBe(claim.route.agentPrincipalId);
    expect(claim.effectiveCapabilities).toEqual([]);
    expect(claim.release).toEqual({
      productVersion: PRODUCT_VERSION,
      apiVersion: API_VERSION,
      schemaSurface: SCHEMA_SURFACE,
      queueSurface: QUEUE_SURFACE,
      sdkSurface: SDK_SURFACE,
      claimPayloadVersion: 2,
    });
    expect(() => parseClaimResource({ ...baseClaimResource('run'), tenantDerived: false })).toThrow(
      /validation_failed/,
    );
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('run'),
        release: { ...baseClaimResource('run').release, productVersion: '9.9.9' },
      }),
    ).toThrow(/validation_failed/);
  });

  it('accepts only bounded exact core and module invocation grants', () => {
    const granted = [
      { name: 'records.read', scope: {} },
      { name: 'records.read', scope: { moduleKey: 'invoice.core' } },
      { name: 'records.read', scope: { moduleKey: 'records.core' } },
    ];
    expect(parseClaimEffectiveCapabilities(granted)).toEqual(granted);
    expect(() =>
      parseClaimEffectiveCapabilities([{ name: 'records.read', scope: { objectId: 'x' } }]),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimEffectiveCapabilities([
        { name: 'records.read', scope: { moduleKey: 'invoice.core', objectId: 'x' } },
      ]),
    ).toThrow(/validation_failed/);
    expect(() => parseClaimEffectiveCapabilities([granted[1], granted[1]])).toThrow(
      /validation_failed/,
    );
    expect(() =>
      parseClaimEffectiveCapabilities(
        Array.from({ length: CLAIM_RESOURCE_LIMITS.maxEffectiveCapabilities + 1 }, (_, index) => ({
          name: `records.read-${index}`,
          scope: {},
        })),
      ),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('run'),
        principalId: '11111111-1111-4111-8111-111111111111',
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimResource({ ...baseClaimResource('run'), effectiveCapabilities: undefined }),
    ).toThrow(/validation_failed/);
  });

  it('publishes exact D07 wire and requirement fixtures for SDK/Runtime R04', () => {
    const fixture = JSON.parse(
      readFileSync(
        new URL('../../docs/contracts/claim-invocation-permissions-v2.json', import.meta.url),
        'utf8',
      ),
    ) as {
      claimFragment: {
        contractVersion: string;
        principalId: string;
        route: { agentPrincipalId: string };
        release: { claimPayloadVersion: number };
        effectiveCapabilities: Array<{ name: string; scope: { moduleKey?: string } }>;
      };
      matchingExamples: Array<{
        requirement: string | { name: string; scope: { moduleKey?: string } };
        allowed: boolean;
      }>;
    };
    const claim = fixture.claimFragment;
    expect(claim.contractVersion).toBe(CLAIM_RESOURCE_CONTRACT_VERSION);
    expect(claim.release.claimPayloadVersion).toBe(CLAIM_RESOURCE_LIMITS.claimPayloadVersion);
    expect(claim.principalId).toBe(claim.route.agentPrincipalId);
    const grants = parseClaimEffectiveCapabilities(claim.effectiveCapabilities);
    const matches = (requirement: (typeof fixture.matchingExamples)[number]['requirement']) => {
      const name = typeof requirement === 'string' ? requirement : requirement.name;
      const scope = typeof requirement === 'string' ? {} : requirement.scope;
      return grants.some(
        (grant) =>
          grant.name === name &&
          ('moduleKey' in grant.scope ? grant.scope.moduleKey : undefined) === scope.moduleKey,
      );
    };
    expect(fixture.matchingExamples.map((example) => matches(example.requirement))).toEqual(
      fixture.matchingExamples.map((example) => example.allowed),
    );
  });

  it('rejects parentless, case-only, and parent/top-level runId drift', () => {
    expect(() => parseClaimWorkParents({ parentShape: 'run' })).toThrow(/validation_failed/);
    expect(() =>
      parseClaimWorkParents({
        parentShape: 'task',
        caseId: '66666666-6666-4666-8666-666666666666',
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('run'),
        runId: '00000000-0000-4000-8000-000000000001',
      }),
    ).toThrow(/validation_failed/);
  });

  it('rejects mixed or missing delivery shapes', () => {
    expect(() =>
      parseClaimDeliverableContent({
        inlineUtf8: 'x',
        fetch: fetchRef(inputCommitment),
      }),
    ).toThrow(/validation_failed/);
    expect(() => parseClaimDeliverableContent({})).toThrow(/validation_failed/);
    expect(() =>
      parseClaimDeliverableContent({ fetch: { ...fetchRef(inputCommitment), handle: 'x' } }),
    ).toThrow(/validation_failed/);
  });

  it('rejects fetch and inline commitment mismatches', () => {
    expect(() =>
      parseClaimExactCommitment({
        ...inputCommitment,
        delivery: {
          fetch: fetchRef({ ...inputCommitment, sha256: 'd'.repeat(64) }),
        },
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimExactCommitment({
        ...inputCommitment,
        delivery: { inlineUtf8: 'wrong bytes' },
      }),
    ).toThrow(/validation_failed/);
  });

  it('accepts zero-byte inline commitment when digest and byteLength match', () => {
    const empty = parseClaimExactCommitment({
      artifactId: inputCommitment.artifactId,
      sha256: EMPTY_SHA256,
      byteLength: 0,
      mediaType: 'text/plain',
      classification: 'internal',
      classificationRegistryVersion: 1,
      delivery: { inlineUtf8: '' },
    });
    expect(empty.byteLength).toBe(0);
    expect(empty.sha256).toBe(EMPTY_SHA256);
  });

  it('documents runtime UTF-8 byte guard stronger than schema character bound', () => {
    const multibyte = '\u0080'.repeat(32_769);
    expect(multibyte.length).toBeLessThanOrEqual(CLAIM_RESOURCE_LIMITS.maxInlineUtf8Bytes);
    expect(Buffer.byteLength(multibyte, 'utf8')).toBeGreaterThan(
      CLAIM_RESOURCE_LIMITS.maxInlineUtf8Bytes,
    );
    expect(() =>
      parseClaimDeliverableContent(
        { inlineUtf8: multibyte },
        { ...inputCommitment, byteLength: Buffer.byteLength(multibyte, 'utf8') },
      ),
    ).toThrow(/validation_failed/);
  });

  it('rejects uppercase, short, and padded attempt tokens without normalizing', () => {
    expect(() =>
      parseClaimResource({ ...baseClaimResource('run'), token: 'B'.repeat(64) }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimResource({ ...baseClaimResource('run'), token: 'b'.repeat(63) }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimResource({ ...baseClaimResource('run'), token: `${'b'.repeat(63)}X` }),
    ).toThrow(/validation_failed/);
  });

  it('rejects queue payload fields, unknown nested fields, and non-UTC lease', () => {
    for (const field of FORBIDDEN_CLAIM_QUEUE_FIELDS) {
      expect(() => parseClaimResource({ ...baseClaimResource('run'), [field]: 'x' })).toThrow(
        /validation_failed/,
      );
    }
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('run'),
        leaseExpiresAt: '2026-09-04T12:00:00+00:00',
      }),
    ).toThrow(/validation_failed/);
    expect(() =>
      parseClaimResource({
        ...baseClaimResource('run'),
        input: { ...baseClaimResource('run').input, extra: true },
      }),
    ).toThrow(/validation_failed/);
  });

  it('tolerates additive top-level response fields', () => {
    expect(
      parseClaimResource(baseClaimResource('run', { additive: { futureField: 'ok' } }))
        .tenantDerived,
    ).toBe(true);
  });

  it('expresses schema parity for oneOf parents, delivery, and pinned release', () => {
    const parents = getContractSchema('ClaimWorkParents') as JsonSchema;
    const delivery = getContractSchema('ClaimDeliverableContent') as JsonSchema;
    const release = getContractSchema('ClaimReleaseCompatibility') as JsonSchema;
    expect(parents.oneOf?.every((branch) => branch.additionalProperties === false)).toBe(true);
    expect(delivery.oneOf?.every((branch) => branch.additionalProperties === false)).toBe(true);
    expect(release.properties?.productVersion?.const).toBe(PRODUCT_VERSION);
    expect(getContractSchema('ClaimResource')?.properties?.tenantDerived?.const).toBe(true);
  });
});
