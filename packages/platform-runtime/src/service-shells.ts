import { runProcessShell } from './lifecycle.js';
import { createRuntimePools } from './pools.js';
import { createProbeServer, parseProbePort } from './probes.js';

async function bootServiceShell(
  service: 'api' | 'coordinator',
  probeEnvironmentVariable: string,
  options: { hold?: boolean },
): Promise<() => void> {
  const probePort = parseProbePort(process.env[probeEnvironmentVariable], probeEnvironmentVariable);
  const pools = createRuntimePools({
    service,
    onError: () => {
      process.stderr.write(`${service} database connection unavailable\n`);
    },
  });
  const probes = createProbeServer({ service, pools, port: probePort });
  return runProcessShell({
    service,
    hold: options.hold ?? false,
    onStart: async () => {
      await pools.connect();
      await probes.listen();
    },
    onStop: async () => {
      const results = await Promise.allSettled([probes.close(), pools.close()]);
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error(`${service} shutdown failed`);
      }
    },
  });
}

export function bootApiShell(options: { hold?: boolean } = {}): Promise<() => void> {
  return bootServiceShell('api', 'AGENTDB_API_PROBE_PORT', options);
}

export function bootCoordinatorShell(options: { hold?: boolean } = {}): Promise<() => void> {
  return bootServiceShell('coordinator', 'AGENTDB_COORDINATOR_PROBE_PORT', options);
}
