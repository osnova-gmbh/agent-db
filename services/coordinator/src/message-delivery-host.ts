import type { RequestIdentity } from '@agentdb/application';

export interface MessageDeliveryRegistration {
  identity: RequestIdentity;
  backend: {
    runOne(identity: RequestIdentity): Promise<boolean>;
    reconcile(identity: RequestIdentity): Promise<number>;
    /** One tenant-wide retention batch; returns the rows removed. */
    purgeRetention?(identity: RequestIdentity): Promise<number>;
  };
}

/** Same default as @agentdb/database DEFAULT_RETENTION_PURGE_INTERVAL_MS. */
const DEFAULT_RETENTION_PURGE_INTERVAL_MS = 3_600_000;
/** Bounds one pass: at most this many batches per tenant, then wait for the next pass. */
const MAX_PURGE_BATCHES_PER_PASS = 1000;
/** Recovery repairs rare broker/table drift (a lost job, a passed deadline); not per turn. */
const DEFAULT_RECOVERY_INTERVAL_MS = 30_000;
/** core.lock_message_recovery returns at most this many rows per call. */
const RECOVERY_BATCH = 100;

/** Host cadence only: pg-boss owns jobs, attempts, delays and deadlines. */
export function startMessageDeliveryHost(options: {
  registrations: readonly MessageDeliveryRegistration[];
  concurrency: number;
  pollIntervalMs: number;
  /** Time between retention purge passes (default 1 hour). Never per delivery turn. */
  retentionPurgeIntervalMs?: number;
  /** Time between recovery passes over all principals (default 30 s). Never per delivery turn. */
  recoveryIntervalMs?: number;
  onError(error: unknown): void;
}): { stop(): Promise<void>; wake(): void; readonly workers: number } {
  const purgeIntervalMs = options.retentionPurgeIntervalMs ?? DEFAULT_RETENTION_PURGE_INTERVAL_MS;
  const recoveryIntervalMs = options.recoveryIntervalMs ?? DEFAULT_RECOVERY_INTERVAL_MS;
  if (
    !Number.isSafeInteger(options.concurrency) ||
    options.concurrency < 1 ||
    !Number.isSafeInteger(options.pollIntervalMs) ||
    options.pollIntervalMs < 10 ||
    !Number.isSafeInteger(purgeIntervalMs) ||
    purgeIntervalMs < 10 ||
    !Number.isSafeInteger(recoveryIntervalMs) ||
    recoveryIntervalMs < 10 ||
    options.registrations.length === 0 ||
    options.registrations.length > 10000
  ) {
    throw new Error('bounded message host configuration required');
  }
  const stop = new AbortController();
  let next = 0;
  // wake() ends idle sleeps at once; wakes counts calls so a worker that found nothing
  // just before a message committed does not go to sleep on it.
  let wakes = 0;
  const sleepers = new Set<() => void>();
  function delay(ms = options.pollIntervalMs, wakeable = false): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        sleepers.delete(done);
        stop.signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, ms);
      if (wakeable) sleepers.add(done);
      stop.signal.addEventListener('abort', done, { once: true });
      if (stop.signal.aborted) done();
    });
  }
  // A worker sleeps only after as many consecutive empty principals as there are
  // principals, so idle principals never hold back one that has work waiting.
  async function pump(): Promise<void> {
    let empty = 0;
    let seen = wakes;
    while (!stop.signal.aborted) {
      const registration = options.registrations[next++ % options.registrations.length]!;
      try {
        const found = await registration.backend.runOne(registration.identity);
        empty = found ? 0 : empty + 1;
        if (empty >= options.registrations.length) {
          empty = 0;
          // Sleep only if no message arrived during this round; wake() ends the sleep.
          if (seen === wakes) await delay(options.pollIntervalMs, true);
          seen = wakes;
        }
      } catch (error) {
        empty = 0;
        options.onError(error);
        await delay();
      }
    }
  }
  // Recovery re-binds obligations whose broker job is missing or failed and settles those
  // past their deadline. It runs for every principal once at start, then every
  // recoveryIntervalMs, repeating while a call returns a full batch; re-bound work wakes
  // the workers.
  async function recover(): Promise<void> {
    while (!stop.signal.aborted) {
      for (const registration of options.registrations) {
        for (let batch = 0; batch < MAX_PURGE_BATCHES_PER_PASS && !stop.signal.aborted; batch++) {
          try {
            const recovered = await registration.backend.reconcile(registration.identity);
            if (recovered > 0) wake();
            if (recovered < RECOVERY_BATCH) break;
          } catch (error) {
            options.onError(error);
            break;
          }
        }
      }
      await delay(recoveryIntervalMs);
    }
  }
  function wake(): void {
    wakes++;
    for (const done of [...sleepers]) done();
  }
  // The purge is tenant-wide, so one delivery principal per tenant runs it: once at
  // start, then every purgeIntervalMs, repeating batches until one removes nothing.
  async function purge(): Promise<void> {
    const tenants = new Set<string>();
    const purgers = options.registrations.filter((r) => {
      const tenant = r.identity.tenantId ?? '';
      if (!r.backend.purgeRetention || tenants.has(tenant)) return false;
      tenants.add(tenant);
      return true;
    });
    if (purgers.length === 0) return;
    while (!stop.signal.aborted) {
      for (const registration of purgers) {
        for (let batch = 0; batch < MAX_PURGE_BATCHES_PER_PASS && !stop.signal.aborted; batch++) {
          try {
            if ((await registration.backend.purgeRetention!(registration.identity)) === 0) break;
          } catch (error) {
            options.onError(error);
            break;
          }
        }
      }
      await delay(purgeIntervalMs);
    }
  }
  // Effective parallelism is min(concurrency, delivery principals): one worker per principal at most.
  const count = Math.min(options.concurrency, options.registrations.length);
  const workers = Array.from({ length: count }, pump);
  const purging = purge();
  const recovering = recover();
  return {
    workers: count,
    wake,
    async stop() {
      stop.abort();
      await Promise.all([...workers, purging, recovering]);
    },
  };
}
