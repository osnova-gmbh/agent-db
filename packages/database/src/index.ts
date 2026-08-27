import type { ApiRequestUnitOfWorkPort, CoordinatorCommandPort } from '@agentdb/application';
export interface DatabaseAdapterFactories {
  createApiRequestUnitOfWork(): ApiRequestUnitOfWorkPort;
  createCoordinatorCommands(): CoordinatorCommandPort;
}
export function defineDatabaseAdapterFactories(
  factories: DatabaseAdapterFactories,
): DatabaseAdapterFactories {
  return factories;
}
