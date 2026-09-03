import type { ApiQueuePort, CoordinatorQueuePort } from '@agentdb/application';

export interface PgBossConnection {
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
}

export interface PgBossAdapterFactories {
  createApiQueue(): ApiQueuePort;
  createCoordinatorQueue(): CoordinatorQueuePort;
  stop(): Promise<void>;
}

export function definePgBossAdapterFactories(
  factories: PgBossAdapterFactories,
): PgBossAdapterFactories {
  return factories;
}
