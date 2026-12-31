import type { Notification, Pool } from 'pg';
import {
  AUTH_REVOCATION_CHANNEL,
  disposeListenerClient,
  openDefaultListenerClient,
  type RevocationListenerClient,
} from './principal-directory.js';

interface Worker {
  workerPrincipalId: string;
  tenantId: string;
  workerId: string;
  poolId: string;
}

/** Longest a resolved credential is served without asking PostgreSQL again. */
export const WORKER_RESOLVER_MAX_TTL_MS = 3_000;
const DEFAULT_MAX_ENTRIES = 10_000;

export interface WorkerResolverOptions {
  /**
   * Cache resolved credentials for at most `cacheTtlMs` (capped at 3 s), flushed by every
   * `agentdb_revocation` notification and on listener loss. Off unless a listener is
   * requested: a cache without a live listener would outlive a revocation.
   */
  readonly listenRevocations?: boolean;
  readonly cacheTtlMs?: number;
  readonly maxEntries?: number;
  readonly now?: () => number;
  readonly createListenerClient?: () => Promise<RevocationListenerClient>;
  readonly reconnectBaseDelayMs?: number;
  readonly reconnectMaxDelayMs?: number;
}

export interface WorkerResolver {
  (digest: string): Promise<Worker | null>;
  /** Whether the revocation listener is attached, which is the only time hits are served. */
  isListening(): boolean;
  /** Stops the listener and drops the cache. */
  close(): Promise<void>;
}

/**
 * Resolves a pool-worker credential digest through core.resolve_worker_credential.
 *
 * Without a listener every call asks PostgreSQL, so a committed successor immediately
 * invalidates its predecessor. With one, a positive answer is kept for at most 3 s and
 * dropped by any revocation notification (rotation, principal, membership or grant change)
 * and whenever the LISTEN connection is lost or re-established: the cache fails closed, and
 * while the listener is down every call goes to PostgreSQL. Only found workers are cached,
 * and only when no invalidation happened while the lookup ran.
 */
export function createWorkerResolver(pool: Pool, options: WorkerResolverOptions = {}) {
  const ttlMs = Math.min(
    WORKER_RESOLVER_MAX_TTL_MS,
    Math.max(0, options.cacheTtlMs ?? WORKER_RESOLVER_MAX_TTL_MS),
  );
  const maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
  const now = options.now ?? Date.now;
  const caching = options.listenRevocations === true && ttlMs > 0;
  const entries = new Map<string, { readonly worker: Worker; readonly expiresAt: number }>();
  let epoch = 0;
  let listening = false;
  let closed = false;
  let client: RevocationListenerClient | undefined;
  let starting: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let attempt = 0;
  const baseDelay = Math.max(10, options.reconnectBaseDelayMs ?? 250);
  const maxDelay = Math.max(baseDelay, options.reconnectMaxDelayMs ?? 5_000);

  const flush = (): void => {
    epoch += 1;
    entries.clear();
  };

  const scheduleReconnect = (): void => {
    if (closed || timer) return;
    const delay = Math.min(maxDelay, baseDelay * 2 ** attempt);
    attempt += 1;
    timer = setTimeout(() => {
      timer = undefined;
      void start().catch(() => {
        flush();
        scheduleReconnect();
      });
    }, delay);
    timer.unref?.();
  };

  const attach = async (): Promise<void> => {
    if (closed) return;
    const next = options.createListenerClient
      ? await options.createListenerClient()
      : await openDefaultListenerClient(pool);
    if (closed) {
      await disposeListenerClient(next, false);
      return;
    }
    let dropped = false;
    const drop = (): void => {
      if (dropped) return;
      dropped = true;
      listening = false;
      if (client === next) client = undefined;
      flush();
      void disposeListenerClient(next, false);
      scheduleReconnect();
    };
    next.on('notification', (message: Notification) => {
      if (message.channel === AUTH_REVOCATION_CHANNEL) flush();
    });
    next.on('error', drop);
    next.on('end', drop);
    try {
      await next.query(`LISTEN ${AUTH_REVOCATION_CHANNEL}`);
    } catch (error) {
      dropped = true;
      flush();
      await disposeListenerClient(next, false);
      throw error;
    }
    if (closed) {
      dropped = true;
      await disposeListenerClient(next, true);
      return;
    }
    client = next;
    attempt = 0;
    // Anything revoked while no listener was attached must not survive the reconnect.
    flush();
    listening = true;
  };

  const start = (): Promise<void> => {
    if (closed || listening) return Promise.resolve();
    starting ??= attach().finally(() => {
      starting = undefined;
    });
    return starting;
  };

  // The listener attaches on first use, so a resolver that is never called holds no connection.
  const ensureListener = (): void => {
    if (!caching || closed || listening || starting || timer) return;
    void start().catch(() => {
      flush();
      scheduleReconnect();
    });
  };

  const resolve = async (digest: string): Promise<Worker | null> => {
    ensureListener();
    if (caching && listening) {
      const hit = entries.get(digest);
      if (hit) {
        if (hit.expiresAt > now()) return hit.worker;
        entries.delete(digest);
      }
    }
    const startedAt = epoch;
    const result = await pool.query<{ worker: Worker | null }>(
      'SELECT core.resolve_worker_credential($1::bytea) AS worker',
      [Buffer.from(digest, 'hex')],
    );
    const worker = result.rows[0]?.worker ?? null;
    if (worker && caching && listening && epoch === startedAt) {
      if (entries.size >= maxEntries) {
        const oldest = entries.keys().next().value;
        if (oldest !== undefined) entries.delete(oldest);
      }
      entries.set(digest, { worker, expiresAt: now() + ttlMs });
    }
    return worker;
  };

  return Object.assign(resolve, {
    isListening: () => listening,
    async close() {
      closed = true;
      listening = false;
      if (timer) {
        clearTimeout(timer);
        timer = undefined;
      }
      flush();
      const current = client;
      client = undefined;
      if (current) await disposeListenerClient(current, true);
    },
  }) satisfies WorkerResolver;
}
