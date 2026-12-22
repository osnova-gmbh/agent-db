import type { HttpOperation } from './catalog.js';

/**
 * Cleanup of the single `core.queue` (dead letter, redrive, discard, stats), the shared
 * outbox dead letter on `core.message_outbound` (CONTEXT §3.2) and the governance
 * coverage report (§3.3). The API auth catalog appends these to the generated catalog
 * until INT regenerates it.
 */
export const QUEUE_CLEANUP_HTTP_OPERATIONS: readonly HttpOperation[] = [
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
    operationId: 'redriveDeadOutboundMessage',
    request: 'QueueCleanupRequest',
    response: 'OutboundMessageResource',
    status: 200,
    auth: 'client',
  },
  {
    method: 'GET',
    path: '/v1/governance/coverage',
    operationId: 'getGovernanceCoverage',
    response: 'GovernanceCoverageResource',
    status: 200,
    auth: 'client',
  },
];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ENFORCEMENT_POINT = /^[a-z][a-z0-9_.:-]{0,255}$/;
/** Matches `core.lock_dead_queue_item`: a trimmed reason of 1 to 512 characters. */
export const MAX_QUEUE_CLEANUP_REASON = 512;
export const MAX_QUEUE_CLEANUP_PAGE = 500;

type Query = Readonly<Record<string, string>>;

function fail(field: string): never {
  throw new Error(`validation_failed:${field}`);
}

function only(query: Query, allowed: readonly string[]): void {
  for (const key of Object.keys(query)) if (!allowed.includes(key)) fail(key);
}

function page(query: Query, out: Record<string, unknown>): void {
  const limit = query['limit'];
  if (limit !== undefined) {
    if (!/^[1-9][0-9]{0,2}$/.test(limit) || Number(limit) > MAX_QUEUE_CLEANUP_PAGE) fail('limit');
    out['limit'] = Number(limit);
  }
  const after = query['after'];
  if (after !== undefined) {
    if (!UUID.test(after)) fail('after');
    out['after'] = after;
  }
}

function definition(query: Query, out: Record<string, unknown>): void {
  const id = query['definition_id'];
  if (id === undefined) return;
  if (!UUID.test(id)) fail('definition_id');
  out['definitionId'] = id;
}

export interface DeadQueueListRequest {
  definitionId?: string;
  limit?: number;
  after?: string;
}

export function parseDeadQueueListQuery(query: Query): DeadQueueListRequest {
  only(query, ['definition_id', 'limit', 'after']);
  const out: Record<string, unknown> = {};
  definition(query, out);
  page(query, out);
  return out as DeadQueueListRequest;
}

export interface QueueStatsRequest {
  definitionId?: string;
}

export function parseQueueStatsQuery(query: Query): QueueStatsRequest {
  only(query, ['definition_id']);
  const out: Record<string, unknown> = {};
  definition(query, out);
  return out as QueueStatsRequest;
}

export interface DeadOutboundListRequest {
  limit?: number;
}

/** `core.outbox_list_dead` returns the oldest dead deliveries first and has no cursor. */
export function parseDeadOutboundListQuery(query: Query): DeadOutboundListRequest {
  only(query, ['limit']);
  const out: Record<string, unknown> = {};
  page(query, out);
  return out as DeadOutboundListRequest;
}

export interface QueueCleanupRequest {
  reason: string;
}

/** Redrive and discard require an operator reason; SQL records it on the audit event. */
export function parseQueueCleanupRequest(body: unknown): QueueCleanupRequest {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) fail('body');
  const record = body as Record<string, unknown>;
  for (const key of Object.keys(record)) if (key !== 'reason') fail(key);
  const reason = record['reason'];
  if (typeof reason !== 'string') fail('reason');
  const trimmed = reason.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_QUEUE_CLEANUP_REASON) fail('reason');
  return { reason: trimmed };
}

export interface GovernanceCoverageRequest {
  enforcementPoint?: string;
}

export function parseGovernanceCoverageQuery(query: Query): GovernanceCoverageRequest {
  only(query, ['enforcement_point']);
  const point = query['enforcement_point'];
  if (point === undefined) return {};
  if (!ENFORCEMENT_POINT.test(point)) fail('enforcement_point');
  return { enforcementPoint: point };
}
