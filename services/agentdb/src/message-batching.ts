import { validBatchedDeliveryLimits, type BatchedDeliveryLimits } from '@agentdb/coordinator';

/** The message host's `batching` block. Omitted, or `enabled: false`, keeps the per-message path. */
export interface BatchingSettings extends BatchedDeliveryLimits {
  enabled: true;
  /** How long a caller's first message waits for others before admission, 0-5 ms. */
  admitWindowMs: number;
  /** Most messages in one admission transaction, 1-256. */
  admitBatch: number;
}

const FIELDS = [
  'enabled',
  'admitWindowMs',
  'admitBatch',
  'claimBatch',
  'inflightPerCaller',
  'inflightTotal',
  'inflightPerRecipient',
] as const;

/**
 * Validate the batching block. Every bound must be given when it is enabled: a missing or
 * out-of-range value refuses to start rather than falling back to a default.
 */
export function parseBatchingSettings(raw: unknown): BatchingSettings | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
    throw new Error('batching must be an object');
  const block = raw as Record<string, unknown>;
  for (const key of Object.keys(block))
    if (!(FIELDS as readonly string[]).includes(key))
      throw new Error(`batching.${key} is not a setting`);
  if (typeof block['enabled'] !== 'boolean') throw new Error('batching.enabled must be a boolean');
  if (!block['enabled']) return undefined;
  const integer = (key: (typeof FIELDS)[number], min: number, max: number): number => {
    const value = block[key];
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
      throw new Error(`batching.${key} must be an integer from ${min} to ${max}`);
    return value;
  };
  const settings: BatchingSettings = {
    enabled: true,
    admitWindowMs: integer('admitWindowMs', 0, 5),
    admitBatch: integer('admitBatch', 1, 256),
    claimBatch: integer('claimBatch', 1, 256),
    inflightPerCaller: integer('inflightPerCaller', 1, 4096),
    inflightTotal: integer('inflightTotal', 1, 16384),
    inflightPerRecipient: integer('inflightPerRecipient', 1, 4096),
  };
  if (settings.inflightPerCaller > settings.inflightTotal)
    throw new Error('batching.inflightPerCaller must not exceed batching.inflightTotal');
  if (!validBatchedDeliveryLimits(settings)) throw new Error('bounded batching required');
  return settings;
}
