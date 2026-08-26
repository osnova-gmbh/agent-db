---
id: D-007
phase: D
stage: 5
executionPhase: D
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-080
  - D-002
  - D-003
unlocks:
  - D-064
  - G-048
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-007: Add artifact object-store version/hash reconciliation

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.1 Artifact storage and immutable evidence  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-002`](d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md), [`D-003`](d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md), [`A-080`](../phase-a/a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`G-048`](../phase-g/g-048-align-object-store-versioning-retention-and-encryption-key-recovery-with.md)  
**Canonical source:** `§29.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add artifact object-store version/hash reconciliation. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Add artifact object-store version/hash reconciliation.
- The focused validation needed to prove: Missing, changed, or extra bodies create findings/attention without altering canonical metadata.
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
3. Write a failing focused test or executable assertion for the acceptance behavior: Missing, changed, or extra bodies create findings/attention without altering canonical metadata.
4. Implement only this behavior: Add artifact object-store version/hash reconciliation.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Missing, changed, or extra bodies create findings/attention without altering canonical metadata.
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
