import type { RequestIdentity } from '@agentdb/application';

export interface MessageDeliveryRegistration {
  identity: RequestIdentity;
  backend: {
    runOne(identity: RequestIdentity): Promise<boolean>;
    reconcile(identity: RequestIdentity): Promise<number>;
  };
}

/** Host cadence only: pg-boss owns jobs, attempts, delays and deadlines. */
export function startMessageDeliveryHost(options: {
  registrations: readonly MessageDeliveryRegistration[];
  concurrency: number;
  pollIntervalMs: number;
  onError(error: unknown): void;
}): { stop(): Promise<void>; readonly workers: number } {
  if (
    !Number.isSafeInteger(options.concurrency) ||
    options.concurrency < 1 ||
    !Number.isSafeInteger(options.pollIntervalMs) ||
    options.pollIntervalMs < 10 ||
    options.registrations.length === 0 ||
    options.registrations.length > 10000
  ) {
    throw new Error('bounded message host configuration required');
  }
  const stop = new AbortController();
  let next = 0;
  function delay(): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        stop.signal.removeEventListener('abort', done);
        resolve();
      };
      const timer = setTimeout(done, options.pollIntervalMs);
      stop.signal.addEventListener('abort', done, { once: true });
      if (stop.signal.aborted) done();
    });
  }
  async function pump(): Promise<void> {
    while (!stop.signal.aborted) {
      const registration = options.registrations[next++ % options.registrations.length]!;
      try {
        await registration.backend.reconcile(registration.identity);
        const found = await registration.backend.runOne(registration.identity);
        if (!found) await delay();
      } catch (error) {
        options.onError(error);
        await delay();
      }
    }
  }
  // Effective parallelism is min(concurrency, delivery principals): one worker per principal at most.
  const count = Math.min(options.concurrency, options.registrations.length);
  const workers = Array.from({ length: count }, pump);
  return {
    workers: count,
    async stop() {
      stop.abort();
      await Promise.all(workers);
    },
  };
}
