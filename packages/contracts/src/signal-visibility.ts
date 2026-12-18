import type {
  OrchestratorSignalView,
  OwnerAuditSignalView,
  ProjectedSignalView,
  SignalConsumerPlane,
  SignalRecord,
  SignalViewerRole,
  SignalVisibilityTier,
  WorkerSignalView,
} from './signal-v2-types.js';

/**
 * Signal types carrying global acceptance-sampling schedules, checker scoreboards,
 * or shadow/ablation policy metadata that workers must never observe (anti-Goodhart).
 */
export const OWNER_AUDIT_ONLY_SIGNAL_TYPES: ReadonlySet<string> = new Set([
  'decision.audit_sample',
  'decision.calibration',
  'policy.shadow_hit',
  'policy.ablation_candidate',
]);

/** Signal types carrying cross-worker allocation, pacing, or anomaly guidance. */
export const ORCHESTRATOR_MIN_SIGNAL_TYPES: ReadonlySet<string> = new Set([
  'budget.pacing_tight',
  'budget.pacing_slack',
]);

const WORKER_REDACTED_DETAIL_KEYS = new Set([
  'auditSampleRate',
  'audit_sample_rate',
  'auditSchedule',
  'audit_schedule',
  'checkerScore',
  'checker_score',
  'checkerScoreboard',
  'checker_scoreboard',
  'scoreboard',
  'samplingWindow',
  'sampling_window',
  'shadowRuleId',
  'shadow_rule_id',
  'ablationGroup',
  'ablation_group',
]);

const WORKER_FORBIDDEN_CODE_FRAGMENTS = ['AUDIT_SAMPLE', 'SCOREBOARD', 'CHECKER_SCORE'];

const TIER_RANK: Readonly<Record<SignalVisibilityTier, number>> = {
  worker: 0,
  orchestrator: 1,
  owner_audit: 2,
};

function hasAuditDetailMarkers(details: Readonly<Record<string, unknown>>): boolean {
  for (const key of Object.keys(details)) {
    if (WORKER_REDACTED_DETAIL_KEYS.has(key)) return true;
  }
  return false;
}

function hasAuditCodeMarkers(normalizedCode: string): boolean {
  const upper = normalizedCode.toUpperCase();
  return WORKER_FORBIDDEN_CODE_FRAGMENTS.some((fragment) => upper.includes(fragment));
}

/**
 * Computes the effective anti-Goodhart visibility tier for a signal at ingest time.
 * Callers may tighten visibility (e.g. worker -> owner_audit) but may never downgrade
 * audit-sampling, scoreboard, calibration, or policy-audit signals into worker scope.
 */
export function resolveEffectiveVisibilityTier(input: {
  readonly signalTypeKey: string;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly normalizedCode: string;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly requestedTier?: SignalVisibilityTier;
}): SignalVisibilityTier {
  let minimum: SignalVisibilityTier = 'worker';

  if (
    OWNER_AUDIT_ONLY_SIGNAL_TYPES.has(input.signalTypeKey) ||
    input.consumerPlanes.includes('policy_audit') ||
    hasAuditCodeMarkers(input.normalizedCode) ||
    (input.details ? hasAuditDetailMarkers(input.details) : false)
  ) {
    minimum = 'owner_audit';
  } else if (
    ORCHESTRATOR_MIN_SIGNAL_TYPES.has(input.signalTypeKey) ||
    input.consumerPlanes.includes('performance') ||
    input.consumerPlanes.includes('learning')
  ) {
    minimum = 'orchestrator';
  }

  const requested = input.requestedTier ?? minimum;
  return TIER_RANK[requested] >= TIER_RANK[minimum] ? requested : minimum;
}

export function allowedVisibilityTiersForRole(
  role: SignalViewerRole,
): readonly SignalVisibilityTier[] {
  switch (role) {
    case 'worker':
      return ['worker'];
    case 'orchestrator':
      return ['worker', 'orchestrator'];
    case 'owner':
    case 'auditor':
      return ['worker', 'orchestrator', 'owner_audit'];
  }
}

export function isSignalVisibleToRole(
  signal: Pick<
    SignalRecord,
    'visibilityTier' | 'signalTypeKey' | 'consumerPlanes' | 'normalizedCode'
  >,
  role: SignalViewerRole,
): boolean {
  if (role === 'owner' || role === 'auditor') return true;
  if (OWNER_AUDIT_ONLY_SIGNAL_TYPES.has(signal.signalTypeKey)) return false;
  if (signal.consumerPlanes.includes('policy_audit')) return false;
  if (hasAuditCodeMarkers(signal.normalizedCode)) return false;
  if (role === 'worker') {
    return signal.visibilityTier === 'worker';
  }
  return signal.visibilityTier === 'worker' || signal.visibilityTier === 'orchestrator';
}

function sanitizeWorkerDetails(
  details: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (WORKER_REDACTED_DETAIL_KEYS.has(key)) continue;
    sanitized[key] = value;
  }
  return sanitized;
}

/**
 * Projects a stored signal into an asymmetric role-specific view.
 * Returns `null` when the role is forbidden from observing the signal.
 */
export function projectSignalForRole(
  signal: SignalRecord,
  role: SignalViewerRole,
): ProjectedSignalView | null {
  if (!isSignalVisibleToRole(signal, role)) return null;

  if (role === 'worker') {
    const view: WorkerSignalView = {
      viewRole: 'worker',
      signalId: signal.signalId,
      contractVersion: signal.contractVersion,
      signalTypeKey: signal.signalTypeKey,
      typeVersion: signal.typeVersion,
      severity: signal.severity,
      recoverability: signal.recoverability,
      normalizedCode: signal.normalizedCode,
      status: signal.status,
      relatedObjects: signal.relatedObjects,
      scopeRefs: signal.scopeRefs,
      details: sanitizeWorkerDetails(signal.details),
      occurredAt: signal.occurredAt,
      recordedAt: signal.recordedAt,
    };
    return view;
  }

  if (role === 'orchestrator') {
    const view: OrchestratorSignalView = {
      viewRole: 'orchestrator',
      signalId: signal.signalId,
      contractVersion: signal.contractVersion,
      sourceIdentity: signal.sourceIdentity,
      signalTypeKey: signal.signalTypeKey,
      typeVersion: signal.typeVersion,
      severity: signal.severity,
      recoverability: signal.recoverability,
      consumerPlanes: signal.consumerPlanes,
      visibilityTier: signal.visibilityTier === 'orchestrator' ? 'orchestrator' : 'worker',
      normalizedCode: signal.normalizedCode,
      status: signal.status,
      relatedObjects: signal.relatedObjects,
      scopeRefs: signal.scopeRefs,
      requestId: signal.requestId,
      configFingerprint: signal.configFingerprint,
      details: signal.details,
      resolutionEventId: signal.resolutionEventId,
      supersededSignalId: signal.supersededSignalId,
      supersededBySignalId: signal.supersededBySignalId,
      occurredAt: signal.occurredAt,
      recordedAt: signal.recordedAt,
    };
    return view;
  }

  const view: OwnerAuditSignalView = {
    ...signal,
    viewRole: role,
  };
  return view;
}
