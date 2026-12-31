import { pqPostgresTls } from './pq-tls.js';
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
  on?(
    event: 'error' | 'connect',
    listener: (value: Error & { on?(event: 'error', listener: () => void): unknown }) => void,
  ): unknown;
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

export const DEFAULT_PG_POOL_MAX = 48;
export const MIN_PG_POOL_MAX = 1;
export const MAX_PG_POOL_MAX = 1024;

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

export function parsePoolMax(
  value: number | string | undefined,
  label = 'AGENTDB_PG_POOL_MAX',
): number {
  if (value === undefined || value === '') {
    return DEFAULT_PG_POOL_MAX;
  }
  if (typeof value === 'string' && !/^\d+$/.test(value)) {
    throw new Error(`${label} must be an integer from ${MIN_PG_POOL_MAX} to ${MAX_PG_POOL_MAX}`);
  }
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < MIN_PG_POOL_MAX || parsed > MAX_PG_POOL_MAX) {
    throw new Error(`${label} must be an integer from ${MIN_PG_POOL_MAX} to ${MAX_PG_POOL_MAX}`);
  }
  return parsed;
}

function resolvePoolMax(
  env: NodeJS.ProcessEnv,
  schema: RuntimeSchema,
  explicitMax?: number,
): number {
  if (explicitMax !== undefined) {
    return parsePoolMax(explicitMax, schema === 'core' ? 'coreMax' : 'queueMax');
  }
  const schemaEnvKey = schema === 'core' ? 'AGENTDB_PG_CORE_POOL_MAX' : 'AGENTDB_PG_QUEUE_POOL_MAX';
  const schemaValue = env[schemaEnvKey];
  if (schemaValue !== undefined && schemaValue !== '') {
    return parsePoolMax(schemaValue, schemaEnvKey);
  }
  return parsePoolMax(env['AGENTDB_PG_POOL_MAX'], 'AGENTDB_PG_POOL_MAX');
}

function passwordFor(env: NodeJS.ProcessEnv, role: RuntimeRole): string {
  const key = `AGENTDB_PASSWORD_${role}`;
  const password = env[key];
  if (!password) {
    throw new Error(`missing required runtime credential: ${key}`);
  }
  return password;
}

function poolConfig(
  env: NodeJS.ProcessEnv,
  role: RuntimeRole,
  schema: RuntimeSchema,
  explicitMax?: number,
): PoolConfig {
  const password = passwordFor(env, role);
  const ssl = pqPostgresTls(env);
  const max = resolvePoolMax(env, schema, explicitMax);
  return {
    ...(ssl ? { ssl } : {}),
    host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
    port: parsePort(env['POSTGRES_HOST_PORT']),
    database: env['POSTGRES_DB'] ?? 'agentdb',
    user: role,
    password,
    max,
    options: `-c search_path=${schema},pg_catalog`,
    connectionTimeoutMillis: 5_000,
    query_timeout: 2_000,
    statement_timeout: 2_000,
  };
}

export function createRuntimePools(options: {
  service: RuntimeServiceKind;
  env?: NodeJS.ProcessEnv;
  roles?: DualPoolRoles;
  max?: number;
  coreMax?: number;
  queueMax?: number;
  PoolClass?: PoolConstructor;
  onError?: () => void;
}): RuntimePools {
  const env = options.env ?? process.env;
  const roles = options.roles ?? SERVICE_POOL_ROLES[options.service];
  validateRoles(options.service, roles);

  // Parse and validate all configuration before allocating either pool.
  const coreConfig = poolConfig(env, roles.core, 'core', options.coreMax ?? options.max);
  const queueConfig = poolConfig(env, roles.queue, 'pgboss', options.queueMax ?? options.max);
  const PoolClass = options.PoolClass ?? Pool;
  const core = new PoolClass(coreConfig);
  const queue = new PoolClass(queueConfig);
  let closePromise: Promise<void> | undefined;

  for (const pool of [core, queue]) {
    pool.on?.('error', () => {
      options.onError?.();
    });
    // A checked-out client has no pool error listener: a severed connection would emit an
    // unhandled 'error' and crash the process. The failed query still rejects.
    pool.on?.('connect', (client) => {
      client.on?.('error', () => undefined);
    });
  }

  const close = (): Promise<void> => {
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
      try {
        const coreClient = await core.connect();
        coreClient.release();
        if (closePromise) {
          await closePromise;
          return;
        }
        const queueClient = await queue.connect();
        queueClient.release();
        if (closePromise) {
          await closePromise;
        }
      } catch {
        await close().catch(() => undefined);
        throw new Error('runtime pool connection failed');
      }
    },
    close,
  };
}
