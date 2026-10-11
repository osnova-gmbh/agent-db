import type { CoordinatorActionClaim, CoordinatorActionQueuePort } from '@agentdb/application';

/** Keep the 60-second queue lease live without overlapping renewals or abandoning provider work. */
export async function withActionHeartbeat<T>(
  queue: CoordinatorActionQueuePort,
  claim: CoordinatorActionClaim,
  work: () => Promise<T>,
): Promise<T> {
  let pending: Promise<void> | undefined;
  let failure: { error: unknown } | undefined;
  const timer = setInterval(() => {
    if (pending) return;
    pending = Promise.resolve()
      .then(() => queue.heartbeat(claim))
      .catch((error: unknown) => {
        failure = { error };
        clearInterval(timer);
      })
      .finally(() => {
        pending = undefined;
      });
  }, 20_000);
  timer.unref();
  try {
    return await work();
  } finally {
    clearInterval(timer);
    await pending;
    // A lost lease must not be converted into a provider result or settled.
    if (failure) throw failure.error;
  }
}
