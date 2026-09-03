import { createHash } from 'node:crypto';
import type { AgentDbId, IsoTimestamp } from './ids.js';

export const EVENT_CANONICALIZATION = 'agentdb-event-v1' as const;
export const RECORD_DOMAIN = 'agentdb.event.record.v1';
export const STREAM_DOMAIN = 'agentdb.event.stream.v1';

export interface EventRecord {
  acceptedAt: IsoTimestamp;
  actorPrincipalId: AgentDbId;
  causationId: AgentDbId | null;
  correlationId: AgentDbId;
  effectivePrincipalId: AgentDbId;
  eventId: AgentDbId;
  idempotencyKey: string | null;
  occurredAt: IsoTimestamp;
  payload: Readonly<Record<string, unknown>>;
  sourceIdentity: string | null;
  tenantId: AgentDbId | null;
  typeKey: string;
  typeVersion: number;
}

export function rfc8785(value: unknown): string {
  if (value === null) return 'null';
  if (value === true) return 'true';
  if (value === false) return 'false';
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('validation_failed');
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => rfc8785(item)).join(',')}]`;
  if (typeof value === 'object') {
    const keys = Object.keys(value).sort();
    const body = keys
      .map((key) => `${JSON.stringify(key)}:${rfc8785((value as Record<string, unknown>)[key])}`)
      .join(',');
    return `{${body}}`;
  }
  throw new Error('validation_failed');
}

export function uuidBytes(id: AgentDbId): Buffer {
  const hex = id.replaceAll('-', '');
  if (!/^[0-9a-f]{32}$/i.test(hex)) throw new Error('validation_failed');
  return Buffer.from(hex, 'hex');
}

export function uint64Be(position: bigint): Buffer {
  const buffer = Buffer.alloc(8);
  buffer.writeBigUInt64BE(position);
  return buffer;
}

export function eventRecordHash(record: EventRecord): Buffer {
  const canonical = rfc8785(record);
  return createHash('sha256')
    .update(RECORD_DOMAIN, 'utf8')
    .update(Buffer.from([0]))
    .update(canonical, 'utf8')
    .digest();
}

export function eventStreamHash(input: {
  previousHash: Buffer;
  recordHash: Buffer;
  streamId: AgentDbId;
  position: bigint;
}): Buffer {
  return createHash('sha256')
    .update(STREAM_DOMAIN, 'utf8')
    .update(Buffer.from([0]))
    .update(input.previousHash)
    .update(input.recordHash)
    .update(uuidBytes(input.streamId))
    .update(uint64Be(input.position))
    .digest();
}

export const GENESIS_HASH = Buffer.alloc(32, 0);
