---
id: G-QA-022
phase: G
stage: 7
executionPhase: G
kind: acceptance-test
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - G-017
  - G-018
  - G-019
  - G-020
  - G-021
  - G-022
  - G-023
  - G-024
  - G-025
  - G-026
  - G-027
  - G-028
  - G-029
  - G-030
unlocks:
  - G-070
  - G-072
parent: G-058
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-QA-022: Verify: Legacy fan-out maps schedule/items/parent/children/cursor to the documented schedule/work/execution/evidence identities before its old lease is retired

**Phase:** G — Hosted migration and hardening  
**Track:** Canonical acceptance: 33.9 Migration and operations tests  
**Kind:** `acceptance-test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-017`](g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md), [`G-018`](g-018-map-justified-processed-agents-to-participants-task-assignments.md), [`G-019`](g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md), [`G-020`](g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md), [`G-021`](g-021-append-one-case-imported-event-per-imported-case-with-source-revision-ch.md), [`G-022`](g-022-implement-source-target-count-natural-key-timestamp-external-id-and-hash.md), [`G-023`](g-023-implement-read-only-shadow-comparison.md), [`G-024`](g-024-implement-ai-org-as-an-execution-provider-adapter-using-canonical-work-a.md), [`G-025`](g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md), [`G-026`](g-026-implement-stop-old-claimant-before-new-dispatch-cutover-ordering.md), [`G-027`](g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md), [`G-028`](g-028-implement-pre-semantic-cutover-rollback-and-shadow-rebuild.md), [`G-029`](g-029-enforce-post-semantic-cutover-forward-fix-full-agentdb-restore-boundary.md), [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md)  
**Canonical source:** `§33.9`; canonical lines 3597–3598  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md)

## Objective

Verify: Legacy fan-out maps schedule/items/parent/children/cursor to the documented schedule/work/execution/evidence identities before its old lease is retired. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3597: - Legacy fan-out maps schedule/items/parent/children/cursor to the documented
> L3598: schedule/work/execution/evidence identities before its old lease is retired.

## Scope

### In scope

- Verify: Legacy fan-out maps schedule/items/parent/children/cursor to the documented schedule/work/execution/evidence identities before its old lease is retired.
- The focused validation needed to prove: Legacy fan-out maps schedule/items/parent/children/cursor to the documented schedule/work/execution/evidence identities before its old lease is retired.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One focused automated test file or one narrowly scoped case in the owning suite.
- Minimal fixtures that expose the exact positive and negative behavior.
- Recorded test command and result in the task handoff.

## Implementation steps

1. Read `§33.9` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Legacy fan-out maps schedule/items/parent/children/cursor to the documented schedule/work/execution/evidence identities before its old lease is retired.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: Legacy fan-out maps schedule/items/parent/children/cursor to the documented schedule/work/execution/evidence identities before its old lease is retired.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] Legacy fan-out maps schedule/items/parent/children/cursor to the documented schedule/work/execution/evidence identities before its old lease is retired.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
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
