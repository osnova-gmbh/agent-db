import { once } from 'node:events';
import type { AddressInfo, Server, Socket } from 'node:net';
import { Pool, type PoolConfig } from 'pg';
import type { StructuredLoggingPort } from '@agentdb/application';
import { createPayloadKeyResolver } from '@agentdb/database';
import {
  DEFAULT_PAYLOAD_RELAY_POOL_MAX,
  createPayloadRelay,
  payloadRelayPoolMax,
  type PayloadKeyResolver,
} from '@agentdb/platform-runtime';

/** Longest close() waits for relay connections to end before it destroys them. */
export const PAYLOAD_RELAY_SHUTDOWN_GRACE_MS = 5_000;
export { DEFAULT_PAYLOAD_RELAY_POOL_MAX };

/**
 * Reads AGENTDB_PAYLOAD_RELAY_PORT: undefined when the relay is off, otherwise a TCP port.
 * The API runtime calls it before it starts listening, so a bad value leaves nothing bound.
 */
export function parsePayloadRelayPort(env: NodeJS.ProcessEnv): number | undefined {
  const raw = env['AGENTDB_PAYLOAD_RELAY_PORT'];
  if (raw === undefined || raw === '') return undefined;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(port) || port < 0 || port > 65_535)
    throw new Error('AGENTDB_PAYLOAD_RELAY_PORT must be a TCP port');
  return port;
}

/**
 * Settings of the relay's own pool: the core pool's, with `max` connections and no minimum.
 * pg.Pool stores the password as a non-enumerable property, so a spread of its options drops
 * it; copy it explicitly or every key lookup fails authentication.
 */
export function relayPoolConfig(core: PoolConfig, max: number): PoolConfig {
  return { ...core, password: core.password, max, min: 0 };
}

export interface PayloadRelayRuntime {
  address(): AddressInfo;
  /** Stops accepting, ends every relay connection and resolves within the grace period. */
  close(): Promise<void>;
}

export interface PayloadRelayRuntimeOptions {
  /** Replaces the key lookup and its pool (tests only). */
  resolveKeys?: PayloadKeyResolver;
  shutdownGraceMs?: number;
}

/**
 * Starts the end-to-end payload relay when AGENTDB_PAYLOAD_RELAY_PORT is set. It serves the
 * API's ML-DSA-65 certificate (AGENTDB_TLS_CERT_FILE and AGENTDB_TLS_KEY_FILE) and resolves
 * each route's registered payload keys, scoped to the route's tenant, through a small pool of
 * its own (the core pool's settings, AGENTDB_PAYLOAD_RELAY_POOL_MAX connections, default 4).
 * Unauthenticated relay peers can then at most occupy that pool, never the API's core pool.
 */
export async function startPayloadRelay(
  env: NodeJS.ProcessEnv,
  corePool: Pool,
  logging?: StructuredLoggingPort,
  options: PayloadRelayRuntimeOptions = {},
): Promise<PayloadRelayRuntime | undefined> {
  const port = parsePayloadRelayPort(env);
  if (port === undefined) return undefined;
  // An empty AGENTDB_PAYLOAD_RELAY_POOL_MAX means the default, never the core pool's 48.
  const poolMax = payloadRelayPoolMax(env);
  let relayPool: Pool | undefined;
  let resolveKeys = options.resolveKeys;
  if (!resolveKeys) {
    relayPool = new Pool(relayPoolConfig(corePool.options, poolMax));
    // An idle client's connection error must not crash the process; the query still rejects.
    relayPool.on('error', () => undefined);
    relayPool.on('connect', (client) => client.on('error', () => undefined));
    resolveKeys = createPayloadKeyResolver(relayPool);
  }
  const endPool = () => relayPool?.end().catch(() => undefined);
  let server: Server;
  try {
    server = createPayloadRelay({
      env,
      // Never more lookups in flight than the pool has connections: the rest are refused.
      maxConcurrentLookups: poolMax,
      resolveKeys,
      onRefused: (error, role) =>
        logging?.log({
          level: 'warn',
          message: 'payload relay refused a connection',
          service: 'agentdb-api',
          operation: 'payload-relay.refuse',
          outcome: 'failure',
          attributes: { reason: error.message, role: role ?? 'unknown' },
        }),
    });
  } catch (error) {
    await endPool();
    throw error;
  }
  // server.close() only stops accepting: it waits for every open connection, and a paired
  // client and agent can stay idle indefinitely. Track them so close() can end them.
  const sockets = new Set<Socket>();
  server.on('connection', (socket: Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.listen(port, env['AGENTDB_API_HOST'] || '0.0.0.0');
  try {
    await once(server, 'listening');
  } catch (error) {
    await endPool();
    throw error;
  }
  const grace = options.shutdownGraceMs ?? PAYLOAD_RELAY_SHUTDOWN_GRACE_MS;
  return {
    address: () => server.address() as AddressInfo,
    close: () =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          for (const socket of sockets) socket.destroy();
        }, grace);
        server.close(() => {
          clearTimeout(timer);
          void Promise.resolve(endPool()).then(() => resolve());
        });
        for (const socket of sockets) socket.end();
      }),
  };
}
