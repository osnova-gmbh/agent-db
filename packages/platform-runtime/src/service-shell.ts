import { runProcessShell } from './lifecycle.js';
import { createRuntimePools } from './pools.js';
import { createProbeServer, parseProbePort } from './probes.js';
import type { RuntimeServiceKind } from './roles.js';

const PROBE_PORT_VARIABLE = {
  api: 'AGENTDB_API_PROBE_PORT',
  coordinator: 'AGENTDB_COORDINATOR_PROBE_PORT',
} as const satisfies Record<RuntimeServiceKind, string>;

/** Start a service's scoped pools, operational probes, and signal-aware process shell. */
export async function bootServiceShell(
  service: RuntimeServiceKind,
  options: { hold?: boolean } = {},
): Promise<() => void> {
  const probeVariable = PROBE_PORT_VARIABLE[service];
  const probePort = parseProbePort(process.env[probeVariable], probeVariable);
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
