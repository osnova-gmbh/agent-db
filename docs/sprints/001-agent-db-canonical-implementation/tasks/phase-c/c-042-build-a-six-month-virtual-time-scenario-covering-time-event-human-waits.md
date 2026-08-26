---
id: C-042
phase: C
stage: 4
executionPhase: C
kind: coordination
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - C-003
  - C-004
  - C-005
  - C-006
  - C-007
  - C-008
  - C-009
  - C-010
  - C-011
  - C-012
  - C-013
  - C-014
  - C-015
  - C-016
  - C-017
  - C-018
  - C-019
  - C-020
  - C-021
  - C-022
  - C-023
  - C-024
  - C-025
  - C-026
  - C-027
  - C-028
  - C-029
  - C-030
  - C-031
  - C-032
  - C-033
  - C-034
  - C-035
  - C-036
  - C-037
  - C-038
  - C-039
  - C-040
  - C-041
unlocks:
  - C-048
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-042: Build a six-month virtual-time scenario covering time/event/human waits, runtime replacement, reopen, dependency invalidation, and deterministic completion

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-003`](c-003-implement-human-approval-wait-expiry-as-explicit-expiry-escalation-never.md), [`C-004`](c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md), [`C-005`](c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md), [`C-006`](c-006-create-durable-one-occurrence-timers.md), [`C-007`](c-007-implement-create-revise-disable-schedule-commands.md), [`C-008`](c-008-implement-create-cancel-timer-commands.md), [`C-009`](c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md), [`C-010`](c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md), [`C-011`](c-011-create-signal-types-and-immutable-signal-type-versions.md), [`C-012`](c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md), [`C-013`](c-013-implement-bounded-normalizers-for-constraint-permission-policy-provider.md), [`C-014`](c-014-implement-controller-routing-for-all-five-recoverability-classes.md), [`C-015`](c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md), [`C-016`](c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md), [`C-017`](c-017-implement-request-resolve-attention-commands.md), [`C-018`](c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md), [`C-019`](c-019-implement-record-decision-and-supersession.md), [`C-020`](c-020-create-object-backed-handoffs-with-source-destination-scope-evidence-man.md), [`C-021`](c-021-implement-create-accept-reject-expire-complete-handoff-commands.md), [`C-022`](c-022-create-object-backed-communications-with-channel-participants-external-i.md), [`C-023`](c-023-implement-record-communication-and-inbound-deduplication.md), [`C-024`](c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md), [`C-025`](c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md), [`C-026`](c-026-implement-request-revision-accept-and-reject-proposal-commands.md), [`C-027`](c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md), [`C-028`](c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md), [`C-029`](c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md), [`C-030`](c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md), [`C-031`](c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md), [`C-032`](c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md), [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md), [`C-034`](c-034-implement-state-machine-publication-and-deterministic-validation.md), [`C-035`](c-035-implement-the-generic-atomic-transition-command.md), [`C-036`](c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md), [`C-037`](c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md), [`C-038`](c-038-implement-create-checkpoint-with-current-attempt-fencing.md), [`C-039`](c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md), [`C-040`](c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md), [`C-041`](c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-048`](c-048-run-and-record-the-phase-c-gate.md)  
**Canonical source:** `§§33.3, 34 Phase C`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Build a six-month virtual-time scenario covering time/event/human waits, runtime replacement, reopen, dependency invalidation, and deterministic completion. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L3621: - PostgreSQL image, roles, migrations, `core`, forced RLS;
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

- Coordinate and verify: Build a six-month virtual-time scenario covering time/event/human waits, runtime replacement, reopen, dependency invalidation, and deterministic completion.
- The focused validation needed to prove: The case uses no active resource while waiting and produces one reproducible timeline.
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

1. Read `§§33.3, 34 Phase C` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] The case uses no active resource while waiting and produces one reproducible timeline.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)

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
