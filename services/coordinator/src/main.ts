import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
  createRuntimePools,
  createProbeServer,
  parseProbePort,
  runProcessShell,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';

export const COORDINATOR_SERVICE_KIND: RuntimeServiceKind = 'coordinator';
export const COORDINATOR_RUNTIME_ROLES = [COORDINATOR_CORE_ROLE, COORDINATOR_QUEUE_ROLE] as const;

function isDirectRun(url: string): boolean {
  if (!process.argv[1]) {
    return false;
  }
  return fileURLToPath(url).toLowerCase() === resolve(process.argv[1]).toLowerCase();
}

export async function bootCoordinatorShell(options: { hold?: boolean } = {}): Promise<() => void> {
  const probePort = parseProbePort(
    process.env['AGENTDB_COORDINATOR_PROBE_PORT'],
    'AGENTDB_COORDINATOR_PROBE_PORT',
  );
  const pools = createRuntimePools({
    service: COORDINATOR_SERVICE_KIND,
    onError: () => {
      process.stderr.write('coordinator database connection lost\n');
      process.exitCode = 1;
      process.emit('SIGTERM');
    },
  });
  const probes = createProbeServer({ service: COORDINATOR_SERVICE_KIND, pools, port: probePort });
  return runProcessShell({
    service: COORDINATOR_SERVICE_KIND,
    hold: options.hold ?? false,
    onStart: async () => {
      await pools.connect();
      await probes.listen();
    },
    onStop: async () => {
      const results = await Promise.allSettled([probes.close(), pools.close()]);
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error('coordinator shutdown failed');
      }
    },
  });
}

if (isDirectRun(import.meta.url) || process.env['AGENTDB_COORDINATOR_ENTRY'] === '1') {
  void bootCoordinatorShell({ hold: true }).catch(() => {
    process.stderr.write('coordinator startup failed\n');
    process.exitCode = 1;
  });
}
