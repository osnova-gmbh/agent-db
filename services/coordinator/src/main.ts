import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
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

export function bootCoordinatorShell(options: { hold?: boolean } = {}): () => void {
  return runProcessShell({
    service: COORDINATOR_SERVICE_KIND,
    hold: options.hold ?? false,
    onStop: () => {
      process.exitCode = 0;
    },
  });
}

if (isDirectRun(import.meta.url) || process.env['AGENTDB_COORDINATOR_ENTRY'] === '1') {
  bootCoordinatorShell({ hold: true });
}
