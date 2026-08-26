---
id: A-067
phase: A
stage: 1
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
  - A-060
unlocks:
  - A-068
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-067: Create time-bounded `object_access_grants`

**Phase:** A — Executable foundation  
**Track:** A.4 Selective object registry and relationships  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-060`](a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-068`](a-068-implement-effective-object-access-queries-without-arbitrary-graph-reacha.md)  
**Canonical source:** `§§8.4, 20.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create time-bounded `object_access_grants`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L600: ### 8.4 Object relationships
> L601:
> L602: `object_relationship_types` defines namespaced, directed semantics, inverse
> L603: labels, allowed source/target types, cardinality, temporal behavior, and whether
> L604: the relation is structural, observed, inferred, or proposed.
> L605:
> L606: `object_relationships` contains:
> L607:
> L608: - `id`, `tenant_id`;
> L609: - `source_object_id`, `relationship_type_id`, `target_object_id`;
> L610: - `role`, confidence, and provenance event;
> L611: - `valid_from`, `valid_to`;
> L612: - creation and supersession metadata.
> L613:
> L614: Relationships never replace important domain foreign keys. If a relationship is
> L615: structurally required for correctness, the typed domain table must also enforce
> L616: it with a foreign key or command invariant.
> L617:
> L618: Relationship commands and protected constraint triggers enforce same-tenant
> L619: endpoints, allowed source/target object types, temporal overlap, direction, and
> L620: declared cardinality. Proposed or inferred relationships are evidence only and
> L621: can never confer authority.
> L622:
> L623: `object_access_grants` adds explicit, time-bounded read or operation permissions
> L624: for non-case objects. Effective object access combines tenant membership,
> L625: organization/workspace role, object-type policy, relationship-derived authority,
> L626: classification, and explicit grants. Relationship-derived authority must be
> L627: declared by the relationship type; arbitrary graph reachability never grants
> L628: access.
> L629:
> L2294: ### 20.4 Object and case tables
> L2295:
> L2296: | Table | Purpose |
> L2297: | --- | --- |
> L2298: | `object_types` | Versioned first-class object semantics |
> L2299: | `objects` | Common identity and governance envelope |
> L2300: | `object_relationship_types` | Allowed relationship semantics |
> L2301: | `object_relationships` | Temporal object graph |
> L2302: | `case_types` | Case state/lifecycle/completion contract |
> L2303: | `cases` | Current case projection and stream pointer |
> L2304: | `case_participants` | Normalized actors and roles |
> L2305: | `case_role_permissions` | Versioned role-operation map |
> L2306: | `case_access_grants` | Bounded case/field/evidence access |
> L2307: | `object_access_grants` | Bounded non-case object access |
> L2308: | `case_state_versions` | Immutable case snapshots |
> L2309:

## Scope

### In scope

- Coordinate and verify: Create time-bounded `object_access_grants`.
- The focused validation needed to prove: Grants carry operation, policy, issuer, validity, and revocation; expiry fails immediately.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§§8.4, 20.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Grants carry operation, policy, issuer, validity, and revocation; expiry fails immediately.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-023`](a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
- Before editing, claim the smallest owning migration/module/route/test files in the coordination system.
- Do not run in parallel with another ticket editing the same migration, generated contract source, state-machine definition, or golden fixture.
- Prefer adding a new focused migration/test file over editing a broad shared file.

## Validation and handoff

The implementing agent must leave:

1. exact files changed;
2. migration or contract identifiers added;
3. focused test commands and results;
4. lint/type-check commands and results;
5. generated-artifact drift result when applicable;
6. security/concurrency/idempotency cases exercised;
7. any remaining risk or explicitly blocked dependent ticket.

A handoff without executable evidence is incomplete.
