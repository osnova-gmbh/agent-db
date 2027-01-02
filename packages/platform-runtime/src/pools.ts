import { pqPostgresTls, withPgTlsSessionReuse, type PgTlsSessionReuse } from './pq-tls.js';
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
  on?(event: 'error' | 'connect', listener: (arg: unknown) => void): unknown;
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
/** The pgboss-schema pool serves readiness probes and messaging reads, not the claim path. */
export const DEFAULT_PG_QUEUE_POOL_MAX = 16;
/** Idle connections are kept at least this long, so a lull does not cost a TLS handshake. */
export const MIN_PG_IDLE_TIMEOUT_MS = 60_000;
export const DEFAULT_PG_IDLE_TIMEOUT_MS = 300_000;
/** Connections the core pool keeps open through idle periods. */
export const DEFAULT_PG_CORE_POOL_MIN = 2;
export const MIN_PG_POOL_MAX = 1;
export const MAX_PG_POOL_MAX = 1024;
/** Connections of the payload relay's own key-lookup pool (AGENTDB_PAYLOAD_RELAY_POOL_MAX). */
export const DEFAULT_PAYLOAD_RELAY_POOL_MAX = 4;

/**
 * Size of the payload relay's key-lookup pool: 0 when AGENTDB_PAYLOAD_RELAY_PORT leaves the
 * relay off, the default when AGENTDB_PAYLOAD_RELAY_POOL_MAX is unset or empty.
 */
export function payloadRelayPoolMax(env: NodeJS.ProcessEnv): number {
  if ((env['AGENTDB_PAYLOAD_RELAY_PORT'] ?? '') === '') return 0;
  const raw = env['AGENTDB_PAYLOAD_RELAY_POOL_MAX'];
  if (raw === undefined || raw === '') return DEFAULT_PAYLOAD_RELAY_POOL_MAX;
  return parsePoolMax(raw, 'AGENTDB_PAYLOAD_RELAY_POOL_MAX');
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

export function parseIdleTimeoutMs(value: string | undefined): number {
  if (value === undefined || value === '') return DEFAULT_PG_IDLE_TIMEOUT_MS;
  const parsed = /^\d+$/.test(value) ? Number(value) : Number.NaN;
  if (!Number.isSafeInteger(parsed) || parsed < MIN_PG_IDLE_TIMEOUT_MS || parsed > 3_600_000) {
    throw new Error(
      `AGENTDB_PG_IDLE_TIMEOUT_MS must be an integer from ${MIN_PG_IDLE_TIMEOUT_MS} to 3600000`,
    );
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
  if (schema === 'pgboss' && (env['AGENTDB_PG_POOL_MAX'] ?? '') === '') {
    return DEFAULT_PG_QUEUE_POOL_MAX;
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
): { readonly config: PoolConfig; readonly tls: PgTlsSessionReuse | undefined } {
  const password = passwordFor(env, role);
  const baseSsl = pqPostgresTls(env);
  const tls =
    baseSsl && env['AGENTDB_PG_TLS_SESSION_REUSE'] !== '0'
      ? withPgTlsSessionReuse(baseSsl)
      : undefined;
  const ssl = tls?.ssl ?? baseSsl;
  const max = resolvePoolMax(env, schema, explicitMax);
  const min = Math.min(
    max,
    schema === 'core' ? parseMin(env['AGENTDB_PG_CORE_POOL_MIN'], DEFAULT_PG_CORE_POOL_MIN) : 0,
  );
  return {
    tls,
    config: {
      ...(ssl ? { ssl } : {}),
      host: env['AGENTDB_PG_HOST'] ?? '127.0.0.1',
      port: parsePort(env['POSTGRES_HOST_PORT']),
      database: env['POSTGRES_DB'] ?? 'agentdb',
      user: role,
      password,
      max,
      min,
      idleTimeoutMillis: parseIdleTimeoutMs(env['AGENTDB_PG_IDLE_TIMEOUT_MS']),
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      options: `-c search_path=${schema},pg_catalog`,
      connectionTimeoutMillis: 5_000,
      query_timeout: 2_000,
      statement_timeout: 2_000,
    },
  };
}

function parseMin(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  if (!/^\d+$/.test(value) || Number(value) > MAX_PG_POOL_MAX) {
    throw new Error(`AGENTDB_PG_CORE_POOL_MIN must be an integer from 0 to ${MAX_PG_POOL_MAX}`);
  }
  return Number(value);
}

/**
 * With AGENTDB_PG_MAX_CONNECTIONS (the server's max_connections share for this service,
 * including the revocation listeners and the small pg-boss pool), refuse pool sizes that
 * cannot fit instead of failing later with "too many clients".
 */
function assertWithinServerConnections(
  env: NodeJS.ProcessEnv,
  core: number,
  queue: number,
  relay = 0,
): void {
  const raw = env['AGENTDB_PG_MAX_CONNECTIONS'];
  if (raw === undefined || raw === '') return;
  if (!/^\d+$/.test(raw) || Number(raw) < 1) {
    throw new Error('AGENTDB_PG_MAX_CONNECTIONS must be a positive integer');
  }
  const reserved = 6;
  if (core + queue + relay + reserved > Number(raw)) {
    const relayPart = relay ? ` + ${relay} payload relay` : '';
    throw new Error(
      `runtime pool sizes (${core} + ${queue}${relayPart} + ${reserved} reserved) exceed AGENTDB_PG_MAX_CONNECTIONS=${raw}`,
    );
  }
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
  const coreSetup = poolConfig(env, roles.core, 'core', options.coreMax ?? options.max);
  const queueSetup = poolConfig(env, roles.queue, 'pgboss', options.queueMax ?? options.max);
  // The API's payload relay opens a pool of its own beside these two; it shares the budget.
  assertWithinServerConnections(
    env,
    coreSetup.config.max ?? 0,
    queueSetup.config.max ?? 0,
    options.service === 'api' ? payloadRelayPoolMax(env) : 0,
  );
  const PoolClass = options.PoolClass ?? Pool;
  const core = new PoolClass(coreSetup.config);
  const queue = new PoolClass(queueSetup.config);
  for (const [pool, setup] of [
    [core, coreSetup],
    [queue, queueSetup],
  ] as const) {
    if (setup.tls) pool.on?.('connect', (client) => setup.tls?.capture(client));
  }
  let closePromise: Promise<void> | undefined;

  for (const pool of [core, queue]) {
    pool.on?.('error', () => {
      options.onError?.();
    });
    // A checked-out client has no pool error listener: a severed connection would emit an
    // unhandled 'error' and crash the process. The failed query still rejects.
    pool.on?.('connect', (client) => {
      (client as { on?(event: 'error', listener: () => void): unknown }).on?.(
        'error',
        () => undefined,
      );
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
