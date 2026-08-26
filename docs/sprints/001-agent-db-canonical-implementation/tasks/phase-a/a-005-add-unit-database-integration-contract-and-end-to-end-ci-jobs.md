---
id: A-005
phase: A
stage: 0
executionPhase: A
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
  - A-004
unlocks:
  - A-091
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources:
  - workflow:continuous-integration
migrationSlot: null
---

# A-005: Add unit, database-integration, contract, architecture, and end-to-end CI jobs

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-004`](a-004-add-formatting-linting-and-type-check-commands-for-every-agentdb-package.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§33`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add unit, database-integration, contract, architecture, and end-to-end CI jobs. The ticket is complete only when each suite can fail independently and architecture regressions block changes before integration tests.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3437: ## 33. Verification and acceptance criteria
> L3438:
> L3439: ### 33.1 Contract tests
> L3440:
> L3441: - SDK camelCase payloads round-trip against generated OpenAPI.
> L3442: - Datetimes, additive fields, status values, errors, and idempotency are fixed
> L3443: by fixtures.
> L3444: - Legacy Cogit clients retain documented basic case/execution behavior.
> L3445: - Legacy `cases.check_batch` remains read-only and tenant-scoped.
> L3446: - Token-capable clients demonstrate park, heartbeat, and stale-attempt errors.
> L3447:
> L3448: ### 33.2 Tenant and authorization tests
> L3449:
> L3450: - A second tenant cannot discover, read, mutate, infer existence, or link any
> L3451: first tenant row.
> L3452: - Application roles are non-superuser, non-owner, and non-`BYPASSRLS`.
> L3453: - Missing request context fails closed.
> L3454: - A provisioning/suspended tenant cannot claim or execute work.
> L3455: - Tenant lifecycle rejects stale source revisions and invalid transitions;
> L3456: restore requires a higher revision and successful reprovision checks.
> L3457: - The active default workspace cannot be suspended/retired/deleted without an
> L3458: atomic same-tenant active replacement.
> L3459: - Caller-supplied tenant IDs cannot change authenticated scope.
> L3460: - Organization/workspace membership cannot bypass case/object permission.
> L3461: - Revoked participant, capability, tool grant, or attempt immediately loses
> L3462: mutation authority.
> L3463: - Principal, agent, and agent-version mismatches are rejected by
> L3464: tenant-preserving constraints.
> L3465: - Artifact classification and separation of duty are negatively tested.
> L3466: - An access requester cannot approve or issue its own temporary grant, and an
> L3467: expired grant fails immediately.
> L3468: - `case.out_of_band_write` is denied unless explicitly case-scoped, approved,
> L3469: current, and audited.
> L3470: - Direct SQL sees only the same purpose/classification/object scope authorized
> L3471: for its accountable principal; tenant membership alone reveals nothing.
> L3472: - A multi-object event does not leak hidden objects or payload fields through a
> L3473: visible object link.
> L3474:
> L3475: ### 33.3 Object and case tests
> L3476:
> L3477: - A case and typed domain object share stable object identity without storing
> L3478: domain state in the registry.
> L3479: - A subtype row with the wrong object type/class/storage target is rejected.
> L3480: - One case links to multiple customers/orders/invoices and one object may relate
> L3481: to multiple cases according to policy.
> L3482: - Scope/owner/assignment reads have one normalized authoritative source.
> L3483: - Concurrent case commands produce one winner and a structured conflict.
> L3484: - Event order and state version remain atomic with projection updates.
> L3485: - Task or execution success does not close a case.
> L3486: - Owner/accountable overlap is rejected when the active case/task contract is
> L3487: singular. When plural responsibility is explicitly enabled, overlap is
> L3488: bounded by policy and the singular projection is unavailable rather than
> L3489: choosing arbitrarily.
> L3490: - Completion fails until every deterministic requirement passes.
> L3491: - Reopen preserves and supersedes prior outcome.
> L3492: - A six-month virtual-time case waits without active process or lease and resumes
> L3493: with a reproducible timeline.
> L3494: - Email, webhook, upload, API, and schedule ingress for one source/object
> L3495: lifecycle converge on one case; ambiguous matching creates attention.
> L3496:
> L3497: ### 33.4 Event and trace tests
> L3498:
> L3499: - Attempts to update/delete immutable records fail under every runtime role.
> L3500: - Attempts to mutate event attribution or relationship assertions fail.
> L3501: - Removing a correction assertion or attribution head mismatch is detected by
> L3502: correction-event/audit-stream integrity verification.
> L3503: - Multi-object event attribution is queryable.
> L3504: - Per-case and per-execution ordering survives concurrent writers and verifies
> L3505: against the specified canonical encoding.
> L3506: - One event cannot occupy two positions in the same stream; attribution
> L3507: correction changes only the effective assertion view.
> L3508: - Corrections append rather than mutate.
> L3509: - Stream/hash verification detects mutation when checked against a trusted
> L3510: external anchor.
> L3511: - Trace retrieval identifies exact agent/model/tool/policy/context/evidence
> L3512: versions and excludes secrets.
> L3513:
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
> L3539: ### 33.6 Action tests
> L3540:
> L3541: - No provider call occurs before committed intent.
> L3542: - Two principals cannot prepare the same provider/account/operation/idempotency
> L3543: effect twice.
> L3544: - Approval and separation of duty block dispatch.
> L3545: - Timeout after possible dispatch becomes `unknown`.
> L3546: - Non-idempotent retry is blocked until reconciliation.
> L3547: - A `not_applied` reconciliation may authorize one new fenced attempt that
> L3548: reuses the same action/provider-operation/idempotency identity.
> L3549: - A stale action-attempt token cannot record provider result or reconciliation.
> L3550: - Provider operation/intent/action and attempt/action mismatches are rejected by
> L3551: composite constraints.
> L3552: - Provider callbacks resolve exactly one uniquely constrained provider
> L3553: operation/action.
> L3554: - A delayed provider callback racing a current reconciliation attempt converges
> L3555: under the action/provider-operation lock without losing evidence or accepting
> L3556: two outcomes.
> L3557: - Case cancellation never labels a possibly dispatched effect `cancelled`.
> L3558: - Expired human approval never transitions an action/case as approved.
> L3559: - Compensation is a new authorized action with its own evidence.
> L3560: - At most one nonterminal compensation targets an original action, and linked
> L3561: dispatch/success/failure/ambiguity drives the documented original projection.
> L3562:
> L3563: ### 33.7 Context tests
> L3564:
> L3565: - Context selection respects access, classification, precedence, and budget.
> L3566: - Equal-ranked conflicting primary context bindings fail closed; mandatory
> L3567: overlays compose to the most restrictive result and the complete resolved set
> L3568: is present in the manifest.
> L3569: - Manifest item versions and compiled input hash are reproducible.
> L3570: - Historical and current context are visibly distinct.
> L3571: - Historical compilation pins exact resource versions and fails when a module
> L3572: cannot prove them.
> L3573: - Summary/hypothesis cannot overwrite canonical state.
> L3574: - Large data is passed by authorized reference, not bulk prompt embedding.
> L3575:
> L3576: ### 33.8 Schema-governance tests
> L3577:
> L3578: - Runtime DDL fails.
> L3579: - Execution-mode grants cannot propose schema changes; schema-planning grants
> L3580: cannot perform business actions or production DDL, and checkpoints cannot
> L3581: switch modes.
> L3582: - Scratch changes cannot reach production directly.
> L3583: - Unsafe protected/RLS/destructive operations are rejected by the judge.
> L3584: - Approved immutable revisions alone can be executed.
> L3585: - Submitted proposal versions and operations are immutable; revision creates a
> L3586: superseding version, and acceptance revalidates its exact base versions.
> L3587: - Every learning command follows the specified state/event matrix, including
> L3588: failed experiment, rollout pause/resume, and failed rollout paths.
> L3589: - Base schema/catalog drift invalidates validation and approval before execute.
> L3590: - Concurrent revisions serialize safely.
> L3591: - Physical schema and semantic catalog agree before activation.
> L3592: - A failed migration cannot report installed status.
> L3593:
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

- Add unit, database-integration, contract, architecture, and end-to-end CI jobs.
- Run package graph, public-export, forbidden-import, generated-contract drift, process/artifact/migration-capability, request-transaction-scope, protected-table DML, and vendor-type leakage assertions in the architecture job.
- The focused validation needed to prove: a deliberately failing test in each suite fails the corresponding job.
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

1. Read `§33` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Create separate unit, database-integration, contract, architecture, and end-to-end jobs with independently diagnosable output.
4. Make the architecture job consume every rule and negative fixture from `A-001`/`A-004`, including protected-table DML, vendor queue type leakage, process-capability overlap, and request transaction scope.
5. Run architecture checks before database/end-to-end jobs so invalid dependency structure fails quickly.
6. Include generated-contract drift and public-export validation in the architecture/contract jobs without duplicating their source of truth.
7. Add one deliberately failing fixture per job and prove only the corresponding job reports that failure.
8. Remove the deliberate failures, run the complete pipeline, and record job names/commands in the handoff.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Generated contract round-trip and drift check.
- [ ] Architecture job rejects a cycle and one forbidden cross-boundary import.
- [ ] Architecture job rejects an undeclared public export/deep import.
- [ ] Architecture job rejects protected-table DML outside database commands/migrations.
- [ ] Architecture job rejects vendor queue types in public contracts, API/coordinator/artifact capability overlap, and signed-module migrator/governed-schema executor authority overlap.
- [ ] Architecture job detects a request unit of work that does not keep context and command/query execution on one transaction/connection.

## Acceptance criteria

- [ ] A deliberately failing test in each suite fails the corresponding job.
- [ ] Architecture violations fail before database and end-to-end jobs.
- [ ] Architecture tests use the same boundary definitions as local checks.
- [ ] Every architecture-contract assertion assigned to `A-004` runs in CI.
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
