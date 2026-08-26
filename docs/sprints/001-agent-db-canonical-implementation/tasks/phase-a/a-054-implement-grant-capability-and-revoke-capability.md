---
id: A-054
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
  - A-CMD-013
  - A-CMD-014
unlocks:
  - B-083
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# A-054: Implement grant_capability and revoke_capability

**Phase:** A - Stage 1 identity and structural truth
**Track:** Canonical Stage 1 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md), [`A-CMD-013`](a-cmd-013-implement-database-command-grant-capability.md), [`A-CMD-014`](a-cmd-014-implement-database-command-revoke-capability.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** none
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 21.1-21.3, 22.4, 23.1, and 24.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Description

Implement the canonical parent behavior for granting and revoking capability
authority. A grant targets exactly one principal or agent installation and uses
a canonical tenant, organization, workspace, non-run object, case, or tool
scope.

These commands are the only mutation path for `capability_grants`. They do not
create or mutate a tenant-local agent record, and a run is never an
authorization scope.

## Canonical basis

- Section 7.6: principal-or-installation grants and canonical scope taxonomy.
- Section 22.4: effective least-privilege authority.
- Sections 21.1 through 21.3: command-only writes, idempotency, atomic
  transaction, audit, and outbox behavior.
- FR-005, FR-006, FR-049, FR-050.
- Resolved decisions 12 and 13.

## `grant_capability`

The command accepts:

- actor/effective principal and tenant context;
- idempotency key and expected version where applicable;
- capability ID;
- exactly one of principal ID or agent installation ID;
- one canonical scope;
- optional validity interval and approved policy/provenance references.

The command MUST:

1. authorize the actor before mutation;
2. resolve and same-tenant validate the target and scope;
3. reject run scope and ambiguous/absent grant targets;
4. create one canonical grant or return the prior idempotent result;
5. write audit and outbox records in the same transaction.

## `revoke_capability`

The command accepts the grant ID, revocation reason, actor/effective principal,
tenant context, idempotency key, and expected mutable version.

The command MUST:

1. load and authorize against the current grant;
2. reject cross-tenant or stale-version mutation;
3. record revocation without deleting authority history;
4. return the prior result for an identical idempotent replay;
5. atomically write audit and outbox records.

## Failure semantics

- Missing capability, grant, principal, installation, or scope: `not_found`.
- Cross-tenant operation: `tenant_scope_violation`; unauthorized operation:
  `permission_denied`.
- Invalid target cardinality, run scope, or validity interval:
  `validation_failed`.
- Duplicate active grant or stale version: `version_conflict`; idempotency
  payload mismatch: `idempotency_conflict`.

Every failure rolls back domain, audit, and outbox writes.

## Acceptance criteria

- [ ] Grant and revoke use the standard command envelope and transaction
      wrapper.
- [ ] A grant targets exactly one principal or agent installation.
- [ ] Same-tenant and canonical scope constraints are enforced.
- [ ] Run scope is rejected.
- [ ] Identical retries return the original outcome; mismatched key reuse
      conflicts.
- [ ] Revocation preserves authority history.
- [ ] Domain mutation, audit, and outbox writes commit atomically.
- [ ] No command accepts `agent_id`, invokes `register_agent`, or writes an
      `agents` table.
- [ ] Focused tests cover principal and installation grants, revocation,
      duplicate grants, stale versions, cross-tenant targets, run scope, and
      rollback.

## Negative acceptance

- Resolving an installation compatibility ID into a new agent row MUST be
  impossible.
- Direct SQL writes that bypass these commands MUST fail repository policy
  checks.

## Deliverables

- Parent command contracts and shared validation behavior.
- Focused command tests and fixtures.
- Audit/outbox assertions and generated artifacts required by repository
  conventions.
