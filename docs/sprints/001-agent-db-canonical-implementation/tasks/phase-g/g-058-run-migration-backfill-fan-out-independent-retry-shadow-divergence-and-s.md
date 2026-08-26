---
id: G-058
phase: G
stage: 7
executionPhase: G
kind: coordination
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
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
  - G-060
  - G-066
  - G-069
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-058: Run migration backfill, fan-out, independent-retry, shadow-divergence, and single-writer tests

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-017`](g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md), [`G-018`](g-018-map-justified-processed-agents-to-participants-task-assignments.md), [`G-019`](g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md), [`G-020`](g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md), [`G-021`](g-021-append-one-case-imported-event-per-imported-case-with-source-revision-ch.md), [`G-022`](g-022-implement-source-target-count-natural-key-timestamp-external-id-and-hash.md), [`G-023`](g-023-implement-read-only-shadow-comparison.md), [`G-024`](g-024-implement-ai-org-as-an-execution-provider-adapter-using-canonical-work-a.md), [`G-025`](g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md), [`G-026`](g-026-implement-stop-old-claimant-before-new-dispatch-cutover-ordering.md), [`G-027`](g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md), [`G-028`](g-028-implement-pre-semantic-cutover-rollback-and-shadow-rebuild.md), [`G-029`](g-029-enforce-post-semantic-cutover-forward-fix-full-agentdb-restore-boundary.md), [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-060`](g-060-execute-a-canary-tenant-cutover-and-observe-the-configured-reconciliatio.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§33.9`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Run migration backfill, fan-out, independent-retry, shadow-divergence, and single-writer tests. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3594: ### 33.9 Migration and operations tests
> L3595:
> L3596: - Backfill preserves external IDs, counts, natural keys, timestamps, and hashes.
> L3597: - Legacy fan-out maps schedule/items/parent/children/cursor to the documented
> L3598: schedule/work/execution/evidence identities before its old lease is retired.
> L3599: - AI Org and `pg-boss` cannot create independent retries for one non-idempotent
> L3600: action.
> L3601: - Shadow comparison finds deliberate divergence.
> L3602: - Cutover has one writer.
> L3603: - Backup restore reconstructs DB/object-store references and queue/domain state.
> L3604: - Restored dispatch remains frozen until potentially in-flight external actions
> L3605: are reconciled.
> L3606: - Readiness fails on incompatible migration or extension versions.
> L3607: - Extension verification rejects unmanifested/prohibited extensions and runtime
> L3608: install authority.
> L3609:

## Scope

### In scope

- Coordinate and verify: Run migration backfill, fan-out, independent-retry, shadow-divergence, and single-writer tests.
- The focused validation needed to prove: Every migration assertion in §33.9 passes.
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

1. Read `§33.9` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Same-key replay and different-payload conflict.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Every migration assertion in §33.9 passes.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`G-QA-021`](g-qa-021-verify-backfill-preserves-external-ids-counts-natural-keys-timestamps-an.md)
- [`G-QA-022`](g-qa-022-verify-legacy-fan-out-maps-schedule-items-parent-children-cursor-to-the.md)
- [`G-QA-023`](g-qa-023-verify-ai-org-and-pg-boss-cannot-create-independent-retries-for-one-non.md)
- [`G-QA-024`](g-qa-024-verify-shadow-comparison-finds-deliberate-divergence.md)
- [`G-QA-025`](g-qa-025-verify-cutover-has-one-writer.md)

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
