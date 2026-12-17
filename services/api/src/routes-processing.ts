import {
  parseImportProcessingItemRequest,
  parseProcessingBatchRequest,
  parsePrepareInvoiceReviewRequest,
  parseQueryInvoiceReviewsRequest,
  parseLocalInvoiceReviewDecision,
  parseLookupNotificationArtifactRequest,
  parseObserveOperationalAttentionRequest,
  parseQueryOperationalAttentionRequest,
  parseAdmitProcessingIntakeRequest,
  parseSettleProcessingAttemptRequest,
  parseRequeueProcessingItemRequest,
  parseLookupCaseIntakeRequest,
  parseLookupProcessingItemRequest,
  parseLookupDiscoveryCheckpointRequest,
  parsePutDiscoveryCheckpointRequest,
} from '@agentdb/contracts';

type Result = Promise<{ status: number; body: unknown }>;
type Command = (name: string, input: object, status: number) => Result;
type Query = (name: string, input: Record<string, unknown>) => Result;

export function dispatchProcessingHttp(
  method: string,
  path: string,
  body: unknown,
  command: Command,
  query: Query,
): Result | undefined {
  const review =
    /^\/v1\/processing-items\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/invoice-review$/.exec(
      path,
    );
  if (review && method === 'GET')
    return query('invoice.review.local.get', { processingId: review[1]! });
  if (review && method === 'POST')
    return command(
      'invoice.review.local',
      {
        processingId: review[1],
        ...parseLocalInvoiceReviewDecision(body),
      },
      200,
    );
  if (method === 'POST') {
    const batch = /^\/v1\/tenants\/([0-9a-f-]{36})\/processing-items\/queries\/batch$/.exec(path);
    if (batch)
      return query('processing.batch', {
        tenantId: batch[1],
        ...parseProcessingBatchRequest(body),
      });
    if (path === '/v1/invoice-reviews/prepare')
      return command('invoice.review.prepare', parsePrepareInvoiceReviewRequest(body), 200);
    if (path === '/v1/invoice-reviews/query')
      return query('invoice.review.query', parseQueryInvoiceReviewsRequest(body));
    if (path === '/v1/notification-artifacts/lookup')
      return query('notification.artifacts.lookup', parseLookupNotificationArtifactRequest(body));
    if (path === '/v1/operational-attention/observe')
      return command(
        'operational.attention.observe',
        parseObserveOperationalAttentionRequest(body),
        200,
      );
    if (path === '/v1/operational-attention/query')
      return query('operational.attention.query', parseQueryOperationalAttentionRequest(body));
    if (path === '/v1/processing-items/import')
      return command('processing.import', parseImportProcessingItemRequest(body), 201);
    if (path === '/v1/processing-items/admit')
      return command('processing.admit', parseAdmitProcessingIntakeRequest(body), 202);
    if (path === '/v1/case-intakes/lookup')
      return query('processing.receipt', parseLookupCaseIntakeRequest(body));
    if (path === '/v1/processing-items/lookup')
      return query('processing.lookup', parseLookupProcessingItemRequest(body));
    if (path === '/v1/discovery-checkpoints/lookup')
      return query('discovery.get', parseLookupDiscoveryCheckpointRequest(body));
    if (path === '/v1/discovery-checkpoints')
      return command('discovery.put', parsePutDiscoveryCheckpointRequest(body), 200);
    const outcome = /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\/processing-outcome$/.exec(path);
    if (outcome)
      return command(
        'processing.outcome',
        { attemptId: outcome[1], ...parseSettleProcessingAttemptRequest(body) },
        200,
      );
    const requeue = /^\/v1\/processing-items\/([0-9a-f-]{36})\/requeue$/.exec(path);
    if (requeue)
      return command(
        'processing.requeue',
        { processingId: requeue[1], ...parseRequeueProcessingItemRequest(body) },
        202,
      );
  }
  const item = /^\/v1\/processing-items\/([0-9a-f-]{36})$/.exec(path);
  if (method === 'GET' && item) return query('processing.get', { processingId: item[1] });
  return undefined;
}
