import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  createRuntimePools,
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
  const pools = createRuntimePools({
    service: API_SERVICE_KIND,
    onError: () => {
      process.stderr.write('api database connection lost\n');
      process.exitCode = 1;
      process.emit('SIGTERM');
    },
  });
  return runProcessShell({
    service: API_SERVICE_KIND,
    hold: options.hold ?? false,
    onStart: () => pools.connect(),
    onStop: () => pools.close(),
  });
}

if (isDirectRun(import.meta.url) || process.env['AGENTDB_API_ENTRY'] === '1') {
  void bootApiShell({ hold: true }).catch(() => {
    process.stderr.write('api startup failed\n');
    process.exitCode = 1;
  });
}
