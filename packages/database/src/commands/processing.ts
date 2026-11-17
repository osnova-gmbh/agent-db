import { queryOne, type SqlClient } from '../sql.js';

const COMMANDS: Readonly<Record<string, string>> = {
  'invoice.review.prepare': 'cmd_prepare_invoice_review',
  'invoice.review.decide': 'cmd_decide_invoice_review',
  'invoice.review.local': 'cmd_local_invoice_review',
  'operational.attention.observe': 'cmd_observe_operational_attention',
  'processing.import': 'cmd_import_processing_item',
  'processing.admit': 'cmd_admit_processing_intake',
  'processing.outcome': 'cmd_settle_processing_attempt',
  'processing.requeue': 'cmd_requeue_processing_item',
  'discovery.put': 'cmd_put_discovery_checkpoint',
};
const QUERIES: Readonly<Record<string, string>> = {
  'invoice.review.query': 'query_invoice_reviews',
  'invoice.review.local.get': 'get_local_invoice_review',
  'notification.artifacts.lookup': 'lookup_notification_artifact',
  'operational.attention.query': 'query_operational_attention',
  'processing.get': 'get_processing_item',
  'processing.batch': 'get_processing_batch',
  'processing.lookup': 'lookup_processing_item',
  'processing.receipt': 'lookup_intake_receipt',
  'discovery.get': 'get_discovery_checkpoint',
};

export function dispatchProcessingCommand(
  client: SqlClient,
  name: string,
  input: Record<string, unknown>,
  key: string,
  hash: Buffer,
): Promise<unknown> | undefined {
  const fn = COMMANDS[name];
  if (!fn) return undefined;
  const guarded =
    name === 'processing.admit' && input['governanceSnapshotId'] !== undefined
      ? 'cmd_admit_governed_processing_intake'
      : fn;
  const payload = { ...input };
  if (guarded === 'cmd_admit_governed_processing_intake') delete payload['idempotencyKey'];
  return queryOne<{ result: unknown }>(
    client,
    `SELECT core.${guarded}($1::jsonb, $2, $3) AS result`,
    [JSON.stringify(payload), key, hash],
  ).then((row) => row?.result);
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
  ]).then((row) => row?.result);
}
