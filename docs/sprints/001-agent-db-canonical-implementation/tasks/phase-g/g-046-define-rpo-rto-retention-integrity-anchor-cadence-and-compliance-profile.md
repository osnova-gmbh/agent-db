---
id: G-046
phase: G
stage: 7
executionPhase: G
kind: operations
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-049
  - G-040
unlocks:
  - G-047
  - G-056
  - G-066
  - G-069
  - G-071
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-046: Define RPO, RTO, retention, integrity-anchor cadence, and compliance profiles

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `operations`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-040`](g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md), [`D-049`](../phase-d/d-049-implement-periodic-case-execution-and-tenant-audit-stream-anchoring.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-047`](g-047-implement-postgresql-physical-backup-and-point-in-time-recovery-automati.md), [`G-056`](g-056-add-operational-alerts-and-slos-for-stale-work-long-waits-dead-letters-a.md), [`G-066`](g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-071`](g-071-benchmark-integrity-anchor-cadence-independently-from-event-partitioning.md)  
**Canonical source:** `§§29.2, 29.3, 36.6–36.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Define RPO, RTO, retention, integrity-anchor cadence, and compliance profiles. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3254: ### 29.2 Backup and disaster recovery
> L3255:
> L3256: Baseline:
> L3257:
> L3258: - PostgreSQL physical backup and point-in-time recovery;
> L3259: - object-store versioning/retention aligned with artifact metadata;
> L3260: - encryption-key recovery procedure;
> L3261: - periodic isolated restore test;
> L3262: - post-restore queue/domain and artifact/hash reconciliation;
> L3263: - documented RPO/RTO profiles.
> L3264:
> L3265: A backup is not accepted until restore and reconciliation succeed.
> L3266:
> L3267: A restored installation starts in recovery/read-only mode with worker dispatch,
> L3268: queue redrive, outbox publication, and external actions frozen. Before enabling
> L3269: work it reconciles:
> L3270:
> L3271: - every action that may have been in flight at or after the recovery point,
> L3272: using stable provider operation/idempotency identities;
> L3273: - queue jobs and semantic dispatches;
> L3274: - inbox/outbox watermarks;
> L3275: - object-store versions and hashes;
> L3276: - event-stream heads and integrity anchors.
> L3277:
> L3278: Unresolved provider effects become `unknown`. No non-idempotent action or job is
> L3279: blindly redriven. Runtime dispatch resumes only after an authorized recovery
> L3280: decision records reconciliation completion and remaining exceptions.
> L3281:
> L3282: ### 29.3 Retention
> L3283:
> L3284: Retention policies cover events, artifacts, traces, raw ingestion, context,
> L3285: communications, idempotency, queue transport, and derived data independently.
> L3286: Legal hold and audit requirements are explicit. Vendor queue retention never
> L3287: defines business evidence retention.
> L3288:
> L3289: Partition high-volume event and audit tables only after measured volume, using
> L3290: time/tenant-aware designs that preserve per-case and per-execution retrieval.
> L3291:
> L3767: 6. Define RPO/RTO and retention profiles.
> L3768: 7. Benchmark event partitioning and integrity-anchor cadence.

## Scope

### In scope

- Define RPO, RTO, retention, integrity-anchor cadence, and compliance profiles.
- The focused validation needed to prove: Each deployment profile has approved measurable values and explicit assurance reductions.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Version-controlled deployment, runbook, alert, or release artifact named by the task.
- An executable smoke test or drill proving the operational behavior.
- Redacted evidence suitable for release review.

## Implementation steps

1. Read `§§29.2, 29.3, 36.6–36.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the operator-visible input, output, failure, rollback/recovery, and redaction behavior for: Define RPO, RTO, retention, integrity-anchor cadence, and compliance profiles.
4. Implement the artifact as version-controlled configuration, automation, runbook, alert, or release metadata.
5. Use dedicated least-privilege credentials and bounded operations with audit evidence.
6. Exercise the procedure in an isolated production-like environment, including one injected failure.
7. Record measurable completion criteria and the exact command/drill result.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Each deployment profile has approved measurable values and explicit assurance reductions.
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
