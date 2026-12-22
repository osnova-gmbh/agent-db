import { HTTP_OPERATIONS, type HttpOperation } from '@agentdb/contracts';

const UUID = '[0-9a-f-]{36}';
const PROVIDER = '[a-z][a-z0-9_-]{0,63}';

function patternFor(path: string): RegExp {
  const escaped = path
    .replace(/\{tenantId\}/g, UUID)
    .replace(/\{definitionId\}/g, UUID)
    .replace(/\{installationId\}/g, UUID)
    .replace(/\{poolId\}/g, UUID)
    .replace(/\{runId\}/g, UUID)
    .replace(/\{callId\}/g, UUID)
    .replace(/\{grantId\}/g, UUID)
    .replace(/\{attemptId\}/g, UUID)
    .replace(/\{requestId\}/g, UUID)
    .replace(/\{executionId\}/g, UUID)
    .replace(/\{caseId\}/g, UUID)
    .replace(/\{intakeId\}/g, UUID)
    .replace(/\{processingId\}/g, UUID)
    .replace(/\{taskId\}/g, UUID)
    .replace(/\{workItemId\}/g, UUID)
    .replace(/\{waitId\}/g, UUID)
    .replace(/\{attentionId\}/g, UUID)
    .replace(/\{uploadId\}/g, UUID)
    .replace(/\{artifactId\}/g, UUID)
    .replace(/\{manifestId\}/g, UUID)
    .replace(/\{actionId\}/g, UUID)
    .replace(/\{sourceId\}/g, UUID)
    .replace(/\{jobId\}/g, UUID)
    .replace(/\{objectId\}/g, UUID)
    .replace(/\{(?:itemId|deliveryId|invoiceId)\}/g, UUID)
    .replace(/\{provider\}/g, PROVIDER);
  const keys = escaped.replace(
    /\{(?:moduleKey|resourceKey|commandKey|queryKey|actionKey)\}/g,
    '[a-z][a-z0-9._-]{1,95}',
  );
  return new RegExp(`^${keys}$`);
}

/**
 * v1 operations the v2 spec removes. The generated catalog still lists them until INT
 * regenerates it; the edge treats them as unknown routes so no deleted handler is reachable.
 */
const REMOVED_V1_PATHS: readonly RegExp[] = [
  /^\/v1\/(?:admin\/)?universal-policy\//,
  /^\/v1\/agent-settings/,
  /^\/v1\/agent-specializations/,
  /^\/v1\/governance\/snapshots/,
  /^\/v1\/policy-(?:versions|bindings)$/,
  /\/governance-snapshot$/,
  /^\/v1\/worker\/executions\/\{executionId\}\/governance\/(?:evaluations|coverage)$/,
  /^\/v1\/modules\/\{moduleKey\}\/settings$/,
  /^\/v1\/worker\/attempts\/\{attemptId\}\/human-decisions$/,
  /^\/v1\/human-decisions\//,
  /^\/v1\/discovery-checkpoints/,
  /^\/v1\/case-intakes\/\{intakeId\}\/(?:triage|resolution-candidates|resolve)$/,
  /^\/v1\/mailbox-sources\//,
  /^\/v1\/action-reviews\//,
  /^\/v1\/admin\/recovery\/unfreeze$/,
  /^\/v1\/admin\/tenants\/\{tenantId\}\/purge$/,
  /^\/v1\/runs\/\{runId\}\/grants/,
  /^\/v1\/cases\/\{caseId\}\/participants$/,
  /^\/v1\/case-start-templates$/,
  /^\/v1\/queue\/(?:items|dead-letter)/,
  /^\/v1\/context-/,
  /^\/v1\/provider-dispatches\//,
  /\/model-spend\/reservations/,
  /^\/v1\/admin\/installations\/\{installationId\}\/(?:retain|retire)$/,
];

/** v2 operations TS1 adds ahead of the catalog regeneration (CONTEXT §3.2, §3.3). */
export const V2_HTTP_OPERATIONS: readonly HttpOperation[] = [
  {
    method: 'GET',
    path: '/v1/governance/coverage',
    operationId: 'getGovernanceCoverage',
    response: 'GovernanceCoverageResource',
    status: 200,
    auth: 'client',
  },
  {
    method: 'GET',
    path: '/v1/queue/dead',
    operationId: 'listDeadQueueItems',
    response: 'DeadQueueItemPage',
    status: 200,
    auth: 'client',
  },
  {
    method: 'POST',
    path: '/v1/queue/dead/{itemId}/redrive',
    operationId: 'redriveDeadQueueItem',
    request: 'QueueCleanupRequest',
    response: 'QueueItemResource',
    status: 200,
    auth: 'client',
  },
  {
    method: 'POST',
    path: '/v1/queue/dead/{itemId}/discard',
    operationId: 'discardDeadQueueItem',
    request: 'QueueCleanupRequest',
    response: 'QueueItemResource',
    status: 200,
    auth: 'client',
  },
  {
    method: 'GET',
    path: '/v1/queue/stats',
    operationId: 'getQueueStats',
    response: 'QueueStatsResource',
    status: 200,
    auth: 'client',
  },
  {
    method: 'GET',
    path: '/v1/outbox/dead',
    operationId: 'listDeadOutboundMessages',
    response: 'DeadOutboundMessagePage',
    status: 200,
    auth: 'client',
  },
  {
    method: 'POST',
    path: '/v1/outbox/dead/{deliveryId}/redrive',
    operationId: 'redriveDeadOutboundDelivery',
    request: 'QueueCleanupRequest',
    response: 'OutboundDeliveryTransition',
    status: 200,
    auth: 'client',
  },
  {
    method: 'POST',
    path: '/v1/outbox/dead/{deliveryId}/discard',
    operationId: 'discardDeadOutboundDelivery',
    request: 'QueueCleanupRequest',
    response: 'OutboundDeliveryTransition',
    status: 200,
    auth: 'client',
  },
];

export function isRemovedV1Operation(operation: Pick<HttpOperation, 'path'>): boolean {
  return REMOVED_V1_PATHS.some((pattern) => pattern.test(operation.path));
}

export const ACTIVE_HTTP_OPERATIONS: readonly HttpOperation[] = [
  ...HTTP_OPERATIONS.filter((operation) => !isRemovedV1Operation(operation)),
  ...V2_HTTP_OPERATIONS.filter(
    (added) => !HTTP_OPERATIONS.some((op) => op.method === added.method && op.path === added.path),
  ),
];

const CATALOG = ACTIVE_HTTP_OPERATIONS.map((operation) => ({
  operation,
  pattern: patternFor(operation.path),
}));

export function resolveHttpAuthClass(
  method: string,
  path: string,
): HttpOperation['auth'] | undefined {
  for (const entry of CATALOG) {
    if (entry.operation.method !== method) continue;
    if (entry.pattern.test(path)) return entry.operation.auth;
  }
  return undefined;
}

export function extractPathIds(path: string): Record<string, string> {
  const ids: Record<string, string> = {};
  const attempt = /^\/v1\/worker\/attempts\/([0-9a-f-]{36})\//.exec(path);
  if (attempt) ids.attemptId = attempt[1] ?? '';
  const execution = /^\/v1\/worker\/executions\/([0-9a-f-]{36})\//.exec(path);
  if (execution) ids.executionId = execution[1] ?? '';
  const upload = /^\/v1\/artifact-uploads\/([0-9a-f-]{36})\//.exec(path);
  if (upload) ids.uploadId = upload[1] ?? '';
  const provider = /^\/v1\/provider-callbacks\/([a-z][a-z0-9_-]{0,63})$/.exec(path);
  if (provider) ids.provider = provider[1] ?? '';
  return ids;
}
