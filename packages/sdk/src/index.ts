import type { RequestIdentity } from '@agentdb/contracts';
export interface AgentDbClient {
  request(identity: RequestIdentity, operation: string, input: unknown): Promise<unknown>;
}
export type { AgentDbError, RequestIdentity } from '@agentdb/contracts';
export { contractJsonSchema } from '@agentdb/contracts';
