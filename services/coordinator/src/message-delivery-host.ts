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

/** A claimed attempt the dispatcher schedules; the backend keeps everything else in it. */
export interface BatchedDeliveryClaim {
  recipientId: string;
}
export interface BatchedDeliveryBackend<C extends BatchedDeliveryClaim, A> {
  reconcile(identity: RequestIdentity): Promise<number>;
  claimBatch(identity: RequestIdentity, limit: number): Promise<C[]>;
  /** One adapter call, bounded by the backend's own timeout; must not throw. */
  attempt(identity: RequestIdentity, claim: C): Promise<A>;
  /** Returns how many settlements were stale. */
  settleBatch(identity: RequestIdentity, attempts: readonly A[]): Promise<number>;
}
export interface BatchedDeliveryRegistration<C extends BatchedDeliveryClaim, A> {
  identity: RequestIdentity;
  backend: BatchedDeliveryBackend<C, A>;
}
export interface BatchedDeliveryLimits {
  /** Most jobs one claim transaction fetches, 1-256. */
  claimBatch: number;
  /** Most attempts of one caller between claim and settlement. */
  inflightPerCaller: number;
  /** Most attempts of all callers between claim and settlement. */
  inflightTotal: number;
  /** Most adapter calls to one recipient at a time. */
  inflightPerRecipient: number;
}
/** At most this many claim transactions of one caller run at once. */
const CLAIMS_PER_CALLER = 2;
/** Most settlements in one settle transaction. */
const SETTLE_BATCH = 256;
const RECOVERY_INTERVAL_MS = 30_000;

export function validBatchedDeliveryLimits(limits: BatchedDeliveryLimits): boolean {
  const bounded = (n: number, max: number) => Number.isSafeInteger(n) && n >= 1 && n <= max;
  return (
    bounded(limits.claimBatch, 256) &&
    bounded(limits.inflightPerCaller, 4096) &&
    bounded(limits.inflightTotal, 16384) &&
    bounded(limits.inflightPerRecipient, 4096)
  );
}

/**
 * Batched delivery (migration 260), beside the per-message pump. Callers are claimed
 * round-robin, up to `claimBatch` jobs per claim transaction and within the per-caller and
 * total in-flight quotas; more than one claim of a caller may run at once. Adapter calls
 * run concurrently, bounded per recipient; their results are settled per caller in one
 * transaction while further attempts continue. A caller whose last claim found nothing is
 * polled again after `pollIntervalMs`, or at once when wake() names it. Recovery runs per
 * caller at start and every 30 s.
 */
export function startBatchedMessageDeliveryHost<C extends BatchedDeliveryClaim, A>(options: {
  registrations: readonly BatchedDeliveryRegistration<C, A>[];
  limits: BatchedDeliveryLimits;
  pollIntervalMs: number;
  recoveryIntervalMs?: number;
  onError(error: unknown): void;
}): { stop(): Promise<void>; wake(identity?: RequestIdentity): void; readonly workers: number } {
  const { limits } = options;
  const recoveryIntervalMs = options.recoveryIntervalMs ?? RECOVERY_INTERVAL_MS;
  if (
    !validBatchedDeliveryLimits(limits) ||
    !Number.isSafeInteger(options.pollIntervalMs) ||
    options.pollIntervalMs < 10 ||
    !Number.isSafeInteger(recoveryIntervalMs) ||
    recoveryIntervalMs < 100 ||
    options.registrations.length === 0 ||
    options.registrations.length > 10000
  )
    throw new Error('bounded message host configuration required');
  type Lane = {
    registration: BatchedDeliveryRegistration<C, A>;
    inflight: number;
    reserved: number;
    claiming: number;
    /** The last claim filled its batch: a second claim may run beside the next one. */
    saturated: boolean;
    idleUntil: number;
    /** wake() calls naming this caller; a claim compares it before and after it runs. */
    wakes: number;
    results: A[];
    settling: boolean;
  };
  const lanes: Lane[] = options.registrations.map((registration) => ({
    registration,
    inflight: 0,
    reserved: 0,
    claiming: 0,
    saturated: false,
    idleUntil: 0,
    wakes: 0,
    results: [],
    settling: false,
  }));
  let total = 0;
  let cursor = 0;
  let stopped = false;
  const tasks = new Set<Promise<unknown>>();
  const track = (task: Promise<unknown>) => {
    tasks.add(task);
    void task.finally(() => tasks.delete(task));
  };
  let notify: (() => void) | undefined;
  const signal = () => {
    const resolve = notify;
    notify = undefined;
    resolve?.();
  };
  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      const timer = setTimeout(done, Math.max(1, ms));
      function done() {
        clearTimeout(timer);
        if (notify === done) notify = undefined;
        resolve();
      }
      notify = done;
    });

  const recipients = new Map<string, { active: number; waiting: (() => void)[] }>();
  async function acquire(recipientId: string): Promise<void> {
    let slot = recipients.get(recipientId);
    if (!slot) {
      slot = { active: 0, waiting: [] };
      recipients.set(recipientId, slot);
    }
    if (slot.active < limits.inflightPerRecipient) {
      slot.active++;
      return;
    }
    await new Promise<void>((resolve) => slot.waiting.push(resolve));
  }
  function release(recipientId: string): void {
    const slot = recipients.get(recipientId)!;
    const next = slot.waiting.shift();
    if (next) next();
    else if (--slot.active === 0) recipients.delete(recipientId);
  }

  async function settle(lane: Lane): Promise<void> {
    if (lane.settling) return;
    lane.settling = true;
    try {
      while (lane.results.length) {
        const batch = lane.results.splice(0, SETTLE_BATCH);
        const { identity, backend } = lane.registration;
        try {
          const stale = await backend.settleBatch(identity, batch);
          if (stale)
            options.onError(Object.assign(new Error('stale_attempt'), { code: 'stale_attempt' }));
        } catch (error) {
          options.onError(error);
          // One settlement must not fail the others: retry each alone. An unsettled
          // attempt stays with pg-boss, which retries it after its job expires.
          if (batch.length > 1)
            for (const item of batch)
              await backend.settleBatch(identity, [item]).catch(options.onError);
        } finally {
          lane.inflight -= batch.length;
          total -= batch.length;
          signal();
        }
      }
    } finally {
      lane.settling = false;
    }
  }

  async function run(lane: Lane, claim: C): Promise<void> {
    await acquire(claim.recipientId);
    let result: A;
    try {
      result = await lane.registration.backend.attempt(lane.registration.identity, claim);
    } catch (error) {
      // The attempt stays claimed with pg-boss, which retries it after its job expires.
      options.onError(error);
      lane.inflight--;
      total--;
      signal();
      return;
    } finally {
      release(claim.recipientId);
    }
    lane.results.push(result);
    track(settle(lane));
  }

  async function claim(lane: Lane, room: number, wakes: number): Promise<void> {
    let claims: C[] = [];
    try {
      claims = await lane.registration.backend.claimBatch(lane.registration.identity, room);
    } catch (error) {
      options.onError(error);
      lane.idleUntil = Date.now() + options.pollIntervalMs;
    } finally {
      lane.claiming--;
      lane.reserved -= room;
    }
    if (claims.length > room) {
      options.onError(new Error('claim exceeded its limit'));
    }
    lane.inflight += claims.length;
    total += claims.length - room;
    lane.saturated = claims.length > 0 && claims.length === room;
    // A claim that found fewer jobs than it had room for emptied the caller's queue: the
    // caller rests until wake() names it or the poll interval passes, instead of a further
    // claim transaction that would find nothing. A wake() during the claim may name a
    // message the claim did not see, so then the caller is claimed again at once.
    if (claims.length < room && lane.wakes === wakes && lane.idleUntil <= Date.now())
      lane.idleUntil = Date.now() + options.pollIntervalMs;
    for (const item of claims) track(run(lane, item));
    signal();
  }

  async function dispatch(): Promise<void> {
    while (!stopped) {
      let started = false;
      let nextIdle = Infinity;
      const now = Date.now();
      for (let i = 0; i < lanes.length && !stopped; i++) {
        const lane = lanes[(cursor + i) % lanes.length]!;
        if (lane.idleUntil > now) {
          nextIdle = Math.min(nextIdle, lane.idleUntil);
          continue;
        }
        if (lane.claiming >= (lane.saturated ? CLAIMS_PER_CALLER : 1)) continue;
        const room = Math.min(
          limits.claimBatch,
          limits.inflightPerCaller - lane.inflight - lane.reserved,
          limits.inflightTotal - total,
        );
        if (room <= 0) continue;
        lane.claiming++;
        lane.reserved += room;
        total += room;
        started = true;
        track(claim(lane, room, lane.wakes));
      }
      cursor = (cursor + 1) % lanes.length;
      if (!started && !stopped)
        await sleep(Number.isFinite(nextIdle) ? nextIdle - Date.now() : options.pollIntervalMs);
    }
  }

  async function recover(): Promise<void> {
    while (!stopped) {
      for (const lane of lanes) {
        if (stopped) return;
        try {
          const { identity, backend } = lane.registration;
          // A full recovery batch may leave more behind: repeat, and wake the caller.
          for (let n = 100; n >= 100 && !stopped; ) {
            n = await backend.reconcile(identity);
            if (n > 0) {
              lane.idleUntil = 0;
              lane.wakes++;
            }
          }
        } catch (error) {
          options.onError(error);
        }
      }
      signal();
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, recoveryIntervalMs);
        stopRecovery = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  }
  let stopRecovery: () => void = () => undefined;

  const dispatcher = dispatch();
  const recovery = recover();
  return {
    workers: limits.inflightTotal,
    wake(identity) {
      for (const lane of lanes)
        if (
          !identity ||
          (lane.registration.identity.tenantId === identity.tenantId &&
            lane.registration.identity.principalId === identity.principalId)
        ) {
          lane.idleUntil = 0;
          lane.wakes++;
        }
      signal();
    },
    async stop() {
      stopped = true;
      signal();
      stopRecovery();
      await dispatcher;
      await recovery;
      // Running claims, adapter calls (each bounded by its timeout) and settlements finish.
      while (tasks.size) await Promise.allSettled([...tasks]);
    },
  };
}
