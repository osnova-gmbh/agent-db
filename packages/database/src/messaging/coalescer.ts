import { CommandError } from '../sql.js';
import type { Settled } from './outbound.js';

export interface CoalescerOptions<E, R> {
  /** How long the first entry of a batch waits for company, 0-5 ms. */
  windowMs: number;
  /** Most entries in one batch, 1-256; a full batch goes at once. */
  maxBatch: number;
  /** Runs one batch for one key; returns one result per entry, in order. */
  run(key: string, entries: readonly E[]): Promise<readonly Settled<R>[]>;
  /** A batch that failed with such an error is retried one entry at a time. */
  retryAlone(error: unknown): boolean;
}

interface Waiter<E, R> {
  entry: E;
  resolve(value: R): void;
  reject(error: unknown): void;
}
interface Lane<E, R> {
  queue: Waiter<E, R>[];
  timer: ReturnType<typeof setTimeout> | undefined;
  running: Promise<void> | undefined;
}

/**
 * Groups concurrent submissions per lane key (shared across callers for the shared outbox,
 * or partitioned by caller when a caller-specific key is passed) into batches: a batch goes
 * when it is full or when its first entry has waited `windowMs`, and at most one batch per
 * key is in flight. Entries that arrive meanwhile form the next batch, which goes as soon as
 * the previous one settles. The caller bounds how many submissions are queued or in flight.
 */
export function createCoalescer<E, R>(options: CoalescerOptions<E, R>) {
  if (
    !Number.isSafeInteger(options.windowMs) ||
    options.windowMs < 0 ||
    options.windowMs > 5 ||
    !Number.isSafeInteger(options.maxBatch) ||
    options.maxBatch < 1 ||
    options.maxBatch > 256
  )
    throw new Error('bounded admission batching required');
  const lanes = new Map<string, Lane<E, R>>();
  let closed = false;

  async function runBatch(key: string, batch: Waiter<E, R>[]): Promise<void> {
    let results: readonly Settled<R>[];
    try {
      results = await options.run(
        key,
        batch.map((w) => w.entry),
      );
      if (results.length !== batch.length) throw new CommandError('internal_error');
    } catch (error) {
      if (batch.length > 1 && options.retryAlone(error)) {
        // One entry must not fail the others: retry each alone, still one at a time.
        for (const waiter of batch) await runBatch(key, [waiter]);
        return;
      }
      for (const waiter of batch) waiter.reject(error);
      return;
    }
    results.forEach((result, i) => {
      if (result.ok) batch[i]!.resolve(result.value);
      else batch[i]!.reject(result.error);
    });
  }

  function flush(key: string): void {
    const lane = lanes.get(key);
    if (!lane || lane.running) return;
    if (lane.timer) {
      clearTimeout(lane.timer);
      lane.timer = undefined;
    }
    const batch = lane.queue.splice(0, options.maxBatch);
    if (!batch.length) {
      lanes.delete(key);
      return;
    }
    lane.running = runBatch(key, batch).finally(() => {
      lane.running = undefined;
      // Entries that queued during the batch have waited long enough: send them now.
      if (lane.queue.length) flush(key);
      else if (!lane.timer) lanes.delete(key);
    });
  }

  return {
    submit(key: string, entry: E): Promise<R> {
      if (closed) return Promise.reject(new CommandError('overloaded', 'admission stopping', true));
      return new Promise<R>((resolve, reject) => {
        let lane = lanes.get(key);
        if (!lane) {
          lane = { queue: [], timer: undefined, running: undefined };
          lanes.set(key, lane);
        }
        lane.queue.push({ entry, resolve, reject });
        if (lane.running) return;
        if (lane.queue.length >= options.maxBatch) flush(key);
        else if (!lane.timer) lane.timer = setTimeout(() => flush(key), options.windowMs);
      });
    },
    /** Refuse new entries, send every queued batch now and wait until all have settled. */
    async drain(): Promise<void> {
      closed = true;
      for (;;) {
        const running: Promise<void>[] = [];
        for (const [key, lane] of lanes) {
          if (!lane.running) flush(key);
          if (lane.running) running.push(lane.running);
        }
        if (!running.length) return;
        await Promise.all(running);
      }
    },
    /** Entries queued or in flight, for tests and metrics. */
    get size(): number {
      let n = 0;
      for (const lane of lanes.values()) n += lane.queue.length;
      return n;
    },
  };
}
