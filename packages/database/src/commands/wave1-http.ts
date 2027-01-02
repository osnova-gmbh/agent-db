import { queryOne, type SqlClient } from '../sql.js';
import {
  createExperiment,
  createLearning,
  listExperiments,
  listLearnings,
  type CreateExperimentCommandInput,
  type CreateLearningCommandInput,
  type ExperimentKind,
  type ExperimentStatus,
  type LearningStatus,
  type ListExperimentsQueryInput,
  type ListLearningsQueryInput,
} from './evolution.js';
import {
  ingestSignal,
  listSignalsPageForRole,
  type IngestSignalCommandInput,
  type ListSignalsCommandInput,
} from './signals.js';
import { ingestAttemptSignal } from './signals-attempt.js';

/**
 * Wave 1 HTTP command/query adapters (signals, evolution ledger, per-item hold/release).
 * Tenant and actor come from the authenticated request identity injected by the API route;
 * the unit of work has already pinned the `agentdb.*` transaction GUCs.
 */
function str(input: Record<string, unknown>, key: string): string {
  const value = input[key];
  if (typeof value !== 'string' || value.length === 0) throw new Error('validation_failed');
  return value;
}

function optStr(input: Record<string, unknown>, key: string): string | undefined {
  const value = input[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0) throw new Error('validation_failed');
  return value;
}

function optEnum<T extends string>(
  input: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
): T | undefined {
  const value = optStr(input, key);
  if (value === undefined) return undefined;
  if (!(allowed as readonly string[]).includes(value)) throw new Error('validation_failed');
  return value as T;
}

function optInt(input: Record<string, unknown>, key: string): number | undefined {
  const value = input[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'number' || !Number.isInteger(value)) throw new Error('validation_failed');
  return value;
}

const LEARNING_STATUSES: readonly LearningStatus[] = [
  'proposed',
  'replayed',
  'trial',
  'adopted',
  'rejected',
  'retired',
];
const EXPERIMENT_STATUSES: readonly ExperimentStatus[] = [
  'planned',
  'running',
  'completed',
  'aborted',
];
const EXPERIMENT_KINDS: readonly ExperimentKind[] = [
  'aa',
  'paired_ablation',
  'shadow_trial',
  'budget_pacing',
];

/** Builds a typed learnings list query; optional filters are omitted when absent. */
export function toListLearningsQuery(input: Record<string, unknown>): ListLearningsQueryInput {
  const status = optEnum(input, 'status', LEARNING_STATUSES);
  const targetSurface = optStr(input, 'targetSurface');
  const limit = optInt(input, 'limit');
  return {
    tenantId: str(input, 'tenantId'),
    ...(status !== undefined ? { status } : {}),
    ...(targetSurface !== undefined ? { targetSurface } : {}),
    ...(limit !== undefined ? { limit } : {}),
  };
}

/** Builds a typed experiments list query; optional filters are omitted when absent. */
export function toListExperimentsQuery(input: Record<string, unknown>): ListExperimentsQueryInput {
  const status = optEnum(input, 'status', EXPERIMENT_STATUSES);
  const experimentKind = optEnum(input, 'experimentKind', EXPERIMENT_KINDS);
  const learningId = optStr(input, 'learningId');
  const limit = optInt(input, 'limit');
  return {
    tenantId: str(input, 'tenantId'),
    ...(status !== undefined ? { status } : {}),
    ...(experimentKind !== undefined ? { experimentKind } : {}),
    ...(learningId !== undefined ? { learningId } : {}),
    ...(limit !== undefined ? { limit } : {}),
  };
}

export function dispatchWave1Command(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const { idempotencyKey: _ignored, ...payload } = input;
  void _ignored;
  switch (name) {
    case 'signals.ingest':
      if (payload['attempt'] !== undefined) return ingestAttemptSignal(client, payload);
      return ingestSignal(client, payload as unknown as IngestSignalCommandInput);
    case 'evolution.learnings.create':
      return createLearning(client, payload as unknown as CreateLearningCommandInput);
    case 'evolution.experiments.create':
      return createExperiment(client, payload as unknown as CreateExperimentCommandInput);
    case 'processing.hold':
      return queryOne<{ result: unknown }>(
        client,
        'SELECT core.cmd_hold_processing_item($1::uuid, $2::uuid, $3, $4::uuid) AS result',
        [
          str(input, 'tenantId'),
          str(input, 'processingId'),
          str(input, 'reason'),
          str(input, 'actorPrincipalId'),
        ],
      ).then((row) => row?.result);
    case 'processing.release':
      return queryOne<{ result: unknown }>(
        client,
        'SELECT core.cmd_release_processing_item($1::uuid, $2::uuid, $3::uuid) AS result',
        [str(input, 'tenantId'), str(input, 'processingId'), str(input, 'actorPrincipalId')],
      ).then((row) => row?.result);
    default:
      return undefined;
  }
}

export function dispatchWave1Query(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  switch (name) {
    case 'signals.list':
      return listSignalsPageForRole(client, input as unknown as ListSignalsCommandInput).then(
        (page) => ({ role: input['role'], ...page }),
      );
    case 'evolution.learnings.list':
      return listLearnings(client, toListLearningsQuery(input)).then((items) => ({ items }));
    case 'evolution.experiments.list':
      return listExperiments(client, toListExperimentsQuery(input)).then((items) => ({ items }));
    default:
      return undefined;
  }
}
