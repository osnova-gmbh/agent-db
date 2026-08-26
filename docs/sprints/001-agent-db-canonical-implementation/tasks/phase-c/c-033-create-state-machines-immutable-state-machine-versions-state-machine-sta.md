---
id: C-033
phase: C
stage: 4
executionPhase: C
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
  - C-029
unlocks:
  - C-034
  - C-042
  - C-045
  - C-048
  - C-QA-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-033: Create `state_machines`, immutable `state_machine_versions`, `state_machine_states`, `state_machine_transitions`, `state_machine_bindings`, and optional `state_machine_instances`

**Phase:** C — Long-running coordination  
**Track:** C.2 Proposals, preferences, policies, and state machines  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-029`](c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-034`](c-034-implement-state-machine-publication-and-deterministic-validation.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-045`](c-045-test-policy-conflict-precedence-and-all-state-machine-transition-require.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)  
**Canonical source:** `§16.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create `state_machines`, immutable `state_machine_versions`, `state_machine_states`, `state_machine_transitions`, `state_machine_bindings`, and optional `state_machine_instances`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1667: ### 16.2 Schema
> L1668:
> L1669: `state_machines` and immutable `state_machine_versions` define:
> L1670:
> L1671: - namespaced identity and version;
> L1672: - subject object types;
> L1673: - initial and terminal states;
> L1674: - state definitions;
> L1675: - allowed transitions;
> L1676: - capability and policy requirements;
> L1677: - deterministic transition guards;
> L1678: - timeout and escalation behavior;
> L1679: - event type emitted for each accepted transition;
> L1680: - checksum, status, and compatibility.
> L1681:
> L1682: `state_machine_bindings` associates a version with a case type, task kind, work
> L1683: kind, action type, schema-change workflow, or tenant-domain object type.
> L1684:
> L1685: Typed rows retain their current state. `state_machine_instances` is used only
> L1686: for module-defined objects that do not already have a dedicated projection
> L1687: table.
> L1688:

## Scope

### In scope

- Coordinate and verify: Create `state_machines`, immutable `state_machine_versions`, `state_machine_states`, `state_machine_transitions`, `state_machine_bindings`, and optional `state_machine_instances`.
- The focused validation needed to prove: Versions capture subject types, terminals, guards, requirements, timeout/escalation, events, and compatibility.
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

1. Read `§16.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Versions capture subject types, terminals, guards, requirements, timeout/escalation, events, and compatibility.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-DB-019`](c-db-019-implement-canonical-schema-object-state-machines-lifecycle-definitions.md)
- [`C-DB-020`](c-db-020-implement-canonical-schema-object-state-machine-versions-lifecycle-defin.md)
- [`C-DB-021`](c-db-021-implement-canonical-schema-object-state-machine-states-states-per-immuta.md)
- [`C-DB-022`](c-db-022-implement-canonical-schema-object-state-machine-transitions-allowed-guar.md)
- [`C-DB-023`](c-db-023-implement-canonical-schema-object-state-machine-bindings-subject-lifecyc.md)

## Optional leaf tickets

These tickets remain part of specification coverage but do not block this ticket unless their capability/profile is selected:

- [`C-DB-024`](c-db-024-implement-canonical-schema-object-state-machine-instances-module-defined.md)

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
