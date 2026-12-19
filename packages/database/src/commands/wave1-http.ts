import { queryOne, type SqlClient } from '../sql.js';
import {
  createExperiment,
  createLearning,
  listExperiments,
  listLearnings,
  type CreateExperimentCommandInput,
  type CreateLearningCommandInput,
} from './evolution.js';
import {
  ingestSignal,
  listSignalsForRole,
  type IngestSignalCommandInput,
  type ListSignalsCommandInput,
} from './signals.js';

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

export function dispatchWave1Command(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const { idempotencyKey: _ignored, ...payload } = input;
  void _ignored;
  switch (name) {
    case 'signals.ingest':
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
      return listSignalsForRole(client, input as unknown as ListSignalsCommandInput).then(
        (items) => ({ role: input['role'], items }),
      );
    case 'evolution.learnings.list':
      return listLearnings(client, input as never).then((items) => ({ items }));
    case 'evolution.experiments.list':
      return listExperiments(client, input as never).then((items) => ({ items }));
    default:
      return undefined;
  }
}
