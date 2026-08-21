import {
  API_CORE_ROLE,
  API_QUEUE_ROLE,
  installProcessShutdown,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';

export const API_SERVICE_KIND: RuntimeServiceKind = 'api';
export const API_RUNTIME_ROLES = [API_CORE_ROLE, API_QUEUE_ROLE] as const;

export function bootApiShell(): () => void {
  return installProcessShutdown(() => {
    process.exitCode = 0;
  });
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/'));
if (isDirectRun || process.env['AGENTDB_API_ENTRY'] === '1') {
  bootApiShell();
}
