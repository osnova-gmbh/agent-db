# G-070: Run the complete empty-install, upgrade, all-tests, canary, restore, performance, compliance, and operational-SLO release pipeline

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md)  
**Unlocks:** [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§§33–34`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Run the complete empty-install, upgrade, all-tests, canary, restore, performance, compliance, and operational-SLO release pipeline. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3437: ## 33. Verification and acceptance criteria
> L3438: 
> L3439: ### 33.1 Contract tests
> L3440: 
> L3441: - SDK camelCase payloads round-trip against generated OpenAPI.
> L3442: - Datetimes, additive fields, status values, errors, and idempotency are fixed
> L3443:   by fixtures.
> L3444: - Legacy Cogit clients retain documented basic case/execution behavior.
> L3445: - Legacy `cases.check_batch` remains read-only and tenant-scoped.
> L3446: - Token-capable clients demonstrate park, heartbeat, and stale-attempt errors.
> L3447: 
> L3448: ### 33.2 Tenant and authorization tests
> L3449: 
> L3450: - A second tenant cannot discover, read, mutate, infer existence, or link any
> L3451:   first tenant row.
> L3452: - Application roles are non-superuser, non-owner, and non-`BYPASSRLS`.
> L3453: - Missing request context fails closed.
> L3454: - A provisioning/suspended tenant cannot claim or execute work.
> L3455: - Tenant lifecycle rejects stale source revisions and invalid transitions;
> L3456:   restore requires a higher revision and successful reprovision checks.
> L3457: - The active default workspace cannot be suspended/retired/deleted without an
> L3458:   atomic same-tenant active replacement.
> L3459: - Caller-supplied tenant IDs cannot change authenticated scope.
> L3460: - Organization/workspace membership cannot bypass case/object permission.
> L3461: - Revoked participant, capability, tool grant, or attempt immediately loses
> L3462:   mutation authority.
> L3463: - Principal, agent, and agent-version mismatches are rejected by
> L3464:   tenant-preserving constraints.
> L3465: - Artifact classification and separation of duty are negatively tested.
> L3466: - An access requester cannot approve or issue its own temporary grant, and an
> L3467:   expired grant fails immediately.
> L3468: - `case.out_of_band_write` is denied unless explicitly case-scoped, approved,
> L3469:   current, and audited.
> L3470: - Direct SQL sees only the same purpose/classification/object scope authorized
> L3471:   for its accountable principal; tenant membership alone reveals nothing.
> L3472: - A multi-object event does not leak hidden objects or payload fields through a
> L3473:   visible object link.
> L3474: 
> L3475: ### 33.3 Object and case tests
> L3476: 
> L3477: - A case and typed domain object share stable object identity without storing
> L3478:   domain state in the registry.
> L3479: - A subtype row with the wrong object type/class/storage target is rejected.
> L3480: - One case links to multiple customers/orders/invoices and one object may relate
> L3481:   to multiple cases according to policy.
> L3482: - Scope/owner/assignment reads have one normalized authoritative source.
> L3483: - Concurrent case commands produce one winner and a structured conflict.
> L3484: - Event order and state version remain atomic with projection updates.
> L3485: - Task or execution success does not close a case.
> L3486: - Owner/accountable overlap is rejected when the active case/task contract is
> L3487:   singular. When plural responsibility is explicitly enabled, overlap is
> L3488:   bounded by policy and the singular projection is unavailable rather than
> L3489:   choosing arbitrarily.
> L3490: - Completion fails until every deterministic requirement passes.
> L3491: - Reopen preserves and supersedes prior outcome.
> L3492: - A six-month virtual-time case waits without active process or lease and resumes
> L3493:   with a reproducible timeline.
> L3494: - Email, webhook, upload, API, and schedule ingress for one source/object
> L3495:   lifecycle converge on one case; ambiguous matching creates attention.
> L3496: 
> L3497: ### 33.4 Event and trace tests
> L3498: 
> L3499: - Attempts to update/delete immutable records fail under every runtime role.
> L3500: - Attempts to mutate event attribution or relationship assertions fail.
> L3501: - Removing a correction assertion or attribution head mismatch is detected by
> L3502:   correction-event/audit-stream integrity verification.
> L3503: - Multi-object event attribution is queryable.
> L3504: - Per-case and per-execution ordering survives concurrent writers and verifies
> L3505:   against the specified canonical encoding.
> L3506: - One event cannot occupy two positions in the same stream; attribution
> L3507:   correction changes only the effective assertion view.
> L3508: - Corrections append rather than mutate.
> L3509: - Stream/hash verification detects mutation when checked against a trusted
> L3510:   external anchor.
> L3511: - Trace retrieval identifies exact agent/model/tool/policy/context/evidence
> L3512:   versions and excludes secrets.
> L3513: 
> L3514: ### 33.5 Queue and recovery tests
> L3515: 
> L3516: - Concurrent claim returns one current attempt.
> L3517: - Tenant A cannot fetch, infer, delay, dead-letter, or starve tenant B transport
> L3518:   work.
> L3519: - Every deterministic post-fetch rejection reaches its specified complete,
> L3520:   quarantine, reschedule, or dead disposition without creating an attempt.
> L3521: - Crash at every replacement-dispatch/old-job-completion boundary leaves either
> L3522:   the old job or one committed deterministic replacement.
> L3523: - An expired worker is fenced from every command, not only settlement.
> L3524: - Heartbeat never revives a replaced attempt.
> L3525: - Queue/core heartbeat and settlement interruption converges through the
> L3526:   documented reconciliation protocol.
> L3527: - Crash between semantic park and transport completion redelivers as
> L3528:   `already_parked` without executing work.
> L3529: - An expired coordinator claim cannot acknowledge a newer outbox, timer,
> L3530:   retention, or reconciliation claim.
> L3531: - Crash at every dispatch/outbox/action boundary preserves durable recovery
> L3532:   evidence and never blindly redispatches a non-idempotent effect. Where the
> L3533:   provider offers neither idempotency nor status lookup, the action remains
> L3534:   `unknown`/requires attention rather than claiming automatic convergence.
> L3535: - Missing/duplicate vendor jobs reconcile to semantic dispatch state.
> L3536: - Dead-letter creates attention and does not silently fail a case.
> L3537: - Restart of every service reconstructs the complete timeline.
> L3538: 
> L3539: ### 33.6 Action tests
> L3540: 
> L3541: - No provider call occurs before committed intent.
> L3542: - Two principals cannot prepare the same provider/account/operation/idempotency
> L3543:   effect twice.
> L3544: - Approval and separation of duty block dispatch.
> L3545: - Timeout after possible dispatch becomes `unknown`.
> L3546: - Non-idempotent retry is blocked until reconciliation.
> L3547: - A `not_applied` reconciliation may authorize one new fenced attempt that
> L3548:   reuses the same action/provider-operation/idempotency identity.
> L3549: - A stale action-attempt token cannot record provider result or reconciliation.
> L3550: - Provider operation/intent/action and attempt/action mismatches are rejected by
> L3551:   composite constraints.
> L3552: - Provider callbacks resolve exactly one uniquely constrained provider
> L3553:   operation/action.
> L3554: - A delayed provider callback racing a current reconciliation attempt converges
> L3555:   under the action/provider-operation lock without losing evidence or accepting
> L3556:   two outcomes.
> L3557: - Case cancellation never labels a possibly dispatched effect `cancelled`.
> L3558: - Expired human approval never transitions an action/case as approved.
> L3559: - Compensation is a new authorized action with its own evidence.
> L3560: - At most one nonterminal compensation targets an original action, and linked
> L3561:   dispatch/success/failure/ambiguity drives the documented original projection.
> L3562: 
> L3563: ### 33.7 Context tests
> L3564: 
> L3565: - Context selection respects access, classification, precedence, and budget.
> L3566: - Equal-ranked conflicting primary context bindings fail closed; mandatory
> L3567:   overlays compose to the most restrictive result and the complete resolved set
> L3568:   is present in the manifest.
> L3569: - Manifest item versions and compiled input hash are reproducible.
> L3570: - Historical and current context are visibly distinct.
> L3571: - Historical compilation pins exact resource versions and fails when a module
> L3572:   cannot prove them.
> L3573: - Summary/hypothesis cannot overwrite canonical state.
> L3574: - Large data is passed by authorized reference, not bulk prompt embedding.
> L3575: 
> L3576: ### 33.8 Schema-governance tests
> L3577: 
> L3578: - Runtime DDL fails.
> L3579: - Execution-mode grants cannot propose schema changes; schema-planning grants
> L3580:   cannot perform business actions or production DDL, and checkpoints cannot
> L3581:   switch modes.
> L3582: - Scratch changes cannot reach production directly.
> L3583: - Unsafe protected/RLS/destructive operations are rejected by the judge.
> L3584: - Approved immutable revisions alone can be executed.
> L3585: - Submitted proposal versions and operations are immutable; revision creates a
> L3586:   superseding version, and acceptance revalidates its exact base versions.
> L3587: - Every learning command follows the specified state/event matrix, including
> L3588:   failed experiment, rollout pause/resume, and failed rollout paths.
> L3589: - Base schema/catalog drift invalidates validation and approval before execute.
> L3590: - Concurrent revisions serialize safely.
> L3591: - Physical schema and semantic catalog agree before activation.
> L3592: - A failed migration cannot report installed status.
> L3593: 
> L3594: ### 33.9 Migration and operations tests
> L3595: 
> L3596: - Backfill preserves external IDs, counts, natural keys, timestamps, and hashes.
> L3597: - Legacy fan-out maps schedule/items/parent/children/cursor to the documented
> L3598:   schedule/work/execution/evidence identities before its old lease is retired.
> L3599: - AI Org and `pg-boss` cannot create independent retries for one non-idempotent
> L3600:   action.
> L3601: - Shadow comparison finds deliberate divergence.
> L3602: - Cutover has one writer.
> L3603: - Backup restore reconstructs DB/object-store references and queue/domain state.
> L3604: - Restored dispatch remains frozen until potentially in-flight external actions
> L3605:   are reconciled.
> L3606: - Readiness fails on incompatible migration or extension versions.
> L3607: - Extension verification rejects unmanifested/prohibited extensions and runtime
> L3608:   install authority.
> L3609: 
> L3610: ## 34. Delivery roadmap
> L3611: 
> L3612: This is the scope-complete target draft. Delivery is phased to reduce risk, not
> L3613: to create alternate architectures. A spike that changes a normative identity,
> L3614: invariant, lifecycle, or boundary must update this document in place before
> L3615: implementation.
> L3616: 
> L3617: ### Phase A — executable foundation
> L3618: 
> L3619: Deliver:
> L3620: 
> L3621: - PostgreSQL image, roles, migrations, `agent_core`, forced RLS;
> L3622: - API/coordinator skeleton and generated contract;
> L3623: - tenants, principals, agents/versions, capabilities/tools;
> L3624: - objects, object types, organizations, and workspaces;
> L3625: - events, object attribution, audit, inbox/outbox/idempotency;
> L3626: - standalone Compose and security baseline.
> L3627: 
> L3628: Gate: two-tenant isolation, immutable events, identity mapping, migration
> L3629: checksum, and restart tests pass.
> L3630: 
> L3631: ### Phase B — cases and shared work
> L3632: 
> L3633: Deliver:
> L3634: 
> L3635: - case types, case objects, state versions, streams, participants, permissions;
> L3636: - tasks, dependencies, work, dispatches, attempts;
> L3637: - verified pinned `pg-boss` adapter;
> L3638: - claim/heartbeat/park/settlement and runtime adapter;
> L3639: - explicit completion/reopen.
> L3640: 
> L3641: Gate: concurrent/crash suite and a complete case/work/execution path pass.
> L3642: 
> L3643: ### Phase C — long-running coordination
> L3644: 
> L3645: Deliver:
> L3646: 
> L3647: - waits, signals, timers, schedules;
> L3648: - attention, decisions, handoffs, communications;
> L3649: - checkpoints and safe resume;
> L3650: - state machines, requirements, policies, and preferences;
> L3651: - six-month virtual-time scenario.
> L3652: 
> L3653: Gate: no active resource during waits, stale-worker fencing on every command,
> L3654: and reproducible timeline.
> L3655: 
> L3656: ### Phase D — safe effects, context, and evidence
> L3657: 
> L3658: Deliver:
> L3659: 
> L3660: - action intent/attempt/reconciliation/compensation;
> L3661: - artifacts and object storage;
> L3662: - context items/links/manifests/compiled snapshots;
> L3663: - evaluations and golden cases;
> L3664: - integrity anchors.
> L3665: 
> L3666: Gate: ambiguous-provider, compensation, context reproduction, and complete-case
> L3667: evaluation scenarios pass.
> L3668: 
> L3669: ### Phase E — domain platform
> L3670: 
> L3671: Deliver:
> L3672: 
> L3673: - semantic catalog;
> L3674: - signed module installation;
> L3675: - initial identity/contact and procurement/service module;
> L3676: - ingestion/staging;
> L3677: - derived analytics and process mining;
> L3678: - learnings.
> L3679: 
> L3680: Gate: typed object module, catalog consistency, raw-data reconciliation, and
> L3681: derived-data isolation pass.
> L3682: 
> L3683: ### Phase F — governed evolution
> L3684: 
> L3685: Deliver:
> L3686: 
> L3687: - scratch environments;
> L3688: - schema requests/revisions/operations;
> L3689: - database judge and policy engine;
> L3690: - restricted migration executor;
> L3691: - expand/backfill/contract orchestration.
> L3692: 
> L3693: Gate: agent-proposed safe change reaches production only after deterministic
> L3694: validation and approval; unsafe changes fail.
> L3695: 
> L3696: ### Phase G — hosted migration and hardening
> L3697: 
> L3698: Deliver:
> L3699: 
> L3700: - Cogit lifecycle synchronization and legacy facade;
> L3701: - backfill, shadow comparison, and tenant cutover;
> L3702: - Factory module/API integration;
> L3703: - production backup/restore, retention, performance, and compliance profiles.
> L3704: 
> L3705: Gate: canary tenant, reconciliation window, security review, restore drill, and
> L3706: operational SLOs pass.
> L3707: 
> L3708: ### First vertical implementation
> L3709: 
> L3710: The first executable slice must:
> L3711: 
> L3712: 1. start the deployment;
> L3713: 2. migrate and seed catalogs;
> L3714: 3. authenticate one tenant agent;
> L3715: 4. create an organization, workspace, typed object, and case object;
> L3716: 5. append `case.created` with object attribution;
> L3717: 6. create task/work and dispatch through `pg-boss`;
> L3718: 7. claim and heartbeat with a token;
> L3719: 8. record context manifest, execution, steps, and events;
> L3720: 9. settle attempt and task;
> L3721: 10. evaluate completion and explicitly complete the case;
> L3722: 11. restart every service and verify the immutable timeline;
> L3723: 12. prove another tenant cannot observe or alter anything.
> L3724: 

## Scope

### In scope

- Coordinate and verify: Run the complete empty-install, upgrade, all-tests, canary, restore, performance, compliance, and operational-SLO release pipeline.
- The focused validation needed to prove: Every phase gate remains green and the release bundle checksum is recorded.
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

1. Read `§§33–34` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Every phase gate remains green and the release bundle checksum is recorded.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`G-INV-001`](g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)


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
