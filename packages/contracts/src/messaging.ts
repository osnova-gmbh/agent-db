import { requireSealedInput } from './sealed-message.js';
/** Caller identity is supplied by the authenticated request, never this envelope. */
export interface MessageIntent {
  recipientId: string;
  messageId: string;
  operation: string;
  input: Record<string, unknown>;
  contextId?: string;
  taskId?: string;
  expiresAt: string;
  expectedVersion?: number;
}
export interface MessageTask {
  taskId: string;
  contextId: string;
  state: 'queued' | 'running' | 'waiting' | 'completed' | 'failed' | 'cancelled';
  version: number;
  nativeWorkId?: string;
  result?: unknown;
  reason?: string;
}
export interface MessagePage {
  totalSize: number;
  tasks: MessageTask[];
  nextCursor?: string;
}
const ID = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,255}$/;
export function parseMessageIntent(value: unknown): MessageIntent {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('validation_failed');
  const r = value as Record<string, unknown>;
  const keys = [
    'recipientId',
    'messageId',
    'operation',
    'input',
    'contextId',
    'taskId',
    'expiresAt',
    'expectedVersion',
  ];
  if (Object.keys(r).some((k) => !keys.includes(k))) throw new Error('validation_failed');
  for (const key of ['recipientId', 'messageId', 'operation']) {
    if (typeof r[key] !== 'string' || !ID.test(r[key])) throw new Error('validation_failed');
  }
  for (const key of ['contextId', 'taskId']) {
    if (r[key] !== undefined && (typeof r[key] !== 'string' || !ID.test(r[key])))
      throw new Error('validation_failed');
  }
  if (!r['input'] || typeof r['input'] !== 'object' || Array.isArray(r['input']))
    throw new Error('validation_failed');
  if (
    typeof r['expiresAt'] !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(r['expiresAt']) ||
    !Number.isFinite(Date.parse(r['expiresAt']))
  )
    throw new Error('validation_failed');
  if (
    r['expectedVersion'] !== undefined &&
    (!Number.isSafeInteger(r['expectedVersion']) || (r['expectedVersion'] as number) < 1)
  )
    throw new Error('validation_failed');
  requireSealedInput(r['input'] as Record<string, unknown>);
  return {
    ...r,
    expiresAt: new Date(r['expiresAt'] as string).toISOString(),
  } as unknown as MessageIntent;
}
