import { SIGNAL_INSTANCE_CONTRACT_VERSION } from '../../packages/contracts/src/signal-instance-types.js';
import { SIGNAL_TYPE_CONTRACT_VERSION } from '../../packages/contracts/src/signal-type-types.js';

export const SIGNAL_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export const SIGNAL_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
export const TENANT_A = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
export const OBJECT_X = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
export const EVENT_A = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
export const RESOLUTION_EVENT = '11111111-1111-4111-8111-111111111111';
export const SUPERSEDED_BY = '22222222-2222-4222-8222-222222222222';
export const ARTIFACT = '33333333-3333-4333-8333-333333333333';
export const VALID_TS = '2026-01-02T03:04:05.006Z';
export const VALID_TS_FUTURE = '2026-12-31T23:59:59.000Z';
export const SHA_A = 'a'.repeat(64);
export const SHA_B = 'b'.repeat(64);
export const SHA_C = 'c'.repeat(64);
export const SHA_D = 'd'.repeat(64);
export const SHA_E = 'e'.repeat(64);

const SCHEMA_REF = {
  schemaKey: 'constraint.input',
  schemaVersion: 1,
  schemaSha256: SHA_A,
};

export function baseSignalTypeVersion(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: SIGNAL_TYPE_CONTRACT_VERSION,
    signalTypeKey: 'constraint.violation',
    displayName: 'Constraint violation',
    typeVersion: 1,
    inputSchema: SCHEMA_REF,
    outputSchema: { ...SCHEMA_REF, schemaKey: 'constraint.output' },
    defaultSeverity: 'medium',
    defaultRecoverability: 'agent_replan',
    normalizerKey: 'constraint.normalizer',
    normalizerVersion: 1,
    compatibility: { mode: 'initial' },
    defaultClassification: {
      classification: 'internal',
      classificationRegistryVersion: 1,
    },
    defaultRetention: {
      retentionRegistryVersion: 1,
      retentionProfileVersion: 1,
    },
    ...overrides,
  };
}

export function baseSignalInstance(overrides: Record<string, unknown> = {}) {
  return {
    contractVersion: SIGNAL_INSTANCE_CONTRACT_VERSION,
    signalId: SIGNAL_A,
    tenantId: TENANT_A,
    sourceIdentity: 'tenant:constraint:001',
    signalTypeKey: 'constraint.violation',
    typeVersion: 1,
    severity: 'high',
    recoverability: 'requires_operator',
    relatedObjects: [{ objectId: OBJECT_X, roleName: 'subject' }],
    scopeRefs: {},
    sourceEvidence: { eventId: EVENT_A },
    normalizedCode: 'constraint_violation',
    details: { reasonCode: 'missing_field' },
    provenance: {
      sourceInputHash: SHA_A,
      normalizerKey: 'constraint.normalizer',
      normalizerVersion: 1,
      normalizerDigest: SHA_B,
      configurationDigest: SHA_D,
      outputHash: SHA_C,
    },
    classification: {
      classification: 'internal',
      classificationRegistryVersion: 1,
    },
    retention: {
      retentionRegistryVersion: 1,
      retentionProfileVersion: 1,
    },
    status: 'active',
    resolutionEventId: null,
    supersededBySignalId: null,
    occurredAt: VALID_TS,
    recordedAt: VALID_TS_FUTURE,
    ...overrides,
  };
}
