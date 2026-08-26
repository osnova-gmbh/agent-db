---
id: A-DB-018
phase: A
stage: 2
executionPhase: A
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-DB-017
  - B-DB-024
unlocks:
  - A-056
  - B-083
parent: A-056
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# A-DB-018: Implement canonical schema object installation_tool_grants

**Phase:** A - Stage 1 identity and structural truth
**Track:** Canonical logical schema: §20.3
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-DB-017`](a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md), [`B-DB-024`](../phase-b/b-db-024-implement-installations-deployments-pools-and-worker-identities.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`A-056`](a-056-create-installation-tool-grants-with-exact-version-scope-validity-quota-policy-and-revocation.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 17.4, 20.3, 21.3, 22.4, and 23
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`A-056`](a-056-create-installation-tool-grants-with-exact-version-scope-validity-quota-policy-and-revocation.md)

## Description

Implement the `installation_tool_grants` schema leaf required by A-056. The
table grants one tenant agent installation authority to invoke permitted
operations on one exact immutable tool version under explicit scope, validity,
quota, policy, provenance, and revocation constraints.

This object replaces the obsolete `agent_tool_grants` concept. It does not
introduce an `agents` table, `agent_id` foreign key, mutable tool target, or
second authorization writer.

## Canonical basis

- Section 22.4: least-privilege capability and exact-tool-grant authorization.
- Section 20.3: `installation_tool_grants` is the canonical platform/identity
  table.
- Section 21.3: mutation only through typed commands with atomic
  audit and outbox behavior.
- Section 23: runtime roles receive no general DML on protected tables.
- FR-007, FR-008, FR-049, FR-050.
- Resolved decisions 5, 12, and 13.

## Required columns and constraints

The migration MUST define, using repository naming/type conventions:

- immutable grant ID and tenant ID;
- non-null `agent_installation_id`;
- non-null exact `tool_version_id`;
- permitted operation set or normalized operation relation;
- canonical scope discriminator/reference;
- validity start/end;
- accepted quota and policy revision references;
- grant provenance and granting principal;
- revocation state, timestamp, reason, and actor;
- mutable version and audit timestamps.

The schema MUST enforce:

1. installation and tenant consistency;
2. exact immutable tool-version targeting;
3. valid canonical scope and validity interval;
4. reproducible quota/policy revision references;
5. uniqueness for equivalent active grants;
6. referentially safe revocation/history retention;
7. indexes for installation authorization lookup, exact tool-version lookup,
   scope evaluation, validity evaluation, and active-grant uniqueness.

## Migration and ORM requirements

- Use the repository migration mechanism and deterministic names.
- Preserve downgrade behavior required by repository policy.
- Register model metadata and generated schema artifacts.
- Provide repository/query helpers without exposing unrestricted direct
  mutation.
- Leave mutation ownership to A-056's single typed command boundary; do not
  overload the capability-grant commands or expose a schema-leaf writer.

## Acceptance criteria

- [ ] Migration up/down and fresh-database tests pass.
- [ ] Model metadata matches migration nullability, keys, constraints, and
      indexes.
- [ ] Installation/tenant and exact-version foreign keys are enforced.
- [ ] Invalid scope, validity, quota/policy, duplicate active grant, and
      cross-tenant references fail.
- [ ] Revoked/expired history remains queryable.
- [ ] Authorization lookup can return the exact grant and tool version.
- [ ] The schema contains no `agent_tool_grants`, `agent_id` target, or writable
      tenant `agents` table.
- [ ] No repository helper provides a second write path around typed commands.

## Negative acceptance

- A migration that creates `agent_tool_grants` or aliases
  `installation_tool_grants` to an agent-owned table MUST fail.
- A foreign key to an unversioned tool or tenant-local logical agent MUST fail.

## Deliverables

- Migration and ORM/model registration for `installation_tool_grants`.
- Deterministic constraints and indexes.
- Focused migration/model/repository tests.
- Generated schema artifacts required by repository conventions.
