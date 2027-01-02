import { connect } from 'node:net';
import { once } from 'node:events';
import { afterEach, expect, it, vi } from 'vitest';
import { assertValidDeploymentConfig, loadDeploymentConfig } from '@agentdb/deployment';
import { buildApiRuntime } from '../../services/agentdb/src/wiring/api-runtime.ts';
import { parsePayloadRelayPort } from '../../services/agentdb/src/wiring/payload-relay-runtime.ts';

// A bad AGENTDB_PAYLOAD_RELAY_PORT must fail start() before the API, its probes or the
// database pools open anything, not after the API is already serving.
const productPort = 18_180;
const probePort = 18_181;

function env(overrides: Record<string, string>): NodeJS.ProcessEnv {
  return {
    AGENTDB_DEPLOYMENT_MODE: 'test',
    AGENTDB_PG_HOST: '127.0.0.1',
    // Nothing listens here: reaching the pools would fail with another message.
    POSTGRES_HOST_PORT: '9',
    POSTGRES_DB: 'agentdb',
    AGENTDB_API_HOST: '127.0.0.1',
    AGENTDB_API_PRODUCT_PORT: String(productPort),
    AGENTDB_API_PROBE_PORT: String(probePort),
    AGENTDB_COORDINATOR_PRODUCT_PORT: '18182',
    AGENTDB_COORDINATOR_PROBE_PORT: '18183',
    AGENTDB_OIDC_ISSUER: 'agentdb.local',
    AGENTDB_OIDC_AUDIENCE: 'agentdb-api',
    AGENTDB_OIDC_ALGORITHMS: 'ML-DSA-65',
    AGENTDB_OIDC_JWKS_URI: 'https://idp.example/.well-known/jwks.json',
    AGENTDB_WORKER_CREDENTIAL: 'worker-secret',
    AGENTDB_PROVIDER_CALLBACK_SECRET: 'callback-secret',
    AGENTDB_OBJECT_STORE_ENDPOINT: 'http://127.0.0.1:9000',
    AGENTDB_OBJECT_STORE_BUCKET: 'agentdb-artifacts',
    AGENTDB_OBJECT_STORE_ACCESS_KEY: 'access-key',
    AGENTDB_OBJECT_STORE_SECRET_KEY: 'secret-key',
    AGENTDB_PASSWORD_agentdb_api: 'api-core',
    AGENTDB_PASSWORD_agentdb_queue_api: 'api-queue',
    AGENTDB_PASSWORD_agentdb_coordinator: 'coord-core',
    AGENTDB_PASSWORD_agentdb_queue_coordinator: 'coord-queue',
    AGENTDB_PASSWORD_agentdb_migrator: 'migrator',
    AGENTDB_PASSWORD_agentdb_queue_migrator: 'queue-migrator',
    AGENTDB_TELEMETRY_EXPORTER: 'none',
    AGENTDB_RECOVERY_MODE: 'active',
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

async function listening(port: number): Promise<boolean> {
  const socket = connect({ host: '127.0.0.1', port });
  try {
    await once(socket, 'connect');
    return true;
  } catch {
    return false;
  } finally {
    socket.destroy();
  }
}

it('parses the relay port and refuses values that are not TCP ports', () => {
  expect(parsePayloadRelayPort({})).toBeUndefined();
  expect(parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: '' })).toBeUndefined();
  expect(parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: '0' })).toBe(0);
  expect(parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: '8443' })).toBe(8443);
  for (const bad of ['65536', '-1', '1e3', ' 80', '80x', '0x50'])
    expect(() => parsePayloadRelayPort({ AGENTDB_PAYLOAD_RELAY_PORT: bad })).toThrow(
      'AGENTDB_PAYLOAD_RELAY_PORT must be a TCP port',
    );
});

it('fails start on a bad relay port before anything listens', async () => {
  for (const port of [productPort, probePort]) expect(await listening(port)).toBe(false);
  const values = env({ AGENTDB_PAYLOAD_RELAY_PORT: '70000' });
  // The runtime reads its secrets from process.env.
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
  const config = assertValidDeploymentConfig(loadDeploymentConfig({ env: values }));
  const runtime = buildApiRuntime(config);
  try {
    await expect(runtime.start()).rejects.toThrow('AGENTDB_PAYLOAD_RELAY_PORT must be a TCP port');
    for (const port of [productPort, probePort]) expect(await listening(port)).toBe(false);
  } finally {
    await runtime.stop();
  }
});
