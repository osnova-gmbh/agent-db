---
id: A-080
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
  - A-027
unlocks:
  - A-081
  - A-089
  - A-106
  - B-057
  - B-065
  - B-076
  - B-QA-015
  - B-QA-019
  - B-QA-021
  - B-QA-022
  - C-005
  - C-009
  - C-DB-001
  - D-007
  - D-051
  - D-060
  - F-010
  - F-023
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-080: Implement the generic fenced `maintenance_claims` protocol with one-time token, generation, lease, retry, and status

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-027`](a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-081`](a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md), [`A-089`](a-089-implement-coordinator-health-readiness-for-core-queue-pool-and-maintenan.md), [`B-057`](../phase-b/b-057-implement-queue-core-lease-divergence-detection-and-reconciliation.md), [`B-065`](../phase-b/b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md), [`B-076`](../phase-b/b-076-test-expired-coordinator-claim-missing-duplicate-job-reconciliation-dead.md), [`B-QA-015`](../phase-b/b-qa-015-verify-an-expired-worker-is-fenced-from-every-command-not-only-settlemen.md), [`B-QA-019`](../phase-b/b-qa-019-verify-an-expired-coordinator-claim-cannot-acknowledge-a-newer-outbox-ti.md), [`B-QA-020`](../phase-b/b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md), [`B-QA-021`](../phase-b/b-qa-021-verify-missing-duplicate-vendor-jobs-reconcile-to-semantic-dispatch-stat.md), [`B-QA-022`](../phase-b/b-qa-022-verify-dead-letter-creates-attention-and-does-not-silently-fail-a-case.md), [`B-QA-023`](../phase-b/b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md), [`C-005`](../phase-c/c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md), [`C-009`](../phase-c/c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md), [`C-DB-001`](../phase-c/c-db-001-implement-canonical-schema-object-schedules-versioned-recurrence-definit.md), [`D-007`](../phase-d/d-007-add-artifact-object-store-version-hash-reconciliation.md), [`D-051`](../phase-d/d-051-implement-bounded-audited-retention-deletion-with-legal-hold-checks-tomb.md), [`D-060`](../phase-d/d-060-implement-controlled-candidate-versus-live-comparison-and-coordinator-on.md), [`F-010`](../phase-f/f-010-implement-scratch-provision-load-representative-data-statistics-validate.md), [`F-023`](../phase-f/f-023-implement-bounded-resumable-backfill-orchestration.md)  
**Canonical source:** `§§20.9, 21.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement the generic fenced `maintenance_claims` protocol with one-time token, generation, lease, retry, and status. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2386: ### 20.9 Action and integration tables
> L2387:
> L2388: | Table | Purpose |
> L2389: | --- | --- |
> L2390: | `actions` | External-effect identity and current lifecycle projection |
> L2391: | `action_intents` | Immutable provider/tool intent and safety contract |
> L2392: | `action_provider_operations` | Stable external-effect/provider identity |
> L2393: | `action_attempts` | Provider dispatch/reconciliation attempts |
> L2394: | `inbox_messages` | Inbound deduplication |
> L2395: | `outbox_messages` | Transactional publication |
> L2396: | `idempotency_records` | API command retry results |
> L2397: | `maintenance_claims` | Fenced bounded coordinator work |
> L2398: | `migration_cutovers` | Per-tenant authoritative-writer and rollback boundary |
> L2399:
> L2527: ### 21.6 Coordinator claim fencing
> L2528:
> L2529: Outbox messages, due timers/waits, stale-action reconciliation, retention work,
> L2530: catalog refresh, and other coordinator batches use the same fenced claim
> L2531: protocol.
> L2532:
> L2533: Claimable rows contain:
> L2534:
> L2535: - claimant service instance;
> L2536: - hashed claim token;
> L2537: - monotonically increasing fencing generation;
> L2538: - claim and lease-expiry timestamps;
> L2539: - attempt count, next retry time, and last error;
> L2540: - current status and mutable version.
> L2541:
> L2542: Bounded claim functions select with `FOR UPDATE SKIP LOCKED`, increment the
> L2543: generation, store the token hash, and return the plaintext token once.
> L2544: `acknowledge`, `fail`, `extend`, and reconciliation commands require the current
> L2545: unexpired token and generation. A delayed coordinator cannot acknowledge,
> L2546: delete, or overwrite work claimed by its replacement.
> L2547:
> L2548: Outbox publication uses a stable message ID/idempotency key. Publication success
> L2549: is acknowledged only after the destination confirms that identity. This protocol
> L2550: also governs timer release, retention deletion, action reconciliation, and
> L2551: projection rebuild batches.
> L2552:

## Scope

### In scope

- Coordinate and verify: Implement the generic fenced `maintenance_claims` protocol with one-time token, generation, lease, retry, and status.
- The focused validation needed to prove: A stale coordinator cannot extend, acknowledge, fail, delete, or overwrite a replacement claim.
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

1. Read `§§20.9, 21.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Same-key replay and different-payload conflict.

## Acceptance criteria

- [ ] A stale coordinator cannot extend, acknowledge, fail, delete, or overwrite a replacement claim.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-038`](a-db-038-implement-canonical-schema-object-maintenance-claims-fenced-bounded-coor.md)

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
