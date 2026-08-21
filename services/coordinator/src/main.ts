import {
  COORDINATOR_CORE_ROLE,
  COORDINATOR_QUEUE_ROLE,
  installProcessShutdown,
  type RuntimeServiceKind,
} from '@agentdb/platform-runtime';

export const COORDINATOR_SERVICE_KIND: RuntimeServiceKind = 'coordinator';
export const COORDINATOR_RUNTIME_ROLES = [COORDINATOR_CORE_ROLE, COORDINATOR_QUEUE_ROLE] as const;

export function bootCoordinatorShell(): () => void {
  return installProcessShutdown(() => {
    process.exitCode = 0;
  });
}

const isDirectRun =
  process.argv[1] !== undefined && import.meta.url.endsWith(process.argv[1].replaceAll('\\', '/'));
if (isDirectRun || process.env['AGENTDB_COORDINATOR_ENTRY'] === '1') {
  bootCoordinatorShell();
}
