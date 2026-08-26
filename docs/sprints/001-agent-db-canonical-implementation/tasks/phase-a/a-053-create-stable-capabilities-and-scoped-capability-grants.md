---
id: A-053
phase: A
stage: 2
executionPhase: A
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-046
  - A-DB-014
  - A-DB-015
  - B-085
unlocks:
  - A-054
  - A-055
  - A-056
  - A-067
  - A-CMD-013
  - A-CMD-014
  - A-DB-016
  - A-DB-017
  - A-DB-023
  - B-083
  - B-DEC-012
  - B-DEC-013
  - B-DEC-014
  - B-DEC-015
  - B-DEC-016
  - B-DEC-017
  - B-DEC-018
  - B-DEC-019
  - B-FR-016
  - B-FR-017
  - B-FR-018
  - B-FR-020
  - B-FR-021
  - B-FR-049
  - B-FR-050
  - B-FR-051
  - B-FR-052
  - B-FR-053
  - B-FR-054
  - B-FR-055
  - B-FR-056
  - B-FR-057
  - B-FR-058
  - B-FR-059
  - B-FR-060
  - B-NFR-003
  - B-PRO-011
  - B-PRO-012
  - B-PRO-013
  - B-PRO-014
  - B-PRO-015
  - C-029
  - C-DB-015
  - C-DB-016
  - C-DB-017
  - C-DB-018
  - G-041
  - G-DB-001
  - G-DB-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# A-053: Create stable capabilities and principal-or-installation capability grants

**Phase:** A - Stage 1 identity and structural truth
**Track:** Canonical Stage 1 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`A-046`](a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md), [`A-DB-014`](a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md), [`A-DB-015`](a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md), [`B-085`](../phase-b/b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`A-054`](a-054-implement-grant-capability-and-revoke-capability.md), [`A-055`](a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md), [`A-067`](a-067-create-time-bounded-object-access-grants.md), [`A-CMD-013`](a-cmd-013-implement-database-command-grant-capability.md), [`A-CMD-014`](a-cmd-014-implement-database-command-revoke-capability.md), [`A-DB-023`](a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md), [`B-015`](../phase-b/b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md), [`B-020`](../phase-b/b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md), [`B-DB-004`](../phase-b/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md), [`B-DB-005`](../phase-b/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md), [`B-DB-013`](../phase-b/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md), [`C-029`](../phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md), [`C-DB-015`](../phase-c/c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md), [`C-DB-016`](../phase-c/c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md), [`C-DB-017`](../phase-c/c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md), [`C-DB-018`](../phase-c/c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md), [`G-041`](../phase-g/g-041-create-access-requests-and-object-backed-temporary-grants.md), [`G-DB-001`](../phase-g/g-db-001-implement-canonical-schema-object-access-requests-purpose-bound-requests.md), [`G-DB-002`](../phase-g/g-db-002-implement-canonical-schema-object-temporary-grants-approved-expiring-lea.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 20.3, 21.1-21.3, 22.4, 23.1, and 24.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Description

Implement the specification 1.1 capability authority model. `capabilities` holds
stable namespaced operation identities. `capability_grants` gives scoped
authority to a principal or an agent installation; it never targets a
tenant-local logical agent and never uses a run as an authorization scope.

An installation grant supplements, rather than replaces, the installation's
same-tenant principal binding. Neither grant form creates another agent identity
or another write path.

## Canonical basis

- Section 7.6: principals and agent installations can hold scoped capability
  grants; scope is tenant, organization, workspace, non-run object, case, or
  tool.
- Section 7.6: runs are not authorization scopes.
- Section 22.4: capability grants are part of effective least-privilege
  authorization.
- Section 20.3: `capabilities` and `capability_grants` are canonical platform and
  identity tables.
- Section 23.1: capabilities and grants belong to Stage 1.
- FR-005, FR-006, FR-049, FR-050.
- Resolved decisions 12 and 13.

## Required behavior

1. Store each capability under an immutable namespace and operation key with a
   lifecycle state and stable ID.
2. Give every grant exactly one authority target:
   - `principal_id`; or
   - `agent_installation_id`.
3. Reject grants with both targets populated or both targets absent.
4. Constrain installation and principal targets to the grant tenant.
5. Represent scope with the canonical dimensions: tenant, organization,
   workspace, non-run object, case, or tool.
6. Reject `run_id` and any other run-scoped authority encoding.
7. Preserve validity windows, revocation, provenance, and policy references
   needed to reproduce the authorization decision.
8. Enforce uniqueness for equivalent active grants while retaining immutable
   historical/revoked rows as required by the schema contract.
9. Do not create, depend on, or infer identity through an `agents` table,
   `agent_id` grant target, or mutable agent alias.

## Failure semantics

- Unknown capability, target, or scope: `not_found`.
- Cross-tenant target or scope: `tenant_scope_violation`; unauthorized access:
  `permission_denied`.
- Invalid target cardinality, scope shape, or validity window:
  `validation_failed`.
- Equivalent active grant or stale concurrent mutation: `version_conflict`.

No partial grant, outbox, or audit state may remain after failure.

## Acceptance criteria

- [ ] Capability identity is stable and namespaced by operation.
- [ ] Every capability grant targets exactly one principal or agent
      installation.
- [ ] Scope validation accepts only tenant, organization, workspace, non-run
      object, case, or tool scope.
- [ ] Run-scoped capability grants are rejected.
- [ ] Cross-tenant principal, installation, and scope combinations are
      rejected.
- [ ] Validity, revocation, provenance, and policy data are explicit and
      replayable.
- [ ] No schema, fixture, API shape, or command introduces `agents`,
      `capability_grants.agent_id`, or a second agent identity.
- [ ] Focused schema and command tests cover success, target cardinality,
      same-tenant enforcement, invalid scope, revocation, and duplicate active
      grants.

## Negative acceptance

- Creating a grant for a legacy agent ID without resolving it to the
  installation compatibility identity MUST fail.
- Supplying `run_id` as grant scope MUST fail.
- Implementing a writable tenant `agents` table or an agent-targeted grant
  column MUST fail review.

## Deliverables

- Migration and model definitions for `capabilities` and `capability_grants`.
- Constraints and indexes for stable identity, target cardinality, scope,
  validity, and revocation.
- Focused tests and fixtures.
- Generated schema/type artifacts required by repository conventions.
