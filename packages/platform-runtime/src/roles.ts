export const API_CORE_ROLE = 'agentdb_api' as const;
export const API_QUEUE_ROLE = 'agentdb_queue_api' as const;
export const COORDINATOR_CORE_ROLE = 'agentdb_coordinator' as const;
export const COORDINATOR_QUEUE_ROLE = 'agentdb_queue_coordinator' as const;

export type RuntimeServiceKind = 'api' | 'coordinator';

export function assertNotDeploymentRole(role: string): void {
  const forbidden = new Set([
    'agentdb_owner',
    'agentdb_migrator',
    'agentdb_extension_owner',
    'agentdb_queue_owner',
    'agentdb_queue_migrator',
    'agentdb_migration_executor',
  ]);
  if (forbidden.has(role)) {
    throw new Error(`runtime process rejected deployment or alias role: ${role}`);
  }
}
