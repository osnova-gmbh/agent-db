---
id: A-056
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
  - A-053
  - A-055
  - A-DB-018
  - B-085
unlocks:
  - B-083
  - B-DB-011
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# A-056: Create installation tool grants with exact version, scope, validity, quota, policy, and revocation

**Phase:** A - Stage 1 identity and structural truth
**Track:** Canonical Stage 1 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md), [`A-055`](a-055-create-tools-and-immutable-tool-versions-with-operation-schemas-risk-eff.md), [`A-DB-018`](a-db-018-implement-canonical-schema-object-installation-tool-grants.md), [`B-085`](../phase-b/b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-DB-011`](../phase-b/b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.4-7.6, 17.4, 20.3, 21.3, 22.4, and 23
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Description

Implement `installation_tool_grants`, the canonical bridge from a tenant agent
installation to an exact immutable tool version. Each grant is explicitly
scoped, validity-bounded, quota/policy-pinned, attributable, and revocable.

The grant authorizes one installation, not a tenant-local logical agent and not
an unversioned tool. An installation compatibility ID is the installation ID
itself; it is never resolved through a second agent identity table.

## Canonical basis

- Sections 7.4 through 7.6: definition/version/installation/principal identity
  separation and scoped installation authority.
- Section 17.4: exact immutable tool versions, typed operation manifests, and
  scoped grant validity/quota/revocation.
- Section 22.4: business authorization evaluates the current exact tool grant.
- Section 20.3: `installation_tool_grants` is the canonical platform table.
- Section 23: protected mutation uses one versioned command boundary, not
  general runtime DML.
- FR-007, FR-008, FR-049, FR-050.
- Resolved decisions 5, 12, and 13.

## Required behavior

1. Reference one `agent_installation_id` and one exact `tool_version_id`.
2. Constrain the installation to the grant tenant.
3. Record the permitted operations and explicit canonical scope assigned by the
   schema contract.
4. Pin the accepted quota and policy revisions required to reproduce the
   authorization decision.
5. Record validity start/end, grant provenance, granting principal, revocation
   state/reason, mutable version, and timestamps.
6. Reject invalid windows, unknown operations, incompatible scopes, and
   cross-tenant installation references.
7. Enforce uniqueness for equivalent active grants while retaining historical
   revoked/expired rows.
8. Make exact grant identity available to tool-call and action authorization.
9. Do not create `agent_tool_grants`, use `agent_id`, or grant an unversioned
   tool identity.
10. Mutate grants through one typed command boundary with atomic audit/outbox
    behavior; expose no direct-DML or compatibility writer.

## Failure semantics

- Unknown installation, tool version, operation, scope, quota, or policy:
  `not_found`.
- Cross-tenant grant: `tenant_scope_violation`; unauthorized grant:
  `permission_denied`.
- Invalid target, operation set, scope, or validity window:
  `validation_failed`.
- Equivalent active grant or stale mutation: `version_conflict`.

Every failed write rolls back domain, audit, and outbox state.

## Acceptance criteria

- [ ] Every grant targets one agent installation and one exact immutable tool
      version.
- [ ] Permitted operations and scope are explicit.
- [ ] Validity, quota revision, policy revision, provenance, and revocation are
      reproducible.
- [ ] Installation and grant tenant constraints are enforced.
- [ ] Equivalent active grants conflict; expired/revoked history is preserved.
- [ ] Tool-call authorization can pin the exact grant used.
- [ ] Exactly one typed command path owns grant/revoke mutation.
- [ ] No active ticket/schema contract creates `agent_tool_grants`, accepts
      `agent_id`, or infers authority from an `agents` table.
- [ ] Focused tests cover valid grants, exact-version pinning, cross-tenant
      rejection, invalid scope/window, revocation, duplicates, and rollback.

## Negative acceptance

- A grant to a definition, version, deployment, principal, or legacy logical
  agent in place of an installation MUST fail.
- A grant to a mutable/unversioned tool MUST fail.
- An adapter MUST NOT duplicate the grant in a compatibility table.

## Deliverables

- Integration behavior for `installation_tool_grants`.
- Constraints and indexes for exact version, target, scope, validity,
  quota/policy pinning, and revocation.
- Focused tests and fixtures.
- Generated schema/type artifacts required by repository conventions.
