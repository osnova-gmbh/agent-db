import type { ConnectionOptions } from 'node:tls';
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
  ssl?: ConnectionOptions;
  /** Upper bound of each pg-boss instance's connection pool (pg-boss defaults to 10). */
  max?: number;
}

export interface PgBossAdapterFactories {
  createTransactionalApiQueue(): ApiTransactionalQueuePort;
  createCoordinatorQueue(): CoordinatorQueuePort;
  /** The pg-boss maintenance port always provides the tenant purge tick and job deletion. */
  createCoordinatorMaintenanceQueue(): CoordinatorMaintenanceQueuePort &
    Required<Pick<CoordinatorMaintenanceQueuePort, 'startTenantPurge' | 'deleteJobs'>>;
  stop(): Promise<void>;
}

export function definePgBossAdapterFactories(
  factories: PgBossAdapterFactories,
): PgBossAdapterFactories {
  return factories;
}
