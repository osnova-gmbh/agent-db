import type { EventRecord } from './events.js';

/** Committed agentdb-event-v1 record used by Node and PostgreSQL golden tests. */
export const GOLDEN_EVENT_RECORD: EventRecord = {
  acceptedAt: '2026-01-02T03:04:05.006Z',
  actorPrincipalId: '11111111-1111-4111-8111-111111111111',
  causationId: null,
  correlationId: '22222222-2222-4222-8222-222222222222',
  effectivePrincipalId: '11111111-1111-4111-8111-111111111111',
  eventId: '33333333-3333-4333-8333-333333333333',
  idempotencyKey: 'idem-1',
  occurredAt: '2026-01-02T03:04:05.006Z',
  payload: { typeKey: 'tenant' },
  sourceIdentity: null,
  tenantId: '44444444-4444-4444-8444-444444444444',
  typeKey: 'object.created',
  typeVersion: 1,
};

export const GOLDEN_STREAM_ID = '55555555-5555-4555-8555-555555555555';
export const GOLDEN_STREAM_POSITION = 1n;
