import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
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

export function bootApiShell(options: { hold?: boolean } = {}): () => void {
  return runProcessShell({
    service: API_SERVICE_KIND,
    hold: options.hold ?? false,
    onStop: () => {
      process.exitCode = 0;
    },
  });
}

if (isDirectRun(import.meta.url) || process.env['AGENTDB_API_ENTRY'] === '1') {
  bootApiShell({ hold: true });
}
