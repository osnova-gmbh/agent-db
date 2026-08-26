---
id: A-CMD-013
phase: A
stage: 2
executionPhase: A
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-053
unlocks:
  - A-054
  - B-083
parent: A-054
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# A-CMD-013: Implement database command grant_capability

**Phase:** A - Stage 1 identity and structural truth
**Track:** Database command boundary: §23.1
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`A-054`](a-054-implement-grant-capability-and-revoke-capability.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 21.1-21.3, 22.4, 23.1, and 24.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`A-054`](a-054-implement-grant-capability-and-revoke-capability.md)

## Description

Implement the `grant_capability` database command leaf. It grants one
namespaced capability to exactly one principal or agent installation under one
canonical tenant, organization, workspace, non-run object, case, or tool scope.

The command is the sole create path for `capability_grants`. It never grants to
a tenant-local logical agent, accepts `agent_id`, uses a run as scope, or writes
an `agents` table.

## Canonical basis

- Section 7.6: principal-or-installation capability grants and canonical scope
  taxonomy.
- Section 22.4: effective least-privilege authorization.
- Sections 21.1 through 21.3: command-only writes, idempotency, concurrency,
  audit, and outbox behavior.
- FR-005, FR-006, FR-049, FR-050.
- Resolved decisions 12 and 13.

## Command contract

Input:

- tenant ID, actor/effective principal, trace/correlation context;
- idempotency key;
- capability ID;
- exactly one of `principal_id` or `agent_installation_id`;
- canonical scope discriminator/reference;
- optional validity interval and approved policy/provenance references.

Output:

- canonical capability-grant ID and persisted representation;
- mutable version;
- idempotent replay metadata where repository conventions expose it.

## Transaction behavior

The command MUST:

1. validate target cardinality and input shape;
2. load and authorize capability, target, and scope;
3. enforce same-tenant constraints;
4. reject run scope and duplicate equivalent active grants;
5. create one canonical grant;
6. write audit and outbox records in the same transaction;
7. persist the idempotent result only when the transaction commits.

## Failure semantics

- Missing capability, principal, installation, or scope: `not_found`.
- Cross-tenant request: `tenant_scope_violation`; unauthorized request:
  `permission_denied`.
- Ambiguous/absent target, run scope, or invalid validity window:
  `validation_failed`.
- Duplicate active grant: `version_conflict`; mismatched idempotency-key reuse:
  `idempotency_conflict`.

Every failure rolls back grant, audit, outbox, and idempotency state.

## Acceptance criteria

- [ ] The command uses the standard command envelope and typed result/error
      contract.
- [ ] Exactly one principal or installation target is required.
- [ ] Same-tenant and canonical scope constraints are enforced.
- [ ] Run scope is rejected.
- [ ] Identical retries return the original result; payload mismatch conflicts.
- [ ] Grant, audit, outbox, and idempotency state commit atomically.
- [ ] No input/result/schema field introduces `agent_id` or a logical-agent
      identity.
- [ ] Focused tests cover both target forms, duplicates, retries, mismatch,
      cross-tenant targets, run scope, authorization failure, and rollback.

## Negative acceptance

- Resolving a compatibility `/v1/agents` ID MUST produce the same
  `agent_installation_id`; it MUST NOT create or query an `agents` row.
- Direct repository insertion outside this command MUST fail policy checks.

## Deliverables

- Typed command input/result and database implementation.
- Focused command, idempotency, authorization, and rollback tests.
- Audit/outbox assertions and generated artifacts required by repository
  conventions.
