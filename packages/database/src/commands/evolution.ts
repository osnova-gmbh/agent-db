import { randomUUID } from 'node:crypto';
import { CommandError, queryOne, queryRows, type SqlClient } from '../sql.js';
import {
  appendCoreEvent,
  normalizeConfigFingerprint,
  type SignalConfigFingerprint,
} from './signals.js';

export type LearningTier = 1 | 2 | 3;
export type LearningStatus = 'proposed' | 'replayed' | 'trial' | 'adopted' | 'rejected' | 'retired';
export type ExperimentKind = 'aa' | 'paired_ablation' | 'shadow_trial' | 'budget_pacing';
export type ExperimentStatus = 'planned' | 'running' | 'completed' | 'aborted';

const IMMUTABLE_WALL_SURFACES = new Set([
  'pq_auth',
  'pq_transport',
  'tenant_rls',
  'rls_policy',
  'measurement_code',
  'audit_sampler',
  'financial_wall',
  'wall_guard',
]);

export interface CreateLearningCommandInput {
  readonly tenantId: string;
  readonly learningId?: string;
  readonly proposalKey: string;
  readonly targetSurface: string;
  readonly ruleId?: string | null;
  readonly isWall?: boolean;
  readonly tier: LearningTier;
  readonly status?: LearningStatus;
  readonly configFingerprint?: SignalConfigFingerprint | Readonly<Record<string, unknown>>;
  readonly evidenceSignalIds?: readonly string[];
  readonly replayEvidence?: Readonly<Record<string, unknown>>;
  readonly predictionInterval?: Readonly<Record<string, unknown>> | null;
  readonly proposedDiff?: Readonly<Record<string, unknown>>;
  readonly rationale: string;
  readonly proposedByPrincipalId?: string | null;
}

export interface UpdateLearningCommandInput {
  readonly tenantId: string;
  readonly learningId: string;
  readonly status?: LearningStatus;
  readonly isWall?: boolean;
  readonly tier?: LearningTier;
  readonly replayEvidence?: Readonly<Record<string, unknown>>;
  readonly predictionInterval?: Readonly<Record<string, unknown>> | null;
  readonly ratifiedByPrincipalId?: string | null;
  readonly ratifiedAt?: string | null;
}

export interface LearningRecordRow {
  readonly tenantId: string;
  readonly learningId: string;
  readonly proposalKey: string;
  readonly targetSurface: string;
  readonly ruleId: string | null;
  readonly isWall: boolean;
  readonly tier: LearningTier;
  readonly status: LearningStatus;
  readonly configFingerprint: SignalConfigFingerprint;
  readonly evidenceSignalIds: readonly string[];
  readonly replayEvidence: Readonly<Record<string, unknown>>;
  readonly predictionInterval: Readonly<Record<string, unknown>> | null;
  readonly proposedDiff: Readonly<Record<string, unknown>>;
  readonly rationale: string;
  readonly proposedByPrincipalId: string | null;
  readonly ratifiedByPrincipalId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly ratifiedAt: string | null;
}

export interface CreateExperimentCommandInput {
  readonly tenantId: string;
  readonly experimentId?: string;
  readonly learningId?: string | null;
  readonly experimentKind: ExperimentKind;
  readonly isWall?: boolean;
  readonly status?: ExperimentStatus;
  readonly controlFingerprint?: SignalConfigFingerprint | Readonly<Record<string, unknown>>;
  readonly treatmentFingerprint?: SignalConfigFingerprint | Readonly<Record<string, unknown>>;
  readonly metrics?: Readonly<Record<string, unknown>>;
  readonly predictionInterval?: Readonly<Record<string, unknown>> | null;
  readonly startedAt?: string | null;
  readonly finishedAt?: string | null;
  readonly actorPrincipalId?: string | null;
}

export interface ExperimentRecordRow {
  readonly tenantId: string;
  readonly experimentId: string;
  readonly learningId: string | null;
  readonly experimentKind: ExperimentKind;
  readonly isWall: boolean;
  readonly status: ExperimentStatus;
  readonly controlFingerprint: SignalConfigFingerprint;
  readonly treatmentFingerprint: SignalConfigFingerprint;
  readonly metrics: Readonly<Record<string, unknown>>;
  readonly predictionInterval: Readonly<Record<string, unknown>> | null;
  readonly startedAt: string | null;
  readonly finishedAt: string | null;
  readonly createdAt: string;
}

interface RawLearningDbRow extends Record<string, unknown> {
  tenant_id: string;
  learning_id: string;
  proposal_key: string;
  target_surface: string;
  rule_id: string | null;
  is_wall: boolean;
  tier: number;
  status: LearningStatus;
  config_fingerprint: SignalConfigFingerprint;
  evidence_signal_ids: string[];
  replay_evidence: Record<string, unknown>;
  prediction_interval: Record<string, unknown> | null;
  proposed_diff: Record<string, unknown>;
  rationale: string;
  proposed_by_principal_id: string | null;
  ratified_by_principal_id: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  ratified_at: Date | string | null;
}

interface RawExperimentDbRow extends Record<string, unknown> {
  tenant_id: string;
  experiment_id: string;
  learning_id: string | null;
  experiment_kind: ExperimentKind;
  is_wall: boolean;
  status: ExperimentStatus;
  control_fingerprint: SignalConfigFingerprint;
  treatment_fingerprint: SignalConfigFingerprint;
  metrics: Record<string, unknown>;
  prediction_interval: Record<string, unknown> | null;
  started_at: Date | string | null;
  finished_at: Date | string | null;
  created_at: Date | string;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toNullableIso(value: Date | string | null): string | null {
  return value === null ? null : toIso(value);
}

function mapLearningRow(row: RawLearningDbRow): LearningRecordRow {
  return {
    tenantId: row.tenant_id,
    learningId: row.learning_id,
    proposalKey: row.proposal_key,
    targetSurface: row.target_surface,
    ruleId: row.rule_id,
    isWall: Boolean(row.is_wall),
    tier: Number(row.tier) as LearningTier,
    status: row.status,
    configFingerprint: row.config_fingerprint ?? {},
    evidenceSignalIds: row.evidence_signal_ids ?? [],
    replayEvidence: row.replay_evidence ?? {},
    predictionInterval: row.prediction_interval ?? null,
    proposedDiff: row.proposed_diff ?? {},
    rationale: row.rationale,
    proposedByPrincipalId: row.proposed_by_principal_id,
    ratifiedByPrincipalId: row.ratified_by_principal_id,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    ratifiedAt: toNullableIso(row.ratified_at),
  };
}

function mapExperimentRow(row: RawExperimentDbRow): ExperimentRecordRow {
  return {
    tenantId: row.tenant_id,
    experimentId: row.experiment_id,
    learningId: row.learning_id,
    experimentKind: row.experiment_kind,
    isWall: Boolean(row.is_wall),
    status: row.status,
    controlFingerprint: row.control_fingerprint ?? {},
    treatmentFingerprint: row.treatment_fingerprint ?? {},
    metrics: row.metrics ?? {},
    predictionInterval: row.prediction_interval ?? null,
    startedAt: toNullableIso(row.started_at),
    finishedAt: toNullableIso(row.finished_at),
    createdAt: toIso(row.created_at),
  };
}

function mapEvolutionDbError(error: unknown): never {
  const rec = (typeof error === 'object' && error !== null ? error : {}) as {
    code?: string;
    constraint?: string;
    message?: string;
    detail?: string;
  };
  if (
    rec.message === 'policy_denied' ||
    rec.constraint === 'learnings_wall_boundary_check' ||
    rec.constraint === 'experiments_wall_boundary_check'
  ) {
    throw new CommandError('policy_denied', 'immutable wall boundary cannot be mutated');
  }
  if (rec.code === '23505') {
    throw new CommandError('version_conflict', 'evolution record already exists');
  }
  if (rec.code === '23514' || rec.code === '22P02') {
    throw new CommandError('validation_failed', rec.constraint ?? rec.detail);
  }
  throw error;
}

/**
 * Persists a learning proposal into `core.learnings`.
 * Any wall mutation (`isWall: true`, `tier: 3`, or an immutable wall `targetSurface`)
 * is refused by both the wall-surface classifier and PostgreSQL's `learnings_wall_guard`
 * trigger + `learnings_wall_boundary_check` constraint with `CommandError('policy_denied')`.
 */
export async function createLearning(
  client: SqlClient,
  input: CreateLearningCommandInput,
): Promise<LearningRecordRow> {
  const effectiveIsWall =
    Boolean(input.isWall) || IMMUTABLE_WALL_SURFACES.has(input.targetSurface.trim().toLowerCase());
  const learningId = input.learningId ?? randomUUID();
  const configFingerprint = normalizeConfigFingerprint(
    input.configFingerprint as Readonly<Record<string, unknown>> | undefined,
  );

  let row: RawLearningDbRow | undefined;
  try {
    const result = await client.query<RawLearningDbRow>(
      `INSERT INTO core.learnings (
         tenant_id, learning_id, proposal_key, target_surface, rule_id,
         is_wall, tier, status, config_fingerprint, evidence_signal_ids,
         replay_evidence, prediction_interval, proposed_diff, rationale,
         proposed_by_principal_id
       ) VALUES (
         $1::uuid, $2::uuid, $3, $4, $5,
         $6, $7, $8, $9::jsonb, $10::uuid[],
         $11::jsonb, $12::jsonb, $13::jsonb, $14,
         $15::uuid
       )
       RETURNING *`,
      [
        input.tenantId,
        learningId,
        input.proposalKey,
        input.targetSurface,
        input.ruleId ?? null,
        effectiveIsWall,
        input.tier,
        input.status ?? 'proposed',
        JSON.stringify(configFingerprint),
        input.evidenceSignalIds ?? [],
        JSON.stringify(input.replayEvidence ?? {}),
        input.predictionInterval ? JSON.stringify(input.predictionInterval) : null,
        JSON.stringify(input.proposedDiff ?? {}),
        input.rationale,
        input.proposedByPrincipalId ?? null,
      ],
    );
    row = result.rows[0];
  } catch (error) {
    mapEvolutionDbError(error);
  }
  if (!row) throw new CommandError('internal_error', 'failed to insert core.learnings row');

  const mapped = mapLearningRow(row);
  await appendCoreEvent(client, {
    tenantId: input.tenantId,
    eventType: 'evolution.learning.proposed',
    actorPrincipalId: input.proposedByPrincipalId ?? null,
    configFingerprint,
    payload: {
      learningId: mapped.learningId,
      proposalKey: mapped.proposalKey,
      targetSurface: mapped.targetSurface,
      tier: mapped.tier,
      status: mapped.status,
      ruleId: mapped.ruleId,
    },
  });

  return mapped;
}

export async function updateLearning(
  client: SqlClient,
  input: UpdateLearningCommandInput,
): Promise<LearningRecordRow> {
  let row: RawLearningDbRow | undefined;
  try {
    const result = await client.query<RawLearningDbRow>(
      `UPDATE core.learnings
          SET status = COALESCE($3, status),
              is_wall = COALESCE($4, is_wall),
              tier = COALESCE($5, tier),
              replay_evidence = COALESCE($6::jsonb, replay_evidence),
              prediction_interval = CASE
                WHEN $7::boolean THEN $8::jsonb
                ELSE prediction_interval
              END,
              ratified_by_principal_id = COALESCE($9::uuid, ratified_by_principal_id),
              ratified_at = COALESCE($10::timestamptz, ratified_at),
              updated_at = core.now_utc()
        WHERE tenant_id = $1::uuid
          AND learning_id = $2::uuid
        RETURNING *`,
      [
        input.tenantId,
        input.learningId,
        input.status ?? null,
        input.isWall ?? null,
        input.tier ?? null,
        input.replayEvidence !== undefined ? JSON.stringify(input.replayEvidence) : null,
        input.predictionInterval !== undefined,
        input.predictionInterval ? JSON.stringify(input.predictionInterval) : null,
        input.ratifiedByPrincipalId ?? null,
        input.ratifiedAt ?? null,
      ],
    );
    row = result.rows[0];
  } catch (error) {
    mapEvolutionDbError(error);
  }
  if (!row) throw new CommandError('not_found', 'learning record not found');
  return mapLearningRow(row);
}

export interface ListLearningsQueryInput {
  readonly tenantId: string;
  readonly status?: LearningStatus;
  readonly targetSurface?: string;
  readonly limit?: number;
}

export async function listLearnings(
  client: SqlClient,
  query: ListLearningsQueryInput,
): Promise<LearningRecordRow[]> {
  const limit = Math.max(1, Math.min(200, query.limit ?? 50));
  const conditions: string[] = ['tenant_id = $1::uuid'];
  const values: unknown[] = [query.tenantId];

  if (query.status) {
    values.push(query.status);
    conditions.push(`status = $${values.length}`);
  }
  if (query.targetSurface) {
    values.push(query.targetSurface);
    conditions.push(`target_surface = $${values.length}`);
  }
  values.push(limit);

  const rows = await queryRows<RawLearningDbRow>(
    client,
    `SELECT *
       FROM core.learnings
      WHERE ${conditions.join(' AND ')}
      ORDER BY created_at DESC, learning_id DESC
      LIMIT $${values.length}`,
    values,
  );
  return rows.map(mapLearningRow);
}

export async function createExperiment(
  client: SqlClient,
  input: CreateExperimentCommandInput,
): Promise<ExperimentRecordRow> {
  const experimentId = input.experimentId ?? randomUUID();
  const controlFingerprint = normalizeConfigFingerprint(
    input.controlFingerprint as Readonly<Record<string, unknown>> | undefined,
  );
  const treatmentFingerprint = normalizeConfigFingerprint(
    input.treatmentFingerprint as Readonly<Record<string, unknown>> | undefined,
  );

  let row: RawExperimentDbRow | undefined;
  try {
    const result = await client.query<RawExperimentDbRow>(
      `INSERT INTO core.experiments (
         tenant_id, experiment_id, learning_id, experiment_kind,
         is_wall, status, control_fingerprint, treatment_fingerprint,
         metrics, prediction_interval, started_at, finished_at
       ) VALUES (
         $1::uuid, $2::uuid, $3::uuid, $4,
         $5, $6, $7::jsonb, $8::jsonb,
         $9::jsonb, $10::jsonb, $11::timestamptz, $12::timestamptz
       )
       RETURNING *`,
      [
        input.tenantId,
        experimentId,
        input.learningId ?? null,
        input.experimentKind,
        Boolean(input.isWall),
        input.status ?? 'planned',
        JSON.stringify(controlFingerprint),
        JSON.stringify(treatmentFingerprint),
        JSON.stringify(input.metrics ?? {}),
        input.predictionInterval ? JSON.stringify(input.predictionInterval) : null,
        input.startedAt ?? null,
        input.finishedAt ?? null,
      ],
    );
    row = result.rows[0];
  } catch (error) {
    mapEvolutionDbError(error);
  }
  if (!row) throw new CommandError('internal_error', 'failed to insert core.experiments row');

  const mapped = mapExperimentRow(row);
  await appendCoreEvent(client, {
    tenantId: input.tenantId,
    eventType: 'evolution.experiment.created',
    actorPrincipalId: input.actorPrincipalId ?? null,
    configFingerprint: treatmentFingerprint,
    payload: {
      experimentId: mapped.experimentId,
      learningId: mapped.learningId,
      experimentKind: mapped.experimentKind,
      status: mapped.status,
    },
  });

  return mapped;
}

export interface ListExperimentsQueryInput {
  readonly tenantId: string;
  readonly status?: ExperimentStatus;
  readonly experimentKind?: ExperimentKind;
  readonly learningId?: string;
  readonly limit?: number;
}

export async function listExperiments(
  client: SqlClient,
  query: ListExperimentsQueryInput,
): Promise<ExperimentRecordRow[]> {
  const limit = Math.max(1, Math.min(200, query.limit ?? 50));
  const conditions: string[] = ['tenant_id = $1::uuid'];
  const values: unknown[] = [query.tenantId];

  if (query.status) {
    values.push(query.status);
    conditions.push(`status = $${values.length}`);
  }
  if (query.experimentKind) {
    values.push(query.experimentKind);
    conditions.push(`experiment_kind = $${values.length}`);
  }
  if (query.learningId) {
    values.push(query.learningId);
    conditions.push(`learning_id = $${values.length}::uuid`);
  }
  values.push(limit);

  const rows = await queryRows<RawExperimentDbRow>(
    client,
    `SELECT *
       FROM core.experiments
      WHERE ${conditions.join(' AND ')}
      ORDER BY created_at DESC, experiment_id DESC
      LIMIT $${values.length}`,
    values,
  );
  return rows.map(mapExperimentRow);
}

export async function getLearningById(
  client: SqlClient,
  tenantId: string,
  learningId: string,
): Promise<LearningRecordRow | undefined> {
  const row = await queryOne<RawLearningDbRow>(
    client,
    `SELECT *
       FROM core.learnings
      WHERE tenant_id = $1::uuid
        AND learning_id = $2::uuid
      LIMIT 1`,
    [tenantId, learningId],
  );
  return row ? mapLearningRow(row) : undefined;
}
