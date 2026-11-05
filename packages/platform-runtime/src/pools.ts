import { Pool, type PoolConfig } from 'pg';
import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
  assertNotDeploymentRole,
  type RuntimeServiceKind,
} from './roles.js';

export type RuntimeRole =
  | typeof API_CORE_ROLE
  | typeof API_QUEUE_ROLE
  | typeof COORDINATOR_CORE_ROLE
  | typeof COORDINATOR_QUEUE_ROLE;
export type RuntimeSchema = 'core' | 'pgboss';

export type PoolHandle = Pick<Pool, 'connect' | 'end'> & {
  query(queryText: string): Promise<unknown>;
  on?(event: 'error', listener: (error: Error) => void): unknown;
};
export type PoolConstructor = new (config: PoolConfig) => PoolHandle;

export type DualPoolRoles = {
  core: RuntimeRole;
  queue: RuntimeRole;
};

export type RuntimePools = {
  core: PoolHandle;
  queue: PoolHandle;
  connect(): Promise<void>;
  close(): Promise<void>;
};

export const SERVICE_POOL_ROLES = {
  api: { core: API_CORE_ROLE, queue: API_QUEUE_ROLE },
  coordinator: { core: COORDINATOR_CORE_ROLE, queue: COORDINATOR_QUEUE_ROLE },
} as const satisfies Record<RuntimeServiceKind, DualPoolRoles>;

const runtimeRoles = new Set<string>([
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
]);
function validateRoles(service: RuntimeServiceKind, roles: DualPoolRoles): void {
  for (const role of [roles.core, roles.queue]) {
    assertNotDeploymentRole(role);
    if (!runtimeRoles.has(role)) {
      throw new Error(`runtime process rejected unknown or alias role: ${role}`);
    }
  }
  const expected = SERVICE_POOL_ROLES[service];
  if (roles.core !== expected.core || roles.queue !== expected.queue) {
    throw new Error(`runtime process rejected roles mismatched to service: ${service}`);
  }
}

function parsePort(value: string | undefined): number {
  const raw = value ?? '55432';
  if (!/^\d+$/.test(raw)) {
    throw new Error('POSTGRES_HOST_PORT must be an integer from 1 to 65535');
  }
  const port = Number(raw);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65_535) {
    throw new Error('POSTGRES_HOST_PORT must be an integer from 1 to 65535');
  }
  return port;
}

function passwordFor(env: NodeJS.ProcessEnv, role: RuntimeRole): string {
  const key = `AGENTDB_PASSWORD_${role}`;
  const password = env[key];
  if (!password) {
    throw new Error(`missing required runtime credential: ${key}`);
  }
  return password;
}

function poolConfig(env: NodeJS.ProcessEnv, role: RuntimeRole, schema: RuntimeSchema): PoolConfig {
  return {
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: parsePort(env['POSTGRES_HOST_PORT']),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user: role,
    password: passwordFor(env, role),
    options: `-c search_path=${schema},pg_catalog`,
    connectionTimeoutMillis: 10_000,
    // Let PostgreSQL cancel first and leave time to receive its definitive result.
    // Equal client/server deadlines turn ordinary host latency into unknown outcomes.
    query_timeout: 15_000,
    statement_timeout: 10_000,
  };
}

const transientStartupCodes = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EAI_AGAIN',
  '57P01',
  '57P02',
  '57P03',
  '53300',
  '08001',
  '08006',
]);
function transientStartupFailure(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const code = (error as Error & { code?: unknown }).code;
  if (code !== undefined && (typeof code !== 'string' || !transientStartupCodes.has(code)))
    return false;
  if (error instanceof AggregateError) {
    return error.errors.length > 0 && error.errors.every(transientStartupFailure);
  }
  if (code !== undefined) return true;
  // Exact timeout messages emitted by the pinned pg-pool; never inspect/log arbitrary details.
  return (
    error.message === 'Connection terminated due to connection timeout' ||
    error.message === 'timeout exceeded when trying to connect'
  );
}

function waitForStartupRetry(milliseconds: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new Error('startup wait cancelled'));
      return;
    }
    const cancel = () => {
      clearTimeout(timer);
      reject(new Error('startup wait cancelled'));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, milliseconds);
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export function createRuntimePools(options: {
  service: RuntimeServiceKind;
  env?: NodeJS.ProcessEnv;
  roles?: DualPoolRoles;
  PoolClass?: PoolConstructor;
  onError?: () => void;
  retryInitialConnection?: boolean;
  onInitialConnectionRetry?: () => void;
}): RuntimePools {
  const env = options.env ?? process.env;
  const roles = options.roles ?? SERVICE_POOL_ROLES[options.service];
  validateRoles(options.service, roles);

  // Parse and validate all configuration before allocating either pool.
  const coreConfig = poolConfig(env, roles.core, 'core');
  const queueConfig = poolConfig(env, roles.queue, 'pgboss');
  const PoolClass = options.PoolClass ?? Pool;
  const core = new PoolClass(coreConfig);
  const queue = new PoolClass(queueConfig);
  let closePromise: Promise<void> | undefined;
  let connected = false;
  const startupAbort = new AbortController();

  for (const pool of [core, queue]) {
    pool.on?.('error', () => {
      options.onError?.();
    });
  }

  const close = (): Promise<void> => {
    startupAbort.abort();
    closePromise ??= Promise.allSettled(
      [core, queue].map((pool) => Promise.resolve().then(() => pool.end())),
    ).then((results) => {
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error('runtime pool shutdown failed');
      }
    });
    return closePromise;
  };

  return {
    core,
    queue,
    async connect() {
      if (closePromise) {
        throw new Error('runtime pools are closing');
      }
      let retries = 0;
      for (;;) {
        try {
          if (closePromise || startupAbort.signal.aborted)
            throw new Error('runtime pools are closing');
          const coreClient = await core.connect();
          coreClient.release();
          if (closePromise) throw new Error('runtime pools are closing');
          const queueClient = await queue.connect();
          queueClient.release();
          if (closePromise) throw new Error('runtime pools are closing');
          connected = true;
          return;
        } catch (error) {
          if (
            options.retryInitialConnection &&
            !connected &&
            !closePromise &&
            transientStartupFailure(error)
          ) {
            options.onInitialConnectionRetry?.();
            try {
              await waitForStartupRetry(
                Math.min(1000 * 2 ** Math.min(retries++, 4), 10000),
                startupAbort.signal,
              );
              continue;
            } catch {
              // Shutdown cancels the wait; do not connect or start services afterward.
            }
          }
          await close().catch(() => undefined);
          throw new Error('runtime pool connection failed');
        }
      }
    },
    close,
  };
}
