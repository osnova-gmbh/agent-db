import type { CaseObjectGraphMembershipInput } from './case-type-types.js';
import type { ObjectRelationshipLinkInput } from './relationship-types.js';

export function assertDistinctGraphEndpoints(fromObjectId: string, toObjectId: string): void {
  if (fromObjectId === toObjectId) throw new Error('validation_failed');
}

function assertUniqueRelationshipIds(relationshipIds: readonly string[]): void {
  const seen = new Set<string>();
  for (const relationshipId of relationshipIds) {
    if (seen.has(relationshipId)) throw new Error('validation_failed');
    seen.add(relationshipId);
  }
}

export function assertCaseObjectGraphBatchUniqueness(
  memberships: readonly CaseObjectGraphMembershipInput[],
): void {
  for (const membership of memberships) {
    assertDistinctGraphEndpoints(membership.caseId, membership.objectId);
  }
  assertUniqueRelationshipIds(memberships.map((membership) => membership.relationshipId));
}

export function assertObjectRelationshipGraphBatchUniqueness(
  links: readonly ObjectRelationshipLinkInput[],
): void {
  for (const link of links) {
    assertDistinctGraphEndpoints(link.fromObjectId, link.toObjectId);
  }
  assertUniqueRelationshipIds(links.map((link) => link.relationshipId));
}

export function assertRelationshipGraphHasNoSelfLoops(
  links: readonly ObjectRelationshipLinkInput[],
): void {
  for (const link of links) {
    assertDistinctGraphEndpoints(link.fromObjectId, link.toObjectId);
  }
}
