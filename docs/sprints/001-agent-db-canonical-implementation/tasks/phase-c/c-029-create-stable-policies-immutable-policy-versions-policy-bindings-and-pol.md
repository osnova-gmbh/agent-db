---
id: C-029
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
  - A-027
  - A-053
unlocks:
  - C-030
  - C-032
  - C-033
  - C-042
  - C-048
  - C-DB-019
  - C-DB-020
  - C-DB-021
  - C-DB-022
  - C-DB-023
  - C-DB-024
  - C-QA-001
  - D-010
  - D-DB-004
  - D-DB-005
  - E-003
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-029: Create stable `policies`, immutable `policy_versions`, `policy_bindings`, and `policy_evaluations`

**Phase:** C — Long-running coordination  
**Track:** C.2 Proposals, preferences, policies, and state machines  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-053`](../phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md), [`A-027`](../phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-030`](c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md), [`C-032`](c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md), [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-DB-019`](c-db-019-implement-canonical-schema-object-state-machines-lifecycle-definitions.md), [`C-DB-020`](c-db-020-implement-canonical-schema-object-state-machine-versions-lifecycle-defin.md), [`C-DB-021`](c-db-021-implement-canonical-schema-object-state-machine-states-states-per-immuta.md), [`C-DB-022`](c-db-022-implement-canonical-schema-object-state-machine-transitions-allowed-guar.md), [`C-DB-023`](c-db-023-implement-canonical-schema-object-state-machine-bindings-subject-lifecyc.md), [`C-DB-024`](c-db-024-implement-canonical-schema-object-state-machine-instances-module-defined.md), [`C-FR-028`](c-fr-028-trace-and-prove-fr-028-distinguish-preferences-from-enforceable-policies.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`D-010`](../phase-d/d-010-create-stable-context-policies-and-immutable-context-policy-versions.md), [`D-DB-004`](../phase-d/d-db-004-implement-canonical-schema-object-context-policies-versioned-selection-r.md), [`D-DB-005`](../phase-d/d-db-005-implement-canonical-schema-object-context-policy-versions-versioned-sele.md), [`E-003`](../phase-e/e-003-expose-relationship-catalog-event-type-catalog-signal-type-catalog-polic.md)  
**Canonical source:** `§15.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create stable `policies`, immutable `policy_versions`, `policy_bindings`, and `policy_evaluations`. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1606: ### 15.3 Policies and requirements
> L1607:
> L1608: `policy_versions` is immutable and contains:
> L1609:
> L1610: - namespaced policy ID and version;
> L1611: - rule kind and enforcement point;
> L1612: - deterministic expression or signed evaluator reference;
> L1613: - input/output schema;
> L1614: - effect: `allow`, `deny`, `require_approval`, `require_evidence`,
> L1615: `require_compensation`, or `signal`;
> L1616: - tests, checksum, publisher, validity, and status.
> L1617:
> L1618: `policy_bindings` scopes policy versions to tenants, organizations, workspaces,
> L1619: object types, case types, tools, actions, queues, or state machines.
> L1620:
> L1621: `policy_evaluations` records input hashes, result, reasons/codes, evaluator
> L1622: version, related objects/events, and time. Sensitive raw inputs remain artifact
> L1623: references.
> L1624:
> L1625: Policies must use a bounded expression language or signed evaluator. Runtime
> L1626: clients cannot submit arbitrary SQL for privileged execution.
> L1627:

## Scope

### In scope

- Coordinate and verify: Create stable `policies`, immutable `policy_versions`, `policy_bindings`, and `policy_evaluations`.
- The focused validation needed to prove: Exact inputs/results/evaluator versions are reproducible and sensitive inputs remain artifacts.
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

1. Read `§15.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Exact inputs/results/evaluator versions are reproducible and sensitive inputs remain artifacts.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-DB-015`](c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md)
- [`C-DB-016`](c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md)
- [`C-DB-017`](c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md)
- [`C-DB-018`](c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md)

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
