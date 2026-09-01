/** Stable AgentDb wire primitives and their executable contract models. */
export {
  CONTRACT_VERSION,
  OPENAPI_VERSION,
  fixtures,
  probeSchemas,
  schemas,
  validate,
} from './models.js';
export type AgentDbId = string;
export type IsoTimestamp = string;
export interface RequestIdentity {
  tenantId: AgentDbId;
  principalId: AgentDbId;
  requestId: AgentDbId;
  correlationId: AgentDbId;
  attemptId?: AgentDbId;
  attemptToken?: string;
}
export interface AgentDbError {
  code: string;
  message: string;
  correlationId: AgentDbId;
}
export interface EventEnvelope<TPayload = unknown> {
  eventId: AgentDbId;
  occurredAt: IsoTimestamp;
  payload: TPayload;
}
export interface ArtifactDescriptor {
  handle: string;
  sha256: string;
  size: number;
  mediaType: string;
  classification: string;
}
