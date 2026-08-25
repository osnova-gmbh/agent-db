# C-048: Run and record the Phase C gate

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-041`](c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md)–[`C-047`](c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md)  
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§34 Phase C`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## gate_members

Every mandatory Phase C registry task below must complete before this gate can run:

* [`C-001`](c-001-implement-wait-condition-lifecycle-behavior-over-the-foundational-wait-c.md)
* [`C-002`](c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md)
* [`C-003`](c-003-implement-human-approval-wait-expiry-as-explicit-expiry-escalation-never.md)
* [`C-004`](c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md)
* [`C-005`](c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md)
* [`C-006`](c-006-create-durable-one-occurrence-timers.md)
* [`C-007`](c-007-implement-create-revise-disable-schedule-commands.md)
* [`C-008`](c-008-implement-create-cancel-timer-commands.md)
* [`C-009`](c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md)
* [`C-010`](c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md)
* [`C-011`](c-011-create-signal-types-and-immutable-signal-type-versions.md)
* [`C-012`](c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md)
* [`C-013`](c-013-implement-bounded-normalizers-for-constraint-permission-policy-provider.md)
* [`C-014`](c-014-implement-controller-routing-for-all-five-recoverability-classes.md)
* [`C-015`](c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md)
* [`C-016`](c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md)
* [`C-017`](c-017-implement-request-resolve-attention-commands.md)
* [`C-018`](c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md)
* [`C-019`](c-019-implement-record-decision-and-supersession.md)
* [`C-020`](c-020-create-object-backed-handoffs-with-source-destination-scope-evidence-man.md)
* [`C-021`](c-021-implement-create-accept-reject-expire-complete-handoff-commands.md)
* [`C-022`](c-022-create-object-backed-communications-with-channel-participants-external-i.md)
* [`C-023`](c-023-implement-record-communication-and-inbound-deduplication.md)
* [`C-024`](c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md)
* [`C-025`](c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md)
* [`C-026`](c-026-implement-request-revision-accept-and-reject-proposal-commands.md)
* [`C-027`](c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md)
* [`C-028`](c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md)
* [`C-029`](c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md)
* [`C-030`](c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md)
* [`C-031`](c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md)
* [`C-032`](c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md)
* [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md)
* [`C-034`](c-034-implement-state-machine-publication-and-deterministic-validation.md)
* [`C-035`](c-035-implement-the-generic-atomic-transition-command.md)
* [`C-036`](c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md)
* [`C-037`](c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md)
* [`C-038`](c-038-implement-create-checkpoint-with-current-attempt-fencing.md)
* [`C-039`](c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md)
* [`C-040`](c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md)
* [`C-041`](c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md)
* [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md)
* [`C-043`](c-043-test-email-webhook-upload-api-chat-and-schedule-ingress-convergence-on-o.md)
* [`C-044`](c-044-test-proposal-immutability-revision-competing-version-closure-and-superv.md)
* [`C-045`](c-045-test-policy-conflict-precedence-and-all-state-machine-transition-require.md)
* [`C-046`](c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md)
* [`C-047`](c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md)
* [`C-API-001`](c-api-001-implement-http-resource-v1-communications.md)
* [`C-CMD-001`](c-cmd-001-implement-database-command-ingest-signal.md)
* [`C-CMD-002`](c-cmd-002-implement-database-command-create-checkpoint.md)
* [`C-CMD-003`](c-cmd-003-implement-database-command-create-wait.md)
* [`C-CMD-004`](c-cmd-004-implement-database-command-satisfy-wait.md)
* [`C-CMD-005`](c-cmd-005-implement-database-command-cancel-wait.md)
* [`C-CMD-006`](c-cmd-006-implement-database-command-request-attention.md)
* [`C-CMD-007`](c-cmd-007-implement-database-command-resolve-attention.md)
* [`C-CMD-008`](c-cmd-008-implement-database-command-record-decision.md)
* [`C-CMD-009`](c-cmd-009-implement-database-command-create-handoff.md)
* [`C-CMD-010`](c-cmd-010-implement-database-command-accept-handoff.md)
* [`C-CMD-011`](c-cmd-011-implement-database-command-reject-handoff.md)
* [`C-CMD-012`](c-cmd-012-implement-database-command-create-proposal.md)
* [`C-CMD-013`](c-cmd-013-implement-database-command-revise-proposal.md)
* [`C-CMD-014`](c-cmd-014-implement-database-command-submit-proposal.md)
* [`C-CMD-015`](c-cmd-015-implement-database-command-request-proposal-revision.md)
* [`C-CMD-016`](c-cmd-016-implement-database-command-accept-proposal.md)
* [`C-CMD-017`](c-cmd-017-implement-database-command-reject-proposal.md)
* [`C-CMD-018`](c-cmd-018-implement-database-command-withdraw-proposal.md)
* [`C-CMD-019`](c-cmd-019-implement-database-command-record-communication.md)
* [`C-DB-001`](c-db-001-implement-canonical-schema-object-schedules-versioned-recurrence-definit.md)
* [`C-DB-002`](c-db-002-implement-canonical-schema-object-timers-durable-one-time-wakeups.md)
* [`C-DB-003`](c-db-003-implement-canonical-schema-object-communications-structured-inbound-outb.md)
* [`C-DB-004`](c-db-004-implement-canonical-schema-object-signal-types-versioned-normalization-c.md)
* [`C-DB-005`](c-db-005-implement-canonical-schema-object-signal-type-versions-versioned-normali.md)
* [`C-DB-006`](c-db-006-implement-canonical-schema-object-signals-structured-deterministic-feedb.md)
* [`C-DB-007`](c-db-007-implement-canonical-schema-object-attention-items-requests-for-judgment.md)
* [`C-DB-008`](c-db-008-implement-canonical-schema-object-decisions-immutable-governed-decisions.md)
* [`C-DB-009`](c-db-009-implement-canonical-schema-object-handoffs-responsibility-transfer.md)
* [`C-DB-010`](c-db-010-implement-canonical-schema-object-proposals-version-bound-multi-agent-ch.md)
* [`C-DB-011`](c-db-011-implement-canonical-schema-object-proposal-versions-version-bound-multi.md)
* [`C-DB-012`](c-db-012-implement-canonical-schema-object-proposal-operations-version-bound-mult.md)
* [`C-DB-013`](c-db-013-implement-canonical-schema-object-preferences-soft-versioned-guidance.md)
* [`C-DB-014`](c-db-014-implement-canonical-schema-object-preference-bindings-preference-scope.md)
* [`C-DB-015`](c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md)
* [`C-DB-016`](c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md)
* [`C-DB-017`](c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md)
* [`C-DB-018`](c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md)
* [`C-DB-019`](c-db-019-implement-canonical-schema-object-state-machines-lifecycle-definitions.md)
* [`C-DB-020`](c-db-020-implement-canonical-schema-object-state-machine-versions-lifecycle-defin.md)
* [`C-DB-021`](c-db-021-implement-canonical-schema-object-state-machine-states-states-per-immuta.md)
* [`C-DB-022`](c-db-022-implement-canonical-schema-object-state-machine-transitions-allowed-guar.md)
* [`C-DB-023`](c-db-023-implement-canonical-schema-object-state-machine-bindings-subject-lifecyc.md)
* [`C-DEC-015`](c-dec-015-guard-resolved-decision-15-state-machines-define-control-envelopes-not-a.md)
* [`C-FR-022`](c-fr-022-trace-and-prove-fr-022-resume-from-checkpoints-and-current-canonical-sta.md)
* [`C-FR-026`](c-fr-026-trace-and-prove-fr-026-store-structured-communications-waits-signals-dec.md)
* [`C-FR-028`](c-fr-028-trace-and-prove-fr-028-distinguish-preferences-from-enforceable-policies.md)
* [`C-FR-029`](c-fr-029-trace-and-prove-fr-029-enforce-versioned-state-machine-transitions.md)
* [`C-FR-030`](c-fr-030-trace-and-prove-fr-030-normalize-database-policy-tool-and-provider-feedb.md)
* [`C-NFR-004`](c-nfr-004-measure-and-prove-nfr-004-availability-no-long-running-case-requires-one.md)
* [`C-PRO-012`](c-pro-012-enforce-prohibition-12-agentdb-must-not-use-prompts-as-security-or-polic.md)
* [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)
* [`C-QA-002`](c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md)
* [`C-QA-003`](c-qa-003-verify-submitted-proposal-versions-and-operations-are-immutable-revision.md)

## Objective

Run and record the Phase C gate. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Run and record the Phase C gate.
- The focused validation needed to prove: No active resource during waits, stale-worker fencing on every command, and a reproducible timeline pass.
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

1. Read `§34 Phase C` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: No active resource during waits, stale-worker fencing on every command, and a reproducible timeline pass.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] No active resource during waits, stale-worker fencing on every command, and a reproducible timeline pass.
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
