import type { AgentDbId, IsoTimestamp } from './ids.js';

export const RELATIONSHIP_TYPE_CONTRACT_VERSION = 'agentdb.relationship-type.v1' as const;

export const RELATIONSHIP_TYPE_LIMITS = {
  maxAllowedTypeKeys: 32,
  maxInverseLabelLength: 64,
  maxRelationshipTypeKeyLength: 64,
  maxGraphLinks: 256,
} as const;

/** Graph reachability never grants authority; only explicit grants and declared type semantics may. */
export const GRAPH_REACHABILITY_GRANTS_AUTHORITY = false as const;

export type RelationshipAuthorityClass = 'structural' | 'observed' | 'inferred' | 'proposed';

export type RelationshipCardinality = 'one_to_one' | 'one_to_many' | 'many_to_one' | 'many_to_many';

export type RelationshipTemporalBehavior = 'append_only' | 'single_active';

export interface ObjectRelationshipTypeVersionInput {
  contractVersion: typeof RELATIONSHIP_TYPE_CONTRACT_VERSION;
  relationshipTypeKey: string;
  typeVersion: number;
  direction: 'directed' | 'bidirectional';
  inverseLabel?: string;
  authorityClass: RelationshipAuthorityClass;
  grantsDerivedAuthority: boolean;
  allowedSourceTypeKeys: readonly string[];
  allowedTargetTypeKeys: readonly string[];
  cardinality: RelationshipCardinality;
  temporalBehavior: RelationshipTemporalBehavior;
}

export interface ObjectRelationshipLinkInput {
  relationshipId: AgentDbId;
  fromObjectId: AgentDbId;
  toObjectId: AgentDbId;
  relationshipTypeKey: string;
  validFrom?: IsoTimestamp;
  validUntil?: IsoTimestamp | null;
}

export interface ObjectRelationshipGraphInput {
  links: readonly ObjectRelationshipLinkInput[];
}

export function authorityFromGraphReachability(): false {
  return GRAPH_REACHABILITY_GRANTS_AUTHORITY;
}

export function validateRelationshipAuthoritySemantics(
  authorityClass: RelationshipAuthorityClass,
  grantsDerivedAuthority: boolean,
): void {
  if ((authorityClass === 'inferred' || authorityClass === 'proposed') && grantsDerivedAuthority) {
    throw new Error('validation_failed');
  }
}
