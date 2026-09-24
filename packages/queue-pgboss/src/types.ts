import type {
  ApiTransactionalQueuePort,
  CoordinatorMaintenanceQueuePort,
  CoordinatorQueuePort,
} from '@agentdb/application';

export interface PgBossConnection {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface PgBossAdapterFactories {
  createTransactionalApiQueue(): ApiTransactionalQueuePort;
  createCoordinatorQueue(): CoordinatorQueuePort;
  createCoordinatorMaintenanceQueue(): CoordinatorMaintenanceQueuePort;
  stop(): Promise<void>;
}

export function definePgBossAdapterFactories(
  factories: PgBossAdapterFactories,
): PgBossAdapterFactories {
  return factories;
}
