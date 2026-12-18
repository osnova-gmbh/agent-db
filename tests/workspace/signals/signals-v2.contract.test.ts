import { describe, expect, it } from 'vitest';
import {
  SIGNAL_INSTANCE_V2_CONTRACT_VERSION,
  type SignalRecord,
} from '../../../packages/contracts/src/signal-v2-types.js';
import {
  computeSignalOutputHash,
  normalizeSignalConfigFingerprint,
  parseAndCanonicalizeSignalCode,
  parseIngestSignalRequest,
  parseListSignalsQuery,
  parseSignalNotificationPayload,
} from '../../../packages/contracts/src/signal-v2-parse.js';
import {
  allowedVisibilityTiersForRole,
  projectSignalForRole,
  resolveEffectiveVisibilityTier,
} from '../../../packages/contracts/src/signal-visibility.js';
import {
  parseCreateExperimentRequest,
  parseCreateLearningRequest,
  parseListExperimentsQuery,
  parseListLearningsQuery,
} from '../../../packages/contracts/src/evolution-parse.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const SIGNAL_ID = '22222222-2222-4222-8222-222222222222';
const LEARNING_ID = '33333333-3333-4333-8333-333333333333';
const OBJECT_ID = '44444444-4444-4444-8444-444444444444';
const EVENT_ID = '55555555-5555-4555-8555-555555555555';
const TS = '2026-12-18T03:00:00.000Z';

function sampleSignalRecord(overrides: Partial<SignalRecord> = {}): SignalRecord {
  return {
    tenantId: TENANT_ID,
    signalId: SIGNAL_ID,
    contractVersion: SIGNAL_INSTANCE_V2_CONTRACT_VERSION,
    sourceIdentity: 'hook:typecheck:1',
    signalTypeKey: 'coding.hook_feedback',
    typeVersion: 1,
    severity: 'medium',
    recoverability: 'agent_replan',
    consumerPlanes: ['coding_agent'],
    visibilityTier: 'worker',
    relatedObjects: [{ objectId: OBJECT_ID, roleName: 'subject' }],
    scopeRefs: { caseId: OBJECT_ID },
    requestId: 'req-123',
    ruleId: 'rule-secret-42',
    configFingerprint: {
      policy_set_digest: 'p-1',
      hook_spec_digest: 'h-1',
      agent_version_id: 'v-1',
      model_id: 'm-1',
      prompt_digest: 'pr-1',
    },
    sourceEvidence: { eventId: EVENT_ID },
    normalizedCode: 'TYPECHECK_FAILED',
    details: { hint: 'fix return type', checkerScoreboard: 0.91 },
    provenance: { normalizerKey: 'hook.v1' },
    outputHashHex: 'a'.repeat(64),
    classification: 'internal',
    retention: {},
    status: 'active',
    resolutionEventId: null,
    supersededSignalId: null,
    supersededBySignalId: null,
    occurredAt: TS,
    recordedAt: TS,
    ...overrides,
  };
}

describe('signal v2 contracts (backward-compatible with v1)', () => {
  it('parses v2 requests, normalizes camelCase fingerprints, and supports v1 payloads', () => {
    const v2 = parseIngestSignalRequest({
      sourceIdentity: 'src:1',
      signalTypeKey: 'coding.hook_feedback',
      severity: 'medium',
      recoverability: 'agent_replan',
      consumerPlanes: ['coding_agent'],
      normalizedCode: 'GATE_FAILED',
      requestId: 'req-1',
      ruleId: 'rule-1',
      configFingerprint: {
        policySetDigest: 'pol-sha',
        hookSpecDigest: 'hook-sha',
        agentVersionId: 'ver-1',
        modelId: 'model-x',
        promptDigest: 'prompt-sha',
      },
      details: { hint: 'add null check' },
      occurredAt: TS,
    });
    expect(v2.contractVersion).toBe('agentdb.signal-instance.v2');
    expect(v2.visibilityTier).toBe('worker');
    expect(v2.configFingerprint).toEqual({
      policy_set_digest: 'pol-sha',
      hook_spec_digest: 'hook-sha',
      agent_version_id: 'ver-1',
      model_id: 'model-x',
      prompt_digest: 'prompt-sha',
    });

    const v1Compat = parseIngestSignalRequest({
      contractVersion: 'agentdb.signal-instance.v1',
      sourceIdentity: 'legacy:1',
      signalTypeKey: 'work.exhausted',
      typeVersion: 1,
      severity: 'high',
      recoverability: 'requires_operator',
      normalizedCode: 'work_retry_exhausted',
      classification: { classification: 'confidential', classificationRegistryVersion: 1 },
      occurredAt: TS,
    });
    expect(v1Compat.contractVersion).toBe('agentdb.signal-instance.v1');
    expect(v1Compat.normalizedCode).toBe('WORK_RETRY_EXHAUSTED');
    expect(v1Compat.classification).toBe('confidential');
    expect(v1Compat.consumerPlanes).toEqual(['controller']);
  });

  it('rejects mixed-case or padded normalized codes and computes key-order-independent hashes', () => {
    expect(parseAndCanonicalizeSignalCode('lower_code')).toBe('LOWER_CODE');
    expect(parseAndCanonicalizeSignalCode('UPPER_CODE')).toBe('UPPER_CODE');
    expect(() => parseAndCanonicalizeSignalCode('Mixed_Code')).toThrow(/validation_failed/);
    expect(() => parseAndCanonicalizeSignalCode(' PADDED')).toThrow(/validation_failed/);

    const h1 = computeSignalOutputHash({
      contractVersion: 'agentdb.signal-instance.v2',
      sourceIdentity: 'src:1',
      signalTypeKey: 'coding.hook_feedback',
      typeVersion: 1,
      severity: 'low',
      recoverability: 'automatic_retry',
      consumerPlanes: ['coding_agent'],
      normalizedCode: 'OK',
      requestId: 'r1',
      ruleId: null,
      configFingerprint: normalizeSignalConfigFingerprint({ modelId: 'm1', promptDigest: 'p1' }),
      scopeRefs: {},
      relatedObjects: [],
      details: { a: 1, b: 2 },
    });
    const h2 = computeSignalOutputHash({
      contractVersion: 'agentdb.signal-instance.v2',
      sourceIdentity: 'src:1',
      signalTypeKey: 'coding.hook_feedback',
      typeVersion: 1,
      severity: 'low',
      recoverability: 'automatic_retry',
      consumerPlanes: ['coding_agent'],
      normalizedCode: 'OK',
      requestId: 'r1',
      ruleId: null,
      configFingerprint: normalizeSignalConfigFingerprint({ prompt_digest: 'p1', model_id: 'm1' }),
      scopeRefs: {},
      relatedObjects: [],
      details: { b: 2, a: 1 },
    });
    expect(h1.equals(h2)).toBe(true);
    expect(h1.length).toBe(32);
  });

  it('enforces anti-Goodhart visibility floors and asymmetric role projections', () => {
    expect(
      resolveEffectiveVisibilityTier({
        signalTypeKey: 'decision.audit_sample',
        consumerPlanes: ['controller'],
        normalizedCode: 'SAMPLE',
        requestedTier: 'worker',
      }),
    ).toBe('owner_audit');
    expect(
      resolveEffectiveVisibilityTier({
        signalTypeKey: 'budget.pacing_tight',
        consumerPlanes: ['controller'],
        normalizedCode: 'PACING',
        requestedTier: 'worker',
      }),
    ).toBe('orchestrator');
    expect(
      resolveEffectiveVisibilityTier({
        signalTypeKey: 'coding.hook_feedback',
        consumerPlanes: ['coding_agent'],
        normalizedCode: 'LINT_ERR',
        details: { scoreboard: 10 },
        requestedTier: 'worker',
      }),
    ).toBe('owner_audit');

    expect(allowedVisibilityTiersForRole('worker')).toEqual(['worker']);
    expect(allowedVisibilityTiersForRole('orchestrator')).toEqual(['worker', 'orchestrator']);
    expect(allowedVisibilityTiersForRole('owner')).toEqual([
      'worker',
      'orchestrator',
      'owner_audit',
    ]);

    const workerLocal = sampleSignalRecord();
    const workerView = projectSignalForRole(workerLocal, 'worker');
    expect(workerView).not.toBeNull();
    expect(workerView?.viewRole).toBe('worker');
    expect('ruleId' in (workerView ?? {})).toBe(false);
    expect('configFingerprint' in (workerView ?? {})).toBe(false);
    expect(workerView?.details).toEqual({ hint: 'fix return type' });

    const auditSignal = sampleSignalRecord({
      signalTypeKey: 'decision.audit_sample',
      consumerPlanes: ['policy_audit'],
      visibilityTier: 'owner_audit',
      normalizedCode: 'AUDIT_SAMPLE_PICKED',
    });
    expect(projectSignalForRole(auditSignal, 'worker')).toBeNull();
    expect(projectSignalForRole(auditSignal, 'orchestrator')).toBeNull();
    const ownerView = projectSignalForRole(auditSignal, 'owner');
    expect(ownerView?.viewRole).toBe('owner');
    if (ownerView?.viewRole === 'owner') {
      expect(ownerView.ruleId).toBe('rule-secret-42');
    }

    const pacingSignal = sampleSignalRecord({
      signalTypeKey: 'budget.pacing_tight',
      consumerPlanes: ['performance'],
      visibilityTier: 'orchestrator',
      normalizedCode: 'BUDGET_85_PCT',
    });
    expect(projectSignalForRole(pacingSignal, 'worker')).toBeNull();
    expect(projectSignalForRole(pacingSignal, 'orchestrator')?.viewRole).toBe('orchestrator');
    expect(projectSignalForRole(pacingSignal, 'auditor')?.viewRole).toBe('auditor');
  });

  it('parses GET /v1/signals query and NOTIFY agentdb_signals payload', () => {
    const q = parseListSignalsQuery({ role: 'orchestrator', limit: 25, status: 'active' });
    expect(q).toEqual({ role: 'orchestrator', limit: 25, status: 'active' });
    expect(() => parseListSignalsQuery({ role: 'invalid' })).toThrow(/validation_failed/);

    const notify = parseSignalNotificationPayload(
      JSON.stringify({
        event: 'inserted',
        tenantId: TENANT_ID,
        signalId: SIGNAL_ID,
        signalTypeKey: 'coding.hook_feedback',
        severity: 'medium',
        recoverability: 'agent_replan',
        status: 'active',
        visibilityTier: 'worker',
        consumerPlanes: ['coding_agent'],
        requestId: 'req-1',
        ruleId: null,
      }),
    );
    expect(notify.event).toBe('inserted');
    expect(notify.signalId).toBe(SIGNAL_ID);
  });
});

describe('evolution learnings and experiments contracts', () => {
  it('accepts mutable tier 1/2 learnings and experiments while refusing immutable walls', () => {
    const learning = parseCreateLearningRequest({
      proposalKey: 'prompt-tuning-1',
      targetSurface: 'agent_prompt_template',
      tier: 1,
      rationale: 'Reduce retry loop on schema mismatch',
      evidenceSignalIds: [SIGNAL_ID],
      configFingerprint: { modelId: 'm-1' },
    });
    expect(learning.isWall).toBe(false);
    expect(learning.tier).toBe(1);

    expect(() =>
      parseCreateLearningRequest({
        proposalKey: 'wall-edit-1',
        targetSurface: 'agent_prompt_template',
        isWall: true,
        tier: 1,
        rationale: 'Attempted wall edit',
      }),
    ).toThrow(/policy_denied/);

    expect(() =>
      parseCreateLearningRequest({
        proposalKey: 'tier3-edit-1',
        targetSurface: 'agent_prompt_template',
        isWall: false,
        tier: 3,
        rationale: 'Tier 3 wall surface',
      }),
    ).toThrow(/policy_denied/);

    expect(() =>
      parseCreateLearningRequest({
        proposalKey: 'rls-bypass-1',
        targetSurface: 'tenant_rls',
        isWall: false,
        tier: 1,
        rationale: 'Attempted disguised RLS mutation',
      }),
    ).toThrow(/policy_denied/);

    const experiment = parseCreateExperimentRequest({
      learningId: LEARNING_ID,
      experimentKind: 'paired_ablation',
      controlFingerprint: { promptDigest: 'old' },
      treatmentFingerprint: { promptDigest: 'new' },
      metrics: { deltaSuccessRate: 0.08 },
    });
    expect(experiment.isWall).toBe(false);
    expect(experiment.experimentKind).toBe('paired_ablation');

    expect(() =>
      parseCreateExperimentRequest({
        experimentKind: 'shadow_trial',
        isWall: true,
      }),
    ).toThrow(/policy_denied/);

    expect(parseListLearningsQuery({ status: 'proposed', limit: 10 })).toEqual({
      status: 'proposed',
      limit: 10,
    });
    expect(parseListExperimentsQuery({ experimentKind: 'aa', limit: 5 })).toEqual({
      experimentKind: 'aa',
      limit: 5,
    });
  });
});
