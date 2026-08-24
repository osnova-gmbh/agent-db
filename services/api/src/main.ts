import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  createRuntimePools,
  createProbeServer,
  parseProbePort,
  runProcessShell,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';

export const API_SERVICE_KIND: RuntimeServiceKind = 'api';
export const API_RUNTIME_ROLES = [API_CORE_ROLE, API_QUEUE_ROLE] as const;

function isDirectRun(url: string): boolean {
  if (!process.argv[1]) {
    return false;
  }
  return fileURLToPath(url).toLowerCase() === resolve(process.argv[1]).toLowerCase();
}

export async function bootApiShell(options: { hold?: boolean } = {}): Promise<() => void> {
  const probePort = parseProbePort(
    process.env['AGENTDB_API_PROBE_PORT'],
    'AGENTDB_API_PROBE_PORT',
  );
  const pools = createRuntimePools({
    service: API_SERVICE_KIND,
    onError: () => {
      process.stderr.write('api database connection lost\n');
      process.exitCode = 1;
      process.emit('SIGTERM');
    },
  });
  const probes = createProbeServer({ service: API_SERVICE_KIND, pools, port: probePort });
  return runProcessShell({
    service: API_SERVICE_KIND,
    hold: options.hold ?? false,
    onStart: async () => {
      await pools.connect();
      await probes.listen();
    },
    onStop: async () => {
      const results = await Promise.allSettled([probes.close(), pools.close()]);
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error('api shutdown failed');
      }
    },
  });
}

if (isDirectRun(import.meta.url) || process.env['AGENTDB_API_ENTRY'] === '1') {
  void bootApiShell({ hold: true }).catch(() => {
    process.stderr.write('api startup failed\n');
    process.exitCode = 1;
  });
}
