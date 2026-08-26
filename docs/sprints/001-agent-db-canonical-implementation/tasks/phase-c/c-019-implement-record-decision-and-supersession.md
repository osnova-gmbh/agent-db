---
id: C-019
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
  - C-018
unlocks:
  - C-026
  - C-042
  - C-048
  - C-API-005
  - C-QA-001
  - D-029
  - E-036
  - E-CMD-001
  - E-CMD-002
  - E-CMD-003
  - E-CMD-004
  - E-CMD-005
  - F-019
  - F-CMD-004
  - G-041
  - G-051
  - G-DB-001
  - G-DB-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-019: Implement `record_decision` and supersession

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-018`](c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-026`](c-026-implement-request-revision-accept-and-reject-proposal-commands.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`D-029`](../phase-d/d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md), [`E-036`](../phase-e/e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md), [`E-CMD-001`](../phase-e/e-cmd-001-implement-database-command-propose-learning.md), [`E-CMD-002`](../phase-e/e-cmd-002-implement-database-command-request-learning-review.md), [`E-CMD-003`](../phase-e/e-cmd-003-implement-database-command-accept-learning.md), [`E-CMD-004`](../phase-e/e-cmd-004-implement-database-command-reject-learning.md), [`E-CMD-005`](../phase-e/e-cmd-005-implement-database-command-supersede-learning.md), [`F-019`](../phase-f/f-019-implement-risk-based-approval-policy-and-approve-schema-revision.md), [`F-CMD-004`](../phase-f/f-cmd-004-implement-database-command-approve-schema-revision.md), [`G-041`](../phase-g/g-041-create-access-requests-and-object-backed-temporary-grants.md), [`G-051`](../phase-g/g-051-implement-authorized-recovery-complete-decision-and-controlled-runtime-u.md), [`G-DB-001`](../phase-g/g-db-001-implement-canonical-schema-object-access-requests-purpose-bound-requests.md), [`G-DB-002`](../phase-g/g-db-002-implement-canonical-schema-object-temporary-grants-approved-expiring-lea.md)  
**Canonical source:** `§23.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement `record_decision` and supersession. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2782: ### 23.6 Waits and collaboration
> L2783:
> L2784: - `create_wait`, `satisfy_wait`, `cancel_wait`;
> L2785: - `request_attention`, `resolve_attention`;
> L2786: - `record_decision`;
> L2787: - `create_handoff`, `accept_handoff`, `reject_handoff`;
> L2788: - `create_proposal`, `revise_proposal`, `submit_proposal`,
> L2789: `request_proposal_revision`, `accept_proposal`, `reject_proposal`,
> L2790: `withdraw_proposal`;
> L2791: - `record_communication`.
> L2792:

## Scope

### In scope

- Coordinate and verify: Implement `record_decision` and supersession.
- The focused validation needed to prove: Decision authority and evidence are validated; new decisions supersede without editing old ones.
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

1. Read `§23.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Decision authority and evidence are validated; new decisions supersede without editing old ones.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-CMD-008`](c-cmd-008-implement-database-command-record-decision.md)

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
