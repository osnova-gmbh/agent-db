---
id: G-050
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
  - B-065
  - D-035
  - D-050
  - G-049
unlocks:
  - G-051
  - G-059
  - G-069
  - G-072
  - G-QA-026
  - G-QA-027
  - G-QA-028
  - G-QA-029
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-050: Reconcile in-flight actions, queue/dispatch, inbox/outbox, object-store hashes, streams, and anchors after restore

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-049`](g-049-start-restored-installations-in-recovery-read-only-mode-with-all-dispatc.md), [`D-035`](../phase-d/d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md), [`B-065`](../phase-b/b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md), [`D-050`](../phase-d/d-050-implement-stream-hash-anchor-verification-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-051`](g-051-implement-authorized-recovery-complete-decision-and-controlled-runtime-u.md), [`G-059`](g-059-run-backup-restore-dispatch-freeze-action-reconciliation-readiness-and-e.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-QA-026`](g-qa-026-verify-backup-restore-reconstructs-db-object-store-references-and-queue.md), [`G-QA-027`](g-qa-027-verify-restored-dispatch-remains-frozen-until-potentially-in-flight-exte.md), [`G-QA-028`](g-qa-028-verify-readiness-fails-on-incompatible-migration-or-extension-versions.md), [`G-QA-029`](g-qa-029-verify-extension-verification-rejects-unmanifested-prohibited-extensions.md)  
**Canonical source:** `§29.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Reconcile in-flight actions, queue/dispatch, inbox/outbox, object-store hashes, streams, and anchors after restore. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

## Scope

### In scope

- Reconcile in-flight actions, queue/dispatch, inbox/outbox, object-store hashes, streams, and anchors after restore.
- The focused validation needed to prove: Ambiguous effects become `unknown`; no non-idempotent effect is blindly redriven.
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

1. Read `§29.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Ambiguous effects become `unknown`; no non-idempotent effect is blindly redriven.
4. Implement only this behavior: Reconcile in-flight actions, queue/dispatch, inbox/outbox, object-store hashes, streams, and anchors after restore.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Ambiguous effects become `unknown`; no non-idempotent effect is blindly redriven.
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
