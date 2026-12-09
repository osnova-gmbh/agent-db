/**
 * Delivered messages and their receipts are retained for a configurable number of
 * days (default 90). The purge (core.purge_tenant_message_retention) runs on its own
 * schedule, at most once per DEFAULT_RETENTION_PURGE_INTERVAL_MS per tenant, never on
 * every delivery turn or admission: each call scans the tenant's retained messages.
 * Rows therefore leave within one interval after their retention ends.
 */
export const DEFAULT_MESSAGE_RETENTION_DAYS = 90;
/** Rows one purge call removes; the scheduler repeats calls until a batch comes back empty. */
export const RETENTION_PURGE_BATCH = 100;
export const DEFAULT_RETENTION_PURGE_INTERVAL_MS = 3_600_000;
export const MAX_MESSAGE_RETENTION_DAYS = 3650;
const DAY_SECONDS = 86_400;

export function messageRetentionSeconds(days: number = DEFAULT_MESSAGE_RETENTION_DAYS): number {
  if (!Number.isSafeInteger(days) || days < 1 || days > MAX_MESSAGE_RETENTION_DAYS)
    throw new Error(`message retention must be 1 to ${MAX_MESSAGE_RETENTION_DAYS} days`);
  return days * DAY_SECONDS;
}

/**
 * Apply the retention setting to native and external limits. An explicit
 * retentionSeconds that disagrees with retentionDays is a configuration error,
 * never silently overridden.
 */
export function applyMessageRetention<
  N extends { retentionSeconds?: number },
  E extends { retentionSeconds?: number; maxTtlSeconds: number },
>(
  retentionDays: number | undefined,
  nativeLimits: N,
  externalLimits: E,
): { native: N & { retentionSeconds: number }; external: E & { retentionSeconds: number } } {
  const seconds = messageRetentionSeconds(retentionDays);
  for (const limits of [nativeLimits, externalLimits])
    if (limits.retentionSeconds !== undefined && limits.retentionSeconds !== seconds)
      throw new Error('retentionSeconds conflicts with the configured retentionDays');
  if (seconds < externalLimits.maxTtlSeconds)
    throw new Error('message retention must cover the delivery retry horizon');
  return {
    native: { ...nativeLimits, retentionSeconds: seconds },
    external: { ...externalLimits, retentionSeconds: seconds },
  };
}
