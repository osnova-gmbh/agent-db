---
id: B-074
phase: B
stage: 2
executionPhase: B
kind: coordination
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - B-050
  - B-051
  - B-052
  - B-053
  - B-054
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

# B-074: Test every deterministic post-fetch disposition without attempt creation

**Phase:** B — Cases and shared work  
**Track:** B.4 Phase B verification  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-050`](b-050-implement-pre-attempt-dispositions-for-already-settled-cancelled-dead-an.md), [`B-051`](b-051-implement-quarantine-for-missing-malformed-stale-or-tenant-mismatched-di.md), [`B-052`](b-052-implement-claimant-specific-denial-with-safe-release-or-one-committed-de.md), [`B-053`](b-053-implement-exhausted-attempt-disposition-to-dead-plus-attention.md), [`B-054`](b-054-implement-transient-core-failure-disposition-with-no-attempt-creation.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md)  
**Canonical source:** `§33.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Test every deterministic post-fetch disposition without attempt creation. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3514: ### 33.5 Queue and recovery tests
> L3515:
> L3516: - Concurrent claim returns one current attempt.
> L3517: - Tenant A cannot fetch, infer, delay, dead-letter, or starve tenant B transport
> L3518: work.
> L3519: - Every deterministic post-fetch rejection reaches its specified complete,
> L3520: quarantine, reschedule, or dead disposition without creating an attempt.
> L3521: - Crash at every replacement-dispatch/old-job-completion boundary leaves either
> L3522: the old job or one committed deterministic replacement.
> L3523: - An expired worker is fenced from every command, not only settlement.
> L3524: - Heartbeat never revives a replaced attempt.
> L3525: - Queue/core heartbeat and settlement interruption converges through the
> L3526: documented reconciliation protocol.
> L3527: - Crash between semantic park and transport completion redelivers as
> L3528: `already_parked` without executing work.
> L3529: - An expired coordinator claim cannot acknowledge a newer outbox, timer,
> L3530: retention, or reconciliation claim.
> L3531: - Crash at every dispatch/outbox/action boundary preserves durable recovery
> L3532: evidence and never blindly redispatches a non-idempotent effect. Where the
> L3533: provider offers neither idempotency nor status lookup, the action remains
> L3534: `unknown`/requires attention rather than claiming automatic convergence.
> L3535: - Missing/duplicate vendor jobs reconcile to semantic dispatch state.
> L3536: - Dead-letter creates attention and does not silently fail a case.
> L3537: - Restart of every service reconstructs the complete timeline.
> L3538:

## Scope

### In scope

- Coordinate and verify: Test every deterministic post-fetch disposition without attempt creation.
- The focused validation needed to prove: Complete, quarantine, reschedule, and dead paths match the recovery matrix.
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

1. Read `§33.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Complete, quarantine, reschedule, and dead paths match the recovery matrix.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-QA-013`](b-qa-013-verify-every-deterministic-post-fetch-rejection-reaches-its-specified-co.md)
- [`B-QA-014`](b-qa-014-verify-crash-at-every-replacement-dispatch-old-job-completion-boundary-l.md)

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
