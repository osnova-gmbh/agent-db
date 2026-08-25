# G-066: Audit all implementation-spike results and update canonical implementation defaults plus change log where required

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `verification`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-038`](../phase-b/b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md), [`B-042`](../phase-b/b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md), [`C-030`](../phase-c/c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md), [`D-001`](../phase-d/d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md), [`D-047`](../phase-d/d-047-select-and-record-the-first-production-domain-module-then-seed-its-golde.md), [`F-009`](../phase-f/f-009-spike-and-select-tenant-module-migration-runner-and-scratch-isolation-me.md), [`G-046`](g-046-define-rpo-rto-retention-integrity-anchor-cadence-and-compliance-profile.md), [`G-054`](g-054-benchmark-event-audit-partitioning-and-implement-it-only-when-measured-t.md), [`G-071`](g-071-benchmark-integrity-anchor-cadence-independently-from-event-partitioning.md)  
**Unlocks:** [`G-068`](g-068-verify-release-change-control-evidence-for-any-normative-change.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§36`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Audit all implementation-spike results and update canonical implementation defaults plus change log where required. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3756: ## 36. Implementation spikes that do not change the model
> L3757: 
> L3758: These require measurement or vendor verification but do not authorize a second
> L3759: architecture:
> L3760: 
> L3761: 1. Select and pin the exact `pg-boss` release after public-API and least-grant
> L3762:    verification.
> L3763: 2. Measure queue topology at expected hosted tenant/capability counts.
> L3764: 3. Choose the bounded deterministic policy/guard expression engine.
> L3765: 4. Select object storage and envelope-encryption implementation.
> L3766: 5. Select the tenant module migration runner and scratch isolation mechanism.
> L3767: 6. Define RPO/RTO and retention profiles.
> L3768: 7. Benchmark event partitioning and integrity-anchor cadence.
> L3769: 8. Select the first production domain module and golden case set.
> L3770: 
> L3771: Results update this document's implementation defaults; they do not create
> L3772: parallel specifications.
> L3773: 

## Scope

### In scope

- Audit all implementation-spike results and update canonical implementation defaults plus change log where required.
- The focused validation needed to prove: Every spike has an accepted result; no result silently creates a parallel specification.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.


### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.


## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A traceable evidence record linking implementation, automated tests, and command output.
- A clear pass/fail result with unresolved gaps blocking completion.
- No implementation change unless a discovered gap is moved to a separate implementation ticket.

## Implementation steps

1. Read `§36` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Every spike has an accepted result; no result silently creates a parallel specification.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Every spike has an accepted result; no result silently creates a parallel specification.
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
