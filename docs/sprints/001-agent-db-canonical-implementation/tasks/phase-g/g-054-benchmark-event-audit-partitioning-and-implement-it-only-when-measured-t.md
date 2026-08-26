---
id: G-054
phase: G
stage: 7
executionPhase: G
kind: spike
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-050
  - G-053
unlocks:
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

# G-054: Benchmark event/audit partitioning and implement it only when measured thresholds require it

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `spike`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-053`](g-053-benchmark-tenant-case-queue-time-access-paths-command-bounds-and-large-b.md), [`D-050`](../phase-d/d-050-implement-stream-hash-anchor-verification-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-066`](g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md)  
**Canonical source:** `§§29.3, 36.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Benchmark event/audit partitioning and implement it only when measured thresholds require it. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L3768: 7. Benchmark event partitioning and integrity-anchor cadence.

## Scope

### In scope

- Benchmark event/audit partitioning and implement it only when measured thresholds require it.
- The focused validation needed to prove: Design preserves per-case/execution retrieval and chain verification.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A small executable probe or benchmark using production-representative versions.
- Raw results and a concise decision record with constraints and rejected alternatives.
- Pinned versions/defaults or an explicit blocking result.

## Implementation steps

1. Read `§§29.3, 36.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. State the exact decision question and pass/fail criteria for: Benchmark event/audit partitioning and implement it only when measured thresholds require it.
4. Build the smallest executable probe using the exact candidate versions and production-relevant permissions/load.
5. Exercise happy path, unsupported behavior, failure/recovery, privilege, and version-drift cases.
6. Capture reproducible commands, environment, raw measurements, and limitations.
7. Record the selected default or a blocking result; update no normative identity or invariant without canonical change control.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Design preserves per-case/execution retrieval and chain verification.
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
