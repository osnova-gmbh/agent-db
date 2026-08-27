import type { ApiQueuePort, CoordinatorQueuePort } from '@agentdb/application';
export interface PgBossAdapterFactories {
  createApiQueue(): ApiQueuePort;
  createCoordinatorQueue(): CoordinatorQueuePort;
}
export function definePgBossAdapterFactories(
  factories: PgBossAdapterFactories,
): PgBossAdapterFactories {
  return factories;
}
