import { once } from 'node:events';
import type { AddressInfo, Server } from 'node:net';
import type { Pool } from 'pg';
import type { StructuredLoggingPort } from '@agentdb/application';
import { createPayloadKeyResolver } from '@agentdb/database';
import { createPayloadRelay } from '@agentdb/platform-runtime';

export interface PayloadRelayRuntime {
  address(): AddressInfo;
  close(): Promise<void>;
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
): Promise<PayloadRelayRuntime | undefined> {
  const raw = env['AGENTDB_PAYLOAD_RELAY_PORT'];
  if (raw === undefined || raw === '') return undefined;
  const port = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isInteger(port) || port < 0 || port > 65_535)
    throw new Error('AGENTDB_PAYLOAD_RELAY_PORT must be a TCP port');
  const server: Server = createPayloadRelay({
    env,
    resolveKeys: createPayloadKeyResolver(corePool),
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
  server.listen(port, env['AGENTDB_API_HOST'] || '0.0.0.0');
  await once(server, 'listening');
  return {
    address: () => server.address() as AddressInfo,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
      }),
  };
}
