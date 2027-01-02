import { once } from 'node:events';
import type { AddressInfo, Server, Socket } from 'node:net';
import type { Pool } from 'pg';
import type { StructuredLoggingPort } from '@agentdb/application';
import { createPayloadKeyResolver } from '@agentdb/database';
import { createPayloadRelay, type PayloadKeyResolver } from '@agentdb/platform-runtime';

/** Longest close() waits for relay connections to end before it destroys them. */
export const PAYLOAD_RELAY_SHUTDOWN_GRACE_MS = 5_000;

export interface PayloadRelayRuntime {
  address(): AddressInfo;
  /** Stops accepting, ends every relay connection and resolves within the grace period. */
  close(): Promise<void>;
}

export interface PayloadRelayRuntimeOptions {
  /** Replaces the core-pool key lookup (tests only). */
  resolveKeys?: PayloadKeyResolver;
  shutdownGraceMs?: number;
}

/**
 * Starts the end-to-end payload relay when AGENTDB_PAYLOAD_RELAY_PORT is set. It serves the
 * API's ML-DSA-65 certificate (AGENTDB_TLS_CERT_FILE and AGENTDB_TLS_KEY_FILE) and resolves
 * each route's registered payload keys through the API core pool, scoped to the route's tenant.
 */
export async function startPayloadRelay(
  env: NodeJS.ProcessEnv,
  corePool: Pool,
  logging?: StructuredLoggingPort,
  options: PayloadRelayRuntimeOptions = {},
): Promise<PayloadRelayRuntime | undefined> {
  const raw = env['AGENTDB_PAYLOAD_RELAY_PORT'];
  if (raw === undefined || raw === '') return undefined;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(port) || port < 0 || port > 65_535)
    throw new Error('AGENTDB_PAYLOAD_RELAY_PORT must be a TCP port');
  const server: Server = createPayloadRelay({
    env,
    resolveKeys: options.resolveKeys ?? createPayloadKeyResolver(corePool),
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
  // server.close() only stops accepting: it waits for every open connection, and a paired
  // client and agent can stay idle indefinitely. Track them so close() can end them.
  const sockets = new Set<Socket>();
  server.on('connection', (socket: Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.listen(port, env['AGENTDB_API_HOST'] || '0.0.0.0');
  await once(server, 'listening');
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
          resolve();
        });
        for (const socket of sockets) socket.end();
      }),
  };
}
