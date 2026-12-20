export type AgentDbId = string;
export type IsoTimestamp = string;
export type RequestScope = 'platform' | 'tenant' | 'worker';

export interface RequestIdentity {
  scope: RequestScope;
  principalId: AgentDbId;
  requestId: AgentDbId;
  correlationId: AgentDbId;
  tenantId?: AgentDbId;
  workerId?: AgentDbId;
  workerPoolId?: AgentDbId;
  attemptId?: AgentDbId;
  attemptToken?: string;
  providerToken?: string;
}
