---
id: G-022
phase: G
stage: 7
executionPhase: G
kind: implementation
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
unlocks:
  - G-023
  - G-027
  - G-030
  - G-058
  - G-072
  - G-QA-021
  - G-QA-022
  - G-QA-023
  - G-QA-024
  - G-QA-025
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-022: Implement source/target count, natural-key, timestamp, external-ID, and hash reconciliation

**Phase:** G — Hosted migration and hardening  
**Track:** G.2 Hosted identity, historical backfill, fan-out, and cutover  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-017`](g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md), [`G-018`](g-018-map-justified-processed-agents-to-participants-task-assignments.md), [`G-019`](g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md), [`G-020`](g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md), [`G-021`](g-021-append-one-case-imported-event-per-imported-case-with-source-revision-ch.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-023`](g-023-implement-read-only-shadow-comparison.md), [`G-027`](g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md), [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md), [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md), [`G-QA-021`](g-qa-021-verify-backfill-preserves-external-ids-counts-natural-keys-timestamps-an.md), [`G-QA-022`](g-qa-022-verify-legacy-fan-out-maps-schedule-items-parent-children-cursor-to-the.md), [`G-QA-023`](g-qa-023-verify-ai-org-and-pg-boss-cannot-create-independent-retries-for-one-non.md), [`G-QA-024`](g-qa-024-verify-shadow-comparison-finds-deliberate-divergence.md), [`G-QA-025`](g-qa-025-verify-cutover-has-one-writer.md)  
**Canonical source:** `§§27.2, 33.9`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement source/target count, natural-key, timestamp, external-ID, and hash reconciliation. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3045: ### 27.2 Current Cogit case migration
> L3046:
> L3047: For every legacy case:
> L3048:
> L3049: - provision and persist the tenant's canonical default workspace before case
> L3050: import when no explicit legacy workspace exists;
> L3051: - preserve tenant and source natural key;
> L3052: - map status without inventing semantics;
> L3053: - register an object and case;
> L3054: - map processed agent to participant/task assignment where justified;
> L3055: - validate and copy bounded metadata;
> L3056: - map reliable retry evidence to work/attempt records;
> L3057: - preserve timestamps and external ID mapping;
> L3058: - append one `case.imported` event with source revision/checksum.
> L3059:
> L3060: Do not invent historical events that the source never recorded.
> L3061:
> L3062: Legacy executions and steps are imported as historical projections/evidence with
> L3063: source checksums and explicit completeness. Known deployed agents map to exact
> L3064: agent versions. Unknown or incomplete provenance maps to a non-executable
> L3065: `legacy_unknown` agent-version record whose manifest says attribution is
> L3066: incomplete; migration never guesses model, code, tool, or policy versions.
> L3067:
> L3068: After cutover:
> L3069:
> L3070: - AgentDb owns cases, tasks, work, attempts, actions, events, and execution
> L3071: evidence;
> L3072: - retries belong below the case;
> L3073: - execution completion does not close a case;
> L3074: - legacy fields and routes are projections/facades only.
> L3075:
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

- Implement source/target count, natural-key, timestamp, external-ID, and hash reconciliation.
- The focused validation needed to prove: Any deliberate divergence is reported before cutover.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§27.2, 33.9` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Any deliberate divergence is reported before cutover.
4. Implement only this behavior: Implement source/target count, natural-key, timestamp, external-ID, and hash reconciliation.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Any deliberate divergence is reported before cutover.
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
