import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { CommandError, queryOne, throwIfPostgres, type SqlClient } from '../sql.js';

export const SIGNAL_INSTANCE_V2_CONTRACT_VERSION = 'agentdb.signal-instance.v2' as const;
export const SIGNAL_NOTIFY_CHANNEL = 'agentdb_signals' as const;

export type SignalContractVersion = 'agentdb.signal-instance.v1' | 'agentdb.signal-instance.v2';
export type SignalSeverity = 'low' | 'medium' | 'high' | 'critical';
export type SignalRecoverability =
  | 'automatic_retry'
  | 'agent_replan'
  | 'requires_user_input'
  | 'requires_operator'
  | 'nonrecoverable';
export type SignalConsumerPlane =
  | 'controller'
  | 'coding_agent'
  | 'policy_audit'
  | 'performance'
  | 'learning';
export type SignalVisibilityTier = 'worker' | 'orchestrator' | 'owner_audit';
export type SignalViewerRole = 'worker' | 'orchestrator' | 'owner' | 'auditor';
export type SignalStatus = 'active' | 'resolved' | 'superseded';
export type SignalClassification = 'public' | 'internal' | 'confidential' | 'restricted';

export interface SignalConfigFingerprint {
  readonly policy_set_digest?: string;
  readonly hook_spec_digest?: string;
  readonly agent_version_id?: string;
  readonly model_id?: string;
  readonly prompt_digest?: string;
}

export interface SignalRelatedObjectRef {
  readonly objectId: string;
  readonly roleName: string;
}

export interface SignalScopeRefs {
  readonly caseId?: string | null;
  readonly taskId?: string | null;
  readonly runId?: string | null;
  readonly workItemId?: string | null;
  readonly attemptId?: string | null;
  readonly executionId?: string | null;
  readonly actionId?: string | null;
}

export interface SignalRecordRow {
  readonly tenantId: string;
  readonly signalId: string;
  readonly contractVersion: SignalContractVersion;
  readonly sourceIdentity: string;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly visibilityTier: SignalVisibilityTier;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly scopeRefs: SignalScopeRefs;
  readonly requestId: string | null;
  readonly ruleId: string | null;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly sourceEvidence: Readonly<Record<string, unknown>>;
  readonly normalizedCode: string;
  readonly details: Readonly<Record<string, unknown>>;
  readonly provenance: Readonly<Record<string, unknown>>;
  readonly outputHashHex: string;
  readonly classification: SignalClassification;
  readonly retention: Readonly<Record<string, unknown>>;
  readonly status: SignalStatus;
  readonly resolutionEventId: string | null;
  readonly supersededSignalId: string | null;
  readonly supersededBySignalId: string | null;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

export interface IngestSignalCommandInput {
  readonly tenantId: string;
  readonly actorPrincipalId?: string | null;
  readonly contractVersion?: SignalContractVersion;
  readonly signalId?: string;
  readonly sourceIdentity: string;
  readonly signalTypeKey: string;
  readonly typeVersion?: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly consumerPlanes?: readonly SignalConsumerPlane[];
  readonly visibilityTier?: SignalVisibilityTier;
  readonly relatedObjects?: readonly SignalRelatedObjectRef[];
  readonly scopeRefs?: SignalScopeRefs;
  readonly requestId?: string | null;
  readonly ruleId?: string | null;
  readonly configFingerprint?: SignalConfigFingerprint | Readonly<Record<string, unknown>>;
  readonly sourceEvidence?: Readonly<Record<string, unknown>>;
  readonly normalizedCode: string;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly provenance?: Readonly<Record<string, unknown>>;
  readonly outputHashHex?: string;
  readonly classification?: SignalClassification;
  readonly retention?: Readonly<Record<string, unknown>>;
  readonly supersededSignalId?: string | null;
  readonly occurredAt?: string;
}

export interface IngestSignalCommandResult {
  readonly signal: SignalRecordRow;
  readonly deduplicated: boolean;
  readonly supersededSignalId: string | null;
  readonly eventId: string | null;
}

export interface ListSignalsCommandInput {
  readonly tenantId: string;
  readonly role: SignalViewerRole;
  readonly status?: SignalStatus;
  readonly signalTypeKey?: string;
  readonly consumerPlane?: SignalConsumerPlane;
  readonly caseId?: string;
  readonly runId?: string;
  readonly workItemId?: string;
  readonly requestId?: string;
  readonly limit?: number;
  readonly cursorRecordedAt?: string;
  readonly cursorSignalId?: string;
}

export interface ProjectedSignalPageRows {
  readonly items: ProjectedSignalRow[];
  /** Position of the last row read, present when more rows follow. Pass both back to resume. */
  readonly nextCursorRecordedAt: string | null;
  readonly nextCursorSignalId: string | null;
}

export interface WorkerSignalProjection {
  readonly viewRole: 'worker';
  readonly signalId: string;
  readonly contractVersion: SignalContractVersion;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly normalizedCode: string;
  readonly status: SignalStatus;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly scopeRefs: SignalScopeRefs;
  readonly details: Readonly<Record<string, unknown>>;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

export interface OrchestratorSignalProjection {
  readonly viewRole: 'orchestrator';
  readonly signalId: string;
  readonly contractVersion: SignalContractVersion;
  readonly sourceIdentity: string;
  readonly signalTypeKey: string;
  readonly typeVersion: number;
  readonly severity: SignalSeverity;
  readonly recoverability: SignalRecoverability;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly visibilityTier: Exclude<SignalVisibilityTier, 'owner_audit'>;
  readonly normalizedCode: string;
  readonly status: SignalStatus;
  readonly relatedObjects: readonly SignalRelatedObjectRef[];
  readonly scopeRefs: SignalScopeRefs;
  readonly requestId: string | null;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly details: Readonly<Record<string, unknown>>;
  readonly resolutionEventId: string | null;
  readonly supersededSignalId: string | null;
  readonly supersededBySignalId: string | null;
  readonly occurredAt: string;
  readonly recordedAt: string;
}

export interface OwnerAuditSignalProjection extends SignalRecordRow {
  readonly viewRole: 'owner' | 'auditor';
}

export type ProjectedSignalRow =
  | WorkerSignalProjection
  | OrchestratorSignalProjection
  | OwnerAuditSignalProjection;

const OWNER_AUDIT_ONLY_SIGNAL_TYPES = new Set([
  'decision.audit_sample',
  'decision.calibration',
  'policy.shadow_hit',
  'policy.ablation_candidate',
]);

const ORCHESTRATOR_MIN_SIGNAL_TYPES = new Set(['budget.pacing_tight', 'budget.pacing_slack']);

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

const VALID_PLANES = new Set<SignalConsumerPlane>([
  'controller',
  'coding_agent',
  'policy_audit',
  'performance',
  'learning',
]);

const FINGERPRINT_KEY_MAP: Readonly<Record<string, keyof SignalConfigFingerprint>> = {
  policy_set_digest: 'policy_set_digest',
  policySetDigest: 'policy_set_digest',
  hook_spec_digest: 'hook_spec_digest',
  hookSpecDigest: 'hook_spec_digest',
  agent_version_id: 'agent_version_id',
  agentVersionId: 'agent_version_id',
  model_id: 'model_id',
  modelId: 'model_id',
  prompt_digest: 'prompt_digest',
  promptDigest: 'prompt_digest',
};

const UPPER_CODE_RE = /^[A-Z][A-Z0-9_]{0,127}$/;
const LOWER_CODE_RE = /^[a-z][a-z0-9_]{0,127}$/;
const SHA256_HEX_RE = /^[0-9a-f]{64}$/i;

export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (value === true) return 'true';
  if (value === false) return 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new CommandError('validation_failed', 'non-finite number');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record)
      .filter((key) => record[key] !== undefined)
      .sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
  }
  throw new CommandError('validation_failed', 'unsupported json value');
}

export function sha256CanonicalPayload(payload: Readonly<Record<string, unknown>>): Buffer {
  return createHash('sha256').update(canonicalJson(payload), 'utf8').digest();
}

export function normalizeConfigFingerprint(
  value: Readonly<Record<string, unknown>> | undefined,
): SignalConfigFingerprint {
  if (!value) return {};
  const result: Record<string, string> = {};
  for (const [key, raw] of Object.entries(value)) {
    const canonical = FINGERPRINT_KEY_MAP[key];
    if (!canonical) continue;
    if (typeof raw === 'string' && raw.length > 0) {
      result[canonical] = raw;
    }
  }
  return result as SignalConfigFingerprint;
}

function canonicalizeSignalCode(code: string): string {
  if (typeof code !== 'string' || code.length === 0 || code.length > 128 || code !== code.trim()) {
    throw new CommandError('validation_failed', 'invalid normalized_code');
  }
  if (UPPER_CODE_RE.test(code)) return code;
  if (LOWER_CODE_RE.test(code)) return code.toUpperCase();
  throw new CommandError('validation_failed', 'invalid normalized_code');
}

export function resolveSignalVisibilityTier(input: {
  readonly signalTypeKey: string;
  readonly consumerPlanes: readonly SignalConsumerPlane[];
  readonly normalizedCode: string;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly requestedTier?: SignalVisibilityTier;
}): SignalVisibilityTier {
  const upperCode = input.normalizedCode.toUpperCase();
  const hasAuditCode = WORKER_FORBIDDEN_CODE_FRAGMENTS.some((f) => upperCode.includes(f));
  const hasAuditDetail = input.details
    ? Object.keys(input.details).some((k) => WORKER_REDACTED_DETAIL_KEYS.has(k))
    : false;

  let minimum: SignalVisibilityTier = 'worker';
  if (
    OWNER_AUDIT_ONLY_SIGNAL_TYPES.has(input.signalTypeKey) ||
    input.consumerPlanes.includes('policy_audit') ||
    hasAuditCode ||
    hasAuditDetail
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

interface RawSignalDbRow<Hash = Buffer> extends Record<string, unknown> {
  tenant_id: string;
  signal_id: string;
  contract_version: SignalContractVersion;
  source_identity: string;
  signal_type_key: string;
  type_version: number;
  severity: SignalSeverity;
  recoverability: SignalRecoverability;
  consumer_planes: SignalConsumerPlane[];
  visibility_tier: SignalVisibilityTier;
  related_objects: SignalRelatedObjectRef[];
  scope_refs: SignalScopeRefs;
  request_id: string | null;
  rule_id: string | null;
  config_fingerprint: SignalConfigFingerprint;
  source_evidence: Record<string, unknown>;
  normalized_code: string;
  details: Record<string, unknown>;
  provenance: Record<string, unknown>;
  output_hash: Hash;
  classification: SignalClassification;
  retention: Record<string, unknown>;
  status: SignalStatus;
  resolution_event_id: string | null;
  superseded_signal_id: string | null;
  superseded_by_signal_id: string | null;
  occurred_at: Date | string;
  recorded_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function mapRawSignalRow(row: RawSignalDbRow): SignalRecordRow {
  return {
    tenantId: row.tenant_id,
    signalId: row.signal_id,
    contractVersion: row.contract_version,
    sourceIdentity: row.source_identity,
    signalTypeKey: row.signal_type_key,
    typeVersion: Number(row.type_version),
    severity: row.severity,
    recoverability: row.recoverability,
    consumerPlanes: row.consumer_planes,
    visibilityTier: row.visibility_tier,
    relatedObjects: row.related_objects ?? [],
    scopeRefs: row.scope_refs ?? {},
    requestId: row.request_id,
    ruleId: row.rule_id,
    configFingerprint: row.config_fingerprint ?? {},
    sourceEvidence: row.source_evidence ?? {},
    normalizedCode: row.normalized_code,
    details: row.details ?? {},
    provenance: row.provenance ?? {},
    outputHashHex: Buffer.isBuffer(row.output_hash)
      ? row.output_hash.toString('hex')
      : String(row.output_hash),
    classification: row.classification,
    retention: row.retention ?? {},
    status: row.status,
    resolutionEventId: row.resolution_event_id,
    supersededSignalId: row.superseded_signal_id,
    supersededBySignalId: row.superseded_by_signal_id,
    occurredAt: toIso(row.occurred_at),
    recordedAt: toIso(row.recorded_at),
  };
}

function sanitizeWorkerDetails(
  details: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(details)) {
    if (WORKER_REDACTED_DETAIL_KEYS.has(key)) continue;
    out[key] = value;
  }
  return out;
}

export function projectSignalRowForRole(
  signal: SignalRecordRow,
  role: SignalViewerRole,
): ProjectedSignalRow | null {
  const upperCode = signal.normalizedCode.toUpperCase();
  const hasAuditCode = WORKER_FORBIDDEN_CODE_FRAGMENTS.some((f) => upperCode.includes(f));

  if (role === 'worker') {
    if (
      signal.visibilityTier !== 'worker' ||
      OWNER_AUDIT_ONLY_SIGNAL_TYPES.has(signal.signalTypeKey) ||
      signal.consumerPlanes.includes('policy_audit') ||
      hasAuditCode
    ) {
      return null;
    }
    return {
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
  }

  if (role === 'orchestrator') {
    if (
      signal.visibilityTier === 'owner_audit' ||
      OWNER_AUDIT_ONLY_SIGNAL_TYPES.has(signal.signalTypeKey) ||
      signal.consumerPlanes.includes('policy_audit') ||
      hasAuditCode
    ) {
      return null;
    }
    return {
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
  }

  return {
    ...signal,
    viewRole: role,
  };
}

export async function appendCoreEvent(
  client: SqlClient,
  input: {
    readonly tenantId: string;
    readonly eventId?: string;
    readonly eventType: string;
    readonly caseId?: string | null;
    readonly taskId?: string | null;
    readonly runId?: string | null;
    readonly workItemId?: string | null;
    readonly executionId?: string | null;
    readonly actionId?: string | null;
    readonly actorPrincipalId?: string | null;
    readonly requestId?: string | null;
    readonly configFingerprint?: SignalConfigFingerprint | Readonly<Record<string, unknown>>;
    readonly sourceIdentity?: string | null;
    readonly causationEventId?: string | null;
    readonly payload: Readonly<Record<string, unknown>>;
    readonly occurredAt?: string;
  },
): Promise<{ readonly seq: string; readonly eventId: string; readonly payloadSha256: Buffer }> {
  const eventId = input.eventId ?? randomUUID();
  const payloadSha256 = sha256CanonicalPayload(input.payload);
  const row = await queryOne<{ seq: string; event_id: string }>(
    client,
    `INSERT INTO core.events (
       tenant_id, event_id, event_type, case_id, task_id, run_id,
       work_item_id, execution_id, action_id, actor_principal_id,
       request_id, config_fingerprint, source_identity, causation_event_id,
       payload, payload_sha256, occurred_at
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6::uuid,
       $7::uuid, $8::uuid, $9::uuid, $10::uuid,
       $11, $12::jsonb, $13, $14::uuid,
       $15::jsonb, $16, COALESCE($17::timestamptz, core.now_utc())
     )
     RETURNING seq::text AS seq, event_id`,
    [
      input.tenantId,
      eventId,
      input.eventType,
      input.caseId ?? null,
      input.taskId ?? null,
      input.runId ?? null,
      input.workItemId ?? null,
      input.executionId ?? null,
      input.actionId ?? null,
      input.actorPrincipalId ?? null,
      input.requestId ?? null,
      JSON.stringify(input.configFingerprint ?? {}),
      input.sourceIdentity ?? null,
      input.causationEventId ?? null,
      JSON.stringify(input.payload),
      payloadSha256,
      input.occurredAt ?? null,
    ],
  );
  if (!row) throw new CommandError('internal_error', 'failed to append core.events row');
  return { seq: row.seq, eventId: row.event_id, payloadSha256 };
}

export async function registerSignalTypeVersion(
  client: SqlClient,
  input: {
    readonly typeKey: string;
    readonly displayName: string;
    readonly typeVersion?: number;
    readonly contract: Readonly<Record<string, unknown>>;
  },
): Promise<{ readonly typeKey: string; readonly typeVersion: number }> {
  const typeVersion = input.typeVersion ?? 1;
  await queryOne(
    client,
    `INSERT INTO core.signal_types (type_key, display_name)
     VALUES ($1, $2)
     ON CONFLICT (type_key) DO NOTHING`,
    [input.typeKey, input.displayName],
  );
  await queryOne(
    client,
    `INSERT INTO core.signal_type_versions (type_key, type_version, contract)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (type_key, type_version) DO NOTHING`,
    [input.typeKey, typeVersion, JSON.stringify(input.contract)],
  );
  return { typeKey: input.typeKey, typeVersion };
}

/**
 * Ingests a signal into `core.signals` (v2, backward-compatible with v1) with:
 * - idempotent deduplication on `(tenant_id, source_identity, output_hash)`
 * - explicit or same-source active supersession (`superseded_signal_id` / `superseded_by_signal_id`)
 * - immutable `config_fingerprint`, `request_id`, and `rule_id` stamping
 * - attributed `core.events` append
 * - automatic PostgreSQL `NOTIFY agentdb_signals` via `signals_notify_change` trigger on commit
 */
export async function ingestSignal(
  client: SqlClient,
  input: IngestSignalCommandInput,
): Promise<IngestSignalCommandResult> {
  const contractVersion = input.contractVersion ?? SIGNAL_INSTANCE_V2_CONTRACT_VERSION;
  const typeVersion = input.typeVersion ?? 1;
  const normalizedCode = canonicalizeSignalCode(input.normalizedCode);
  const rawPlanes = input.consumerPlanes?.length ? input.consumerPlanes : (['controller'] as const);
  const consumerPlanes: SignalConsumerPlane[] = [];
  for (const plane of rawPlanes) {
    if (!VALID_PLANES.has(plane)) {
      throw new CommandError('validation_failed', `unsupported consumer plane: ${plane}`);
    }
    if (!consumerPlanes.includes(plane)) consumerPlanes.push(plane);
  }

  const details = input.details ?? {};
  const relatedObjects = input.relatedObjects ?? [];
  const scopeRefs = input.scopeRefs ?? {};
  const configFingerprint = normalizeConfigFingerprint(
    input.configFingerprint as Readonly<Record<string, unknown>> | undefined,
  );
  const requestId = input.requestId ?? null;
  const ruleId = input.ruleId ?? null;
  const provenance = input.provenance ?? {};
  const classification = input.classification ?? 'internal';
  const retention = input.retention ?? {};

  const visibilityTier = resolveSignalVisibilityTier({
    signalTypeKey: input.signalTypeKey,
    consumerPlanes,
    normalizedCode,
    details,
    ...(input.visibilityTier !== undefined ? { requestedTier: input.visibilityTier } : {}),
  });

  const explicitHash = input.outputHashHex ?? (provenance['outputHash'] as string | undefined);
  let outputHash: Buffer;
  if (explicitHash !== undefined) {
    if (typeof explicitHash !== 'string' || !SHA256_HEX_RE.test(explicitHash)) {
      throw new CommandError('validation_failed', 'invalid outputHash');
    }
    outputHash = Buffer.from(explicitHash, 'hex');
  } else {
    outputHash = createHash('sha256')
      .update('agentdb.signal-output.v2\0', 'utf8')
      .update(
        canonicalJson({
          contractVersion,
          sourceIdentity: input.sourceIdentity,
          signalTypeKey: input.signalTypeKey,
          typeVersion,
          severity: input.severity,
          recoverability: input.recoverability,
          consumerPlanes,
          normalizedCode,
          requestId,
          ruleId,
          configFingerprint,
          scopeRefs,
          relatedObjects,
          details,
        }),
        'utf8',
      )
      .digest();
  }

  // An unregistered type version is a caller error, not the foreign-key failure of the insert.
  const registered = await queryOne<{ registered: boolean }>(
    client,
    `SELECT EXISTS (SELECT 1 FROM core.signal_type_versions
                     WHERE type_key = $1 AND type_version = $2) AS registered`,
    [input.signalTypeKey, typeVersion],
  );
  if (registered?.registered !== true) {
    throw new CommandError('not_found', 'signal type version is not registered');
  }

  // Serialize concurrent ingests for the same (tenant_id, source_identity) so dedup & supersession never race.
  await queryOne(client, `SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))`, [
    input.tenantId,
    input.sourceIdentity,
  ]);

  // 1. Deduplication check on (tenant_id, source_identity, output_hash).
  const existingExact = await queryOne<RawSignalDbRow>(
    client,
    `SELECT *
       FROM core.signals
      WHERE tenant_id = $1::uuid
        AND source_identity = $2
        AND output_hash = $3
      LIMIT 1`,
    [input.tenantId, input.sourceIdentity, outputHash],
  );
  if (existingExact) {
    const mapped = mapRawSignalRow(existingExact);
    const evId =
      typeof mapped.sourceEvidence['eventId'] === 'string'
        ? mapped.sourceEvidence['eventId']
        : null;
    return {
      signal: mapped,
      deduplicated: true,
      supersededSignalId: mapped.supersededSignalId,
      eventId: evId,
    };
  }

  // 2. Resolve supersession target (explicit supersededSignalId or current active signal for same sourceIdentity).
  let prevSignalId: string | null = null;
  if (input.supersededSignalId) {
    const target = await queryOne<{ signal_id: string; status: string }>(
      client,
      `SELECT signal_id, status
         FROM core.signals
        WHERE tenant_id = $1::uuid
          AND signal_id = $2::uuid
        FOR UPDATE`,
      [input.tenantId, input.supersededSignalId],
    );
    if (!target) {
      throw new CommandError('not_found', 'superseded_signal_id not found');
    }
    if (target.status !== 'active') {
      throw new CommandError('invalid_transition', 'cannot supersede non-active signal');
    }
    prevSignalId = target.signal_id;
  }

  const activeForSource = await queryOne<{ signal_id: string }>(
    client,
    `SELECT signal_id
       FROM core.signals
      WHERE tenant_id = $1::uuid
        AND source_identity = $2
        AND status = 'active'
      FOR UPDATE`,
    [input.tenantId, input.sourceIdentity],
  );
  if (activeForSource) {
    if (prevSignalId && prevSignalId !== activeForSource.signal_id) {
      throw new CommandError(
        'version_conflict',
        'another active signal exists for the same source_identity',
      );
    }
    prevSignalId = activeForSource.signal_id;
  }

  const newSignalId = input.signalId ?? randomUUID();
  if (prevSignalId && prevSignalId === newSignalId) {
    throw new CommandError('validation_failed', 'signal cannot supersede itself');
  }

  // 3. Mark predecessor superseded BEFORE inserting new active row so signals_active_source_uidx stays clear.
  //    The self-referencing FK superseded_by_signal_id is DEFERRABLE INITIALLY DEFERRED.
  if (prevSignalId) {
    await queryOne(
      client,
      `UPDATE core.signals
          SET status = 'superseded',
              superseded_by_signal_id = $3::uuid
        WHERE tenant_id = $1::uuid
          AND signal_id = $2::uuid
          AND status = 'active'`,
      [input.tenantId, prevSignalId, newSignalId],
    );
  }

  // 4. Append attributed event to core.events.
  const appendedEvent = await appendCoreEvent(client, {
    tenantId: input.tenantId,
    eventType: prevSignalId ? 'signal.superseded' : 'signal.recorded',
    caseId: scopeRefs.caseId ?? null,
    taskId: scopeRefs.taskId ?? null,
    runId: scopeRefs.runId ?? null,
    workItemId: scopeRefs.workItemId ?? null,
    executionId: scopeRefs.executionId ?? null,
    actionId: scopeRefs.actionId ?? null,
    actorPrincipalId: input.actorPrincipalId ?? null,
    requestId,
    configFingerprint,
    payload: {
      signalId: newSignalId,
      contractVersion,
      sourceIdentity: input.sourceIdentity,
      signalTypeKey: input.signalTypeKey,
      typeVersion,
      severity: input.severity,
      recoverability: input.recoverability,
      consumerPlanes,
      visibilityTier,
      normalizedCode,
      ruleId,
      supersededSignalId: prevSignalId,
    },
    ...(input.occurredAt !== undefined ? { occurredAt: input.occurredAt } : {}),
  });

  const mergedEvidence: Record<string, unknown> = {
    ...(input.sourceEvidence ?? {}),
    eventId:
      typeof input.sourceEvidence?.['eventId'] === 'string'
        ? input.sourceEvidence['eventId']
        : appendedEvent.eventId,
    recordedEventId: appendedEvent.eventId,
  };

  // 5. Insert new active row into core.signals (fires signals_notify_change trigger -> NOTIFY agentdb_signals).
  const inserted = await queryOne<RawSignalDbRow>(
    client,
    `INSERT INTO core.signals (
       tenant_id, signal_id, contract_version, source_identity,
       signal_type_key, type_version, severity, recoverability,
       consumer_planes, visibility_tier, related_objects, scope_refs,
       request_id, rule_id, config_fingerprint, source_evidence,
       normalized_code, details, provenance, output_hash,
       classification, retention, status, superseded_signal_id, occurred_at
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4,
       $5, $6, $7, $8,
       $9::text[], $10, $11::jsonb, $12::jsonb,
       $13, $14, $15::jsonb, $16::jsonb,
       $17, $18::jsonb, $19::jsonb, $20,
       $21, $22::jsonb, 'active', $23::uuid, COALESCE($24::timestamptz, core.now_utc())
     )
     RETURNING *`,
    [
      input.tenantId,
      newSignalId,
      contractVersion,
      input.sourceIdentity,
      input.signalTypeKey,
      typeVersion,
      input.severity,
      input.recoverability,
      consumerPlanes,
      visibilityTier,
      JSON.stringify(relatedObjects),
      JSON.stringify(scopeRefs),
      requestId,
      ruleId,
      JSON.stringify(configFingerprint),
      JSON.stringify(mergedEvidence),
      normalizedCode,
      JSON.stringify(details),
      JSON.stringify({ ...provenance, outputHash: outputHash.toString('hex') }),
      outputHash,
      classification,
      JSON.stringify(retention),
      prevSignalId,
      input.occurredAt ?? null,
    ],
  );
  if (!inserted) {
    throw new CommandError('internal_error', 'failed to insert core.signals row');
  }

  return {
    signal: mapRawSignalRow(inserted),
    deduplicated: false,
    supersededSignalId: prevSignalId,
    eventId: appendedEvent.eventId,
  };
}

export async function resolveSignal(
  client: SqlClient,
  input: {
    readonly tenantId: string;
    readonly signalId: string;
    readonly resolutionEventId?: string;
    readonly actorPrincipalId?: string | null;
    readonly requestId?: string | null;
    readonly reason?: string;
  },
): Promise<SignalRecordRow> {
  let resolutionEventId = input.resolutionEventId;
  if (!resolutionEventId) {
    const ev = await appendCoreEvent(client, {
      tenantId: input.tenantId,
      eventType: 'signal.resolved',
      actorPrincipalId: input.actorPrincipalId ?? null,
      requestId: input.requestId ?? null,
      payload: {
        signalId: input.signalId,
        reason: input.reason ?? 'resolved',
      },
    });
    resolutionEventId = ev.eventId;
  }

  const updated = await queryOne<RawSignalDbRow>(
    client,
    `UPDATE core.signals
        SET status = 'resolved',
            resolution_event_id = $3::uuid
      WHERE tenant_id = $1::uuid
        AND signal_id = $2::uuid
        AND status = 'active'
      RETURNING *`,
    [input.tenantId, input.signalId, resolutionEventId],
  );
  if (!updated) {
    throw new CommandError('invalid_transition', 'active signal not found for resolution');
  }
  return mapRawSignalRow(updated);
}

/**
 * Anti-Goodhart asymmetric role-projected `GET /v1/signals` query.
 * Enforces visibility directly in SQL AND projects role-appropriate fields.
 */
export async function listSignalsForRole(
  client: SqlClient,
  query: ListSignalsCommandInput,
): Promise<ProjectedSignalRow[]> {
  return (await listSignalsPageForRole(client, query)).items;
}

/**
 * One page of {@link listSignalsForRole} with its continuation cursor. Rows are ordered by
 * (recorded_at DESC, signal_id DESC) and a page resumes strictly after the cursor tuple, so rows
 * that share a timestamp are neither skipped nor repeated. The cursor timestamp keeps the
 * column's microseconds: `recordedAt` in items is rounded to milliseconds and cannot resume.
 */
export async function listSignalsPageForRole(
  client: SqlClient,
  query: ListSignalsCommandInput,
): Promise<ProjectedSignalPageRows> {
  const limit = Math.max(1, Math.min(200, query.limit ?? 50));
  const conditions: string[] = ['tenant_id = $1::uuid'];
  const values: unknown[] = [query.tenantId];

  if (query.role === 'worker') {
    conditions.push(`visibility_tier = 'worker'`);
    conditions.push(`NOT ('policy_audit' = ANY(consumer_planes))`);
    conditions.push(
      `signal_type_key NOT IN ('decision.audit_sample', 'decision.calibration', 'policy.shadow_hit', 'policy.ablation_candidate')`,
    );
  } else if (query.role === 'orchestrator') {
    conditions.push(`visibility_tier IN ('worker', 'orchestrator')`);
    conditions.push(`NOT ('policy_audit' = ANY(consumer_planes))`);
    conditions.push(
      `signal_type_key NOT IN ('decision.audit_sample', 'decision.calibration', 'policy.shadow_hit', 'policy.ablation_candidate')`,
    );
  }

  if (query.status) {
    values.push(query.status);
    conditions.push(`status = $${values.length}`);
  }
  if (query.signalTypeKey) {
    values.push(query.signalTypeKey);
    conditions.push(`signal_type_key = $${values.length}`);
  }
  if (query.consumerPlane) {
    values.push(query.consumerPlane);
    conditions.push(`$${values.length} = ANY(consumer_planes)`);
  }
  if (query.caseId) {
    values.push(query.caseId);
    conditions.push(`scope_refs->>'caseId' = $${values.length}`);
  }
  if (query.runId) {
    values.push(query.runId);
    conditions.push(`scope_refs->>'runId' = $${values.length}`);
  }
  if (query.workItemId) {
    values.push(query.workItemId);
    conditions.push(`scope_refs->>'workItemId' = $${values.length}`);
  }
  if (query.requestId) {
    values.push(query.requestId);
    conditions.push(`request_id = $${values.length}`);
  }
  if (query.cursorRecordedAt && query.cursorSignalId) {
    values.push(query.cursorRecordedAt, query.cursorSignalId);
    conditions.push(
      `(recorded_at, signal_id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`,
    );
  } else if (query.cursorRecordedAt) {
    values.push(query.cursorRecordedAt);
    conditions.push(`recorded_at < $${values.length}::timestamptz`);
  }

  // One row past the page tells whether another page follows.
  values.push(limit + 1);
  const from = `FROM core.signals s
      WHERE ${conditions.join(' AND ')}
      ORDER BY recorded_at DESC, signal_id DESC
      LIMIT $${values.length}`;
  const cursorColumn = `to_char(recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_recorded_at`;
  // Bound prepared statements to the three fixed visibility predicates.
  // Optional filters keep their parameterized, unnamed plans.
  let rows: (RawSignalDbRow & { cursor_recorded_at: string })[];
  try {
    if (client instanceof pg.Client && values.length === 2) {
      const visibility =
        query.role === 'worker' || query.role === 'orchestrator' ? query.role : 'full';
      // A single composite JSON column avoids describing and parsing every
      // field individually. Decode bytea with the same parser as SELECT *.
      const result = await client.query<{
        to_json: RawSignalDbRow<string>;
        cursor_recorded_at: string;
      }>({
        name: `signals-list-json-v2-${visibility}`,
        text: `SELECT to_json(s), ${cursorColumn} ${from}`,
        values,
      });
      const decodeHash = pg.types.getTypeParser(pg.types.builtins.BYTEA);
      rows = result.rows.map(({ to_json, cursor_recorded_at }) => ({
        ...to_json,
        output_hash: decodeHash(to_json.output_hash),
        cursor_recorded_at,
      }));
    } else {
      rows = (
        await client.query<RawSignalDbRow & { cursor_recorded_at: string }>(
          `SELECT *, ${cursorColumn} ${from}`,
          values,
        )
      ).rows;
    }
  } catch (error) {
    throwIfPostgres(error);
  }

  const page = rows.slice(0, limit);
  const last = rows.length > limit ? page[page.length - 1] : undefined;
  const projected: ProjectedSignalRow[] = [];
  for (const { cursor_recorded_at: _cursor, ...row } of page) {
    const view = projectSignalRowForRole(mapRawSignalRow(row), query.role);
    if (view) projected.push(view);
  }
  // The cursor names the last row read, not the last one projected, so rows the
  // role cannot see never stall or rewind the walk.
  return {
    items: projected,
    nextCursorRecordedAt: last?.cursor_recorded_at ?? null,
    nextCursorSignalId: last?.signal_id ?? null,
  };
}

export async function getSignalByIdForRole(
  client: SqlClient,
  input: { readonly tenantId: string; readonly signalId: string; readonly role: SignalViewerRole },
): Promise<ProjectedSignalRow | undefined> {
  const row = await queryOne<RawSignalDbRow>(
    client,
    `SELECT *
       FROM core.signals
      WHERE tenant_id = $1::uuid
        AND signal_id = $2::uuid
      LIMIT 1`,
    [input.tenantId, input.signalId],
  );
  if (!row) return undefined;
  return projectSignalRowForRole(mapRawSignalRow(row), input.role) ?? undefined;
}
