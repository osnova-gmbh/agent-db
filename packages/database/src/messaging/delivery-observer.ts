/** One delivery attempt, reported after its settlement transaction. No intent, receipt or credential. */
export interface DeliveryAttempt {
  recipientId: string;
  messageId: string;
  deliveryId: string;
  attempt: number;
  result: 'accepted' | 'pending' | 'rejected' | 'retry' | 'uncertain' | 'expired';
  code?: DeliveryFailureCode;
  durationMs: number;
  traceId?: string;
}
export type DeliveryObserver = (attempt: DeliveryAttempt) => void;

export const DELIVERY_FAILURE_CODES = [
  'permission_denied',
  'validation_failed',
  'overloaded',
  'policy_denied',
  'capability_not_installed',
  'deadline',
  'other',
] as const;
export type DeliveryFailureCode = (typeof DELIVERY_FAILURE_CODES)[number];

/** Maps an adapter error or refusal reason to a bounded code; raw messages are never kept. */
export function deliveryFailureCode(error: unknown): DeliveryFailureCode {
  const record = (typeof error === 'object' && error !== null ? error : {}) as {
    code?: unknown;
    name?: unknown;
    message?: unknown;
  };
  if (
    typeof record.code === 'string' &&
    (DELIVERY_FAILURE_CODES as readonly string[]).includes(record.code)
  )
    return record.code as DeliveryFailureCode;
  if (
    record.name === 'TimeoutError' ||
    record.name === 'AbortError' ||
    record.message === 'delivery deadline'
  )
    return 'deadline';
  return 'other';
}

export function notifyAttempt(observer: DeliveryObserver | undefined, attempt: DeliveryAttempt) {
  if (!observer) return;
  try {
    observer(attempt);
  } catch {
    /* Observability never changes delivery. */
  }
}
