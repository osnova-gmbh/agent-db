---
id: C-018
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
  - C-016
unlocks:
  - C-019
  - C-042
  - C-048
  - C-CMD-008
  - C-QA-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-018: Create append-only object-backed `decisions` with authority, policy, evidence, alternatives, concise rationale, interval, and supersession

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-016`](c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md), [`A-027`](../phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-019`](c-019-implement-record-decision-and-supersession.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-CMD-008`](c-cmd-008-implement-database-command-record-decision.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)  
**Canonical source:** `§14.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create append-only object-backed `decisions` with authority, policy, evidence, alternatives, concise rationale, interval, and supersession. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1540: ### 14.3 Attention and decisions
> L1541:
> L1542: `attention_items` records a durable request for judgment with severity, owner,
> L1543: due time, related objects, and resolution state.
> L1544:
> L1545: `decisions` is append-only and records:
> L1546:
> L1547: - decision type and outcome;
> L1548: - deciding principal or policy;
> L1549: - authority and policy version;
> L1550: - considered evidence and alternatives;
> L1551: - concise rationale;
> L1552: - effective interval;
> L1553: - superseded decision;
> L1554: - source and resulting events.
> L1555:
> L1556: No decision record contains hidden chain-of-thought. It contains the reviewable
> L1557: rationale necessary for governance.
> L1558:

## Scope

### In scope

- Coordinate and verify: Create append-only object-backed `decisions` with authority, policy, evidence, alternatives, concise rationale, interval, and supersession.
- The focused validation needed to prove: Hidden chain-of-thought fields are absent and mutation fails.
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

1. Read `§14.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Hidden chain-of-thought fields are absent and mutation fails.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-DB-008`](c-db-008-implement-canonical-schema-object-decisions-immutable-governed-decisions.md)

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
