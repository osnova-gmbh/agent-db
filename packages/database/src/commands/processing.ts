import { queryOne, type SqlClient } from '../sql.js';
import { withContractWorkItemIds } from './work-item-ids.js';

const COMMANDS: Readonly<Record<string, string>> = {
  'processing.import': 'cmd_import_processing_item',
  'processing.admit': 'cmd_admit_processing_intake',
  'processing.outcome': 'cmd_settle_processing_attempt',
  'processing.requeue': 'cmd_requeue_processing_item',
};
const QUERIES: Readonly<Record<string, string>> = {
  'processing.get': 'get_processing_item',
  'processing.batch': 'get_processing_batch',
  'processing.lookup': 'lookup_processing_item',
  'processing.receipt': 'lookup_intake_receipt',
};

// The queries that answer a ProcessingItemResource; the batch and receipt answers differ.
const ITEM_QUERIES = new Set(['processing.get', 'processing.lookup']);

/**
 * core.processing_item_json answers the item's queue row as `itemId` and its core.queue
 * state (ready, claimed, done, held, parked, dead). ProcessingItemResource names the row
 * `workItemId` and `dispatchId` and states it in the processing vocabulary: a ready row that
 * already ran waits for its retry, and a dead row (attempts exhausted) needs a person, as a
 * held one does.
 */
const PROCESSING_STATES: Readonly<Record<string, string>> = {
  claimed: 'processing',
  done: 'completed',
  held: 'review_required',
  dead: 'review_required',
  parked: 'paused',
};

export function asProcessingItemResource(body: unknown): unknown {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const item = body as Record<string, unknown>;
  const queueState = item['state'];
  if (typeof item['processingId'] !== 'string' || typeof queueState !== 'string') return body;
  const retry = queueState === 'ready' && Number(item['attempts'] ?? 0) > 0;
  const availableAt = item['availableAt'];
  return {
    ...withContractWorkItemIds(item),
    state:
      queueState === 'ready'
        ? retry
          ? 'retry'
          : 'queued'
        : (PROCESSING_STATES[queueState] ?? queueState),
    ...(retry && typeof availableAt === 'string'
      ? { retryAt: new Date(availableAt).toISOString() }
      : {}),
  };
}

export function dispatchProcessingCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  const fn = COMMANDS[name];
  if (!fn) return undefined;
  const payload = { ...input };
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb, $2, $3) AS result`, [
    JSON.stringify(payload),
    key,
    hash,
  ]).then((row) => asProcessingItemResource(row?.result));
}

export function dispatchProcessingQuery(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
): Promise<unknown> | undefined {
  const fn = QUERIES[name];
  if (!fn) return undefined;
  return queryOne<{ result: unknown }>(client, `SELECT core.${fn}($1::jsonb) AS result`, [
    JSON.stringify(input),
  ]).then((row) => (ITEM_QUERIES.has(name) ? asProcessingItemResource(row?.result) : row?.result));
}
