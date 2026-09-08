import type { AgentDbId, IsoTimestamp } from './ids.js';

export const CASE_TYPE_CONTRACT_VERSION = 'agentdb.case-type.v1' as const;

export const CASE_TYPE_LIMITS = {
  maxStateProperties: 32,
  maxStateDepth: 4,
  maxStateStringLength: 512,
  maxStateArrayItems: 16,
  maxRelationshipConstraints: 64,
  maxAllowedObjectTypeKeys: 32,
  maxPolicyKeyLength: 64,
  maxCaseTypeKeyLength: 64,
  maxGraphMemberships: 256,
} as const;

export type CaseLifecycle = 'open' | 'waiting' | 'completed' | 'cancelled';

export interface CaseLifecyclePolicyRef {
  policyKey: string;
  policyVersion: number;
  allowedLifecycles: readonly CaseLifecycle[];
}

export interface CaseCompletionPolicyRef {
  policyVersion: number;
}

export interface CaseClassificationCommitment {
  classification: 'public' | 'internal' | 'confidential' | 'restricted';
  classificationRegistryVersion: number;
}

export interface CaseRetentionCommitment {
  retentionRegistryVersion: number;
  retentionProfileVersion: number;
}

export interface CaseRelationshipConstraint {
  relationshipTypeKey: string;
  direction: 'case_to_object' | 'object_to_case';
  allowedCounterpartTypeKeys: readonly string[];
  maxLinksPerCase?: number;
  maxCasesPerObject?: number;
}

export interface CaseTypeVersionInput {
  contractVersion: typeof CASE_TYPE_CONTRACT_VERSION;
  caseTypeKey: string;
  typeVersion: number;
  objectTypeKey: string;
  objectTypeVersion: number;
  lifecyclePolicy: CaseLifecyclePolicyRef;
  completionPolicy: CaseCompletionPolicyRef;
  defaultClassification: CaseClassificationCommitment;
  defaultRetention: CaseRetentionCommitment;
  stateSchemaVersion: number;
  relationshipConstraints: readonly CaseRelationshipConstraint[];
}

export interface CaseObjectGraphMembershipInput {
  caseId: AgentDbId;
  objectId: AgentDbId;
  relationshipTypeKey: string;
  relationshipId: AgentDbId;
}

export interface CaseObjectGraphInput {
  memberships: readonly CaseObjectGraphMembershipInput[];
}

export interface ObjectCaseParticipationInput {
  objectId: AgentDbId;
  caseIds: readonly AgentDbId[];
}

export interface CaseLinkedObjectsInput {
  caseId: AgentDbId;
  objectIds: readonly AgentDbId[];
}

export type CaseBoundedStateValue =
  | null
  | boolean
  | number
  | string
  | CaseBoundedStateValue[]
  | { readonly [key: string]: CaseBoundedStateValue };

export interface CaseBoundedStateInput {
  stateVersion: number;
  values: Readonly<Record<string, CaseBoundedStateValue>>;
  updatedAt?: IsoTimestamp;
}
