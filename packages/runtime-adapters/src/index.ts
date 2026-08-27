import type { AgentDbClient } from '@agentdb/sdk';
export interface RuntimeAdapter {
  readonly client: AgentDbClient;
  claim(): Promise<unknown>;
  heartbeat(): Promise<void>;
  settle(): Promise<void>;
}
