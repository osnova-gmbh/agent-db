# B-083: Run and record the Phase B gate

**Phase:** B — Cases and shared work  
**Track:** B.4 Phase B verification  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-079`](b-079-implement-authorized-queue-watermark-read-update-queries-and-v1-queue-wa.md), [`B-082`](b-082-implement-stale-attempt-expiry-replacement-claiming-and-monotonic-fencin.md)  
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§34 Phase B`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## gate_members

Every mandatory Phase B registry task below must complete before this gate can run:

* [`B-001`](b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md)
* [`B-002`](b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md)
* [`B-003`](b-003-add-protected-case-subtype-constraints-and-one-transaction-object-case-r.md)
* [`B-004`](b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md)
* [`B-005`](b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md)
* [`B-006`](b-006-implement-atomic-create-case-including-object-projection-initial-state-c.md)
* [`B-007`](b-007-implement-the-canonical-case-status-transition-matrix-with-expected-vers.md)
* [`B-008`](b-008-implement-case-cancellation-core-semantics-for-dispatch-and-active-work.md)
* [`B-009`](b-009-implement-deterministic-evaluate-case-completion-with-current-task-owner.md)
* [`B-010`](b-010-implement-explicit-case-completion-through-the-completion-policy.md)
* [`B-011`](b-011-implement-authorized-reopen-case.md)
* [`B-012`](b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md)
* [`B-013`](b-013-enforce-exactly-one-active-owner-unless-the-pinned-case-type-policy-allo.md)
* [`B-014`](b-014-implement-atomic-owner-transfer-under-the-case-lock.md)
* [`B-015`](b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md)
* [`B-016`](b-016-implement-add-remove-participant-commands-with-role-capability-policy-an.md)
* [`B-017`](b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md)
* [`B-018`](b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md)
* [`B-019`](b-019-create-object-backed-tasks-with-parent-status-contract-state-machine-pri.md)
* [`B-020`](b-020-create-temporal-task-assignments-for-principal-agent-team-and-capability.md)
* [`B-021`](b-021-enforce-singular-accountable-assignment-unless-the-task-kind-contract-en.md)
* [`B-022`](b-022-implement-assign-accept-release-and-atomic-accountable-transfer-commands.md)
* [`B-023`](b-023-create-typed-task-dependencies-with-deterministic-conditions-and-creatio.md)
* [`B-024`](b-024-implement-cycle-detection-under-a-case-advisory-lock.md)
* [`B-025`](b-025-implement-explicit-policy-gated-cross-case-dependencies-with-deadlock-sa.md)
* [`B-026`](b-026-implement-create-task-add-task-dependency-and-transition-task.md)
* [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md)
* [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md)
* [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md)
* [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md)
* [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md)
* [`B-033`](b-033-create-ordered-execution-steps.md)
* [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md)
* [`B-035`](b-035-create-normalized-tool-calls-with-exact-tool-version-grant-and-artifact.md)
* [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md)
* [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md)
* [`B-038`](b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md)
* [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md)
* [`B-040`](b-040-apply-the-pinned-queue-migration-with-agentdb-queue-migrator-only.md)
* [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md)
* [`B-042`](b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md)
* [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md)
* [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md)
* [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md)
* [`B-046`](b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md)
* [`B-047`](b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md)
* [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md)
* [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md)
* [`B-050`](b-050-implement-pre-attempt-dispositions-for-already-settled-cancelled-dead-an.md)
* [`B-051`](b-051-implement-quarantine-for-missing-malformed-stale-or-tenant-mismatched-di.md)
* [`B-052`](b-052-implement-claimant-specific-denial-with-safe-release-or-one-committed-de.md)
* [`B-053`](b-053-implement-exhausted-attempt-disposition-to-dead-plus-attention.md)
* [`B-054`](b-054-implement-transient-core-failure-disposition-with-no-attempt-creation.md)
* [`B-055`](b-055-make-replacement-dispatch-old-job-completion-idempotent-across-every-cra.md)
* [`B-056`](b-056-implement-heartbeat-attempt-with-transport-touch-followed-by-locked-doma.md)
* [`B-057`](b-057-implement-queue-core-lease-divergence-detection-and-reconciliation.md)
* [`B-058`](b-058-implement-park-attempt-semantic-transaction-with-checkpoint-reference-wa.md)
* [`B-059`](b-059-implement-parked-job-redelivery-as-already-parked.md)
* [`B-060`](b-060-implement-complete-attempt-and-fail-attempt-semantic-settlement.md)
* [`B-061`](b-061-implement-settled-job-redelivery-as-already-settled.md)
* [`B-062`](b-062-implement-cancel-work-with-projection-attempt-dispatch-and-case-policy-b.md)
* [`B-063`](b-063-implement-dead-letter-inspection-and-attention-creation.md)
* [`B-064`](b-064-implement-policy-authorized-redrive-using-a-new-semantic-dispatch-and-st.md)
* [`B-065`](b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md)
* [`B-066`](b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md)
* [`B-067`](b-067-implement-the-python-runtime-adapter-for-claim-execution-recording-heart.md)
* [`B-068`](b-068-test-case-object-identity-and-wrong-subtype-type-class-storage-rejection.md)
* [`B-069`](b-069-test-multi-object-case-relationships-and-normalized-authoritative-scope.md)
* [`B-070`](b-070-test-concurrent-case-commands-state-version-event-order-and-projection-a.md)
* [`B-071`](b-071-test-task-execution-success-completion-requirements-cancellation-and-reo.md)
* [`B-072`](b-072-test-singular-plural-owner-and-accountable-overlap-policies.md)
* [`B-073`](b-073-test-concurrent-claims-and-cross-tenant-queue-isolation-starvation-resis.md)
* [`B-074`](b-074-test-every-deterministic-post-fetch-disposition-without-attempt-creation.md)
* [`B-075`](b-075-test-replacement-heartbeat-park-and-settlement-crash-boundaries.md)
* [`B-076`](b-076-test-expired-coordinator-claim-missing-duplicate-job-reconciliation-dead.md)
* [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md)
* [`B-078`](b-078-create-queue-watermarks-as-tenant-scoped-optimistic-cursors-with-stable.md)
* [`B-079`](b-079-implement-authorized-queue-watermark-read-update-queries-and-v1-queue-wa.md)
* [`B-080`](b-080-create-the-foundational-wait-conditions-schema-required-for-atomic-park.md)
* [`B-081`](b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md)
* [`B-082`](b-082-implement-stale-attempt-expiry-replacement-claiming-and-monotonic-fencin.md)
* [`B-API-001`](b-api-001-implement-http-resource-v1-cases.md)
* [`B-API-002`](b-api-002-implement-http-resource-v1-tasks.md)
* [`B-API-003`](b-api-003-implement-http-resource-v1-executions.md)
* [`B-API-004`](b-api-004-implement-http-resource-v1-queue-items.md)
* [`B-CMD-001`](b-cmd-001-implement-database-command-create-case.md)
* [`B-CMD-002`](b-cmd-002-implement-database-command-transition-case.md)
* [`B-CMD-003`](b-cmd-003-implement-database-command-reopen-case.md)
* [`B-CMD-004`](b-cmd-004-implement-database-command-evaluate-case-completion.md)
* [`B-CMD-005`](b-cmd-005-implement-database-command-add-case-participant.md)
* [`B-CMD-006`](b-cmd-006-implement-database-command-remove-case-participant.md)
* [`B-CMD-007`](b-cmd-007-implement-database-command-get-case.md)
* [`B-CMD-008`](b-cmd-008-implement-database-command-create-task.md)
* [`B-CMD-009`](b-cmd-009-implement-database-command-add-task-dependency.md)
* [`B-CMD-010`](b-cmd-010-implement-database-command-transition-task.md)
* [`B-CMD-011`](b-cmd-011-implement-database-command-assign-task.md)
* [`B-CMD-012`](b-cmd-012-implement-database-command-accept-task-assignment.md)
* [`B-CMD-013`](b-cmd-013-implement-database-command-release-task-assignment.md)
* [`B-CMD-014`](b-cmd-014-implement-database-command-create-work-item.md)
* [`B-CMD-015`](b-cmd-015-implement-database-command-dispatch-work.md)
* [`B-CMD-016`](b-cmd-016-implement-database-command-claim-work.md)
* [`B-CMD-017`](b-cmd-017-implement-database-command-heartbeat-attempt.md)
* [`B-CMD-018`](b-cmd-018-implement-database-command-park-attempt.md)
* [`B-CMD-019`](b-cmd-019-implement-database-command-complete-attempt.md)
* [`B-CMD-020`](b-cmd-020-implement-database-command-fail-attempt.md)
* [`B-CMD-021`](b-cmd-021-implement-database-command-cancel-work.md)
* [`B-CMD-022`](b-cmd-022-implement-database-command-inspect-dead-letters.md)
* [`B-CMD-023`](b-cmd-023-implement-database-command-authorize-redrive.md)
* [`B-CMD-024`](b-cmd-024-implement-database-command-create-schedule.md)
* [`B-CMD-025`](b-cmd-025-implement-database-command-revise-schedule.md)
* [`B-CMD-026`](b-cmd-026-implement-database-command-disable-schedule.md)
* [`B-CMD-027`](b-cmd-027-implement-database-command-create-timer.md)
* [`B-CMD-028`](b-cmd-028-implement-database-command-cancel-timer.md)
* [`B-CMD-029`](b-cmd-029-implement-database-command-start-execution.md)
* [`B-CMD-030`](b-cmd-030-implement-database-command-record-execution-step.md)
* [`B-CMD-031`](b-cmd-031-implement-database-command-finish-execution.md)
* [`B-CMD-032`](b-cmd-032-implement-database-command-record-model-call.md)
* [`B-CMD-033`](b-cmd-033-implement-database-command-record-tool-call.md)
* [`B-DB-001`](b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md)
* [`B-DB-002`](b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md)
* [`B-DB-003`](b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md)
* [`B-DB-004`](b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md)
* [`B-DB-005`](b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md)
* [`B-DB-006`](b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md)
* [`B-DB-007`](b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md)
* [`B-DB-008`](b-db-008-implement-canonical-schema-object-execution-event-stream-authoritative-p.md)
* [`B-DB-009`](b-db-009-implement-canonical-schema-object-execution-steps-queryable-ordered-exec.md)
* [`B-DB-010`](b-db-010-implement-canonical-schema-object-model-calls-normalized-model-call-proj.md)
* [`B-DB-011`](b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md)
* [`B-DB-012`](b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md)
* [`B-DB-013`](b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md)
* [`B-DB-014`](b-db-014-implement-canonical-schema-object-task-dependencies-typed-dependency-gra.md)
* [`B-DB-015`](b-db-015-implement-canonical-schema-object-work-items-semantic-dispatchable-work.md)
* [`B-DB-016`](b-db-016-implement-canonical-schema-object-queue-dispatches-vendor-transport-mapp.md)
* [`B-DB-017`](b-db-017-implement-canonical-schema-object-work-attempts-fenced-claimed-efforts.md)
* [`B-DB-018`](b-db-018-implement-canonical-schema-object-executions-agent-loop-run-projection.md)
* [`B-DB-020`](b-db-020-implement-canonical-schema-object-checkpoints-immutable-resumable-state.md)
* [`B-DB-021`](b-db-021-implement-canonical-schema-object-queue-watermarks-tenant-scoped-optimis.md)
* [`B-DB-022`](b-db-022-implement-canonical-schema-object-wait-conditions-durable-waits.md)
* [`B-DEC-006`](b-dec-006-guard-resolved-decision-6-every-case-is-a-business-object.md)
* [`B-DEC-008`](b-dec-008-guard-resolved-decision-8-events-use-one-immutable-envelope-multi-object.md)
* [`B-DEC-010`](b-dec-010-guard-resolved-decision-10-pg-boss-is-transport-only-and-is-exactly-pinn.md)
* [`B-DEC-011`](b-dec-011-guard-resolved-decision-11-work-item-dispatch-attempt-execution-session.md)
* [`B-DEC-012`](b-dec-012-guard-resolved-decision-12-worker-mutations-require-fencing.md)
* [`B-FR-006`](b-fr-006-trace-and-prove-fr-006-represent-every-case-as-a-business-object.md)
* [`B-FR-007`](b-fr-007-trace-and-prove-fr-007-relate-a-case-to-multiple-typed-business-objects.md)
* [`B-FR-008`](b-fr-008-trace-and-prove-fr-008-store-current-case-projection-immutable-state-ver.md)
* [`B-FR-009`](b-fr-009-trace-and-prove-fr-009-support-explicit-case-completion-cancellation-and.md)
* [`B-FR-016`](b-fr-016-trace-and-prove-fr-016-create-tasks-and-cycle-free-dependencies.md)
* [`B-FR-017`](b-fr-017-trace-and-prove-fr-017-separate-work-dispatch-attempt-and-execution-iden.md)
* [`B-FR-018`](b-fr-018-trace-and-prove-fr-018-claim-work-atomically-with-a-unique-attempt-token.md)
* [`B-FR-019`](b-fr-019-trace-and-prove-fr-019-reject-every-stale-worker-originated-mutation.md)
* [`B-FR-020`](b-fr-020-trace-and-prove-fr-020-park-work-without-retaining-a-worker-or-active-le.md)
* [`B-FR-021`](b-fr-021-trace-and-prove-fr-021-retry-and-dead-letter-transport-without-making-qu.md)
* [`B-PRO-001`](b-pro-001-enforce-prohibition-1-agentdb-must-not-collapse-a-case-into-one-executio.md)
* [`B-PRO-013`](b-pro-013-enforce-prohibition-13-agentdb-must-not-let-a-stale-worker-mutate-throug.md)
* [`B-PRO-019`](b-pro-019-enforce-prohibition-19-agentdb-must-not-equate-a-user-facing-case-with-a.md)
* [`B-QA-001`](b-qa-001-verify-a-case-and-typed-domain-object-share-stable-object-identity-witho.md)
* [`B-QA-002`](b-qa-002-verify-a-subtype-row-with-the-wrong-object-type-class-storage-target-is.md)
* [`B-QA-003`](b-qa-003-verify-one-case-links-to-multiple-customers-orders-invoices-and-one-obje.md)
* [`B-QA-004`](b-qa-004-verify-scope-owner-assignment-reads-have-one-normalized-authoritative-so.md)
* [`B-QA-005`](b-qa-005-verify-concurrent-case-commands-produce-one-winner-and-a-structured-conf.md)
* [`B-QA-006`](b-qa-006-verify-event-order-and-state-version-remain-atomic-with-projection-updat.md)
* [`B-QA-007`](b-qa-007-verify-task-or-execution-success-does-not-close-a-case.md)
* [`B-QA-008`](b-qa-008-verify-owner-accountable-overlap-is-rejected-when-the-active-case-task-c.md)
* [`B-QA-009`](b-qa-009-verify-completion-fails-until-every-deterministic-requirement-passes.md)
* [`B-QA-010`](b-qa-010-verify-reopen-preserves-and-supersedes-prior-outcome.md)
* [`B-QA-011`](b-qa-011-verify-concurrent-claim-returns-one-current-attempt.md)
* [`B-QA-012`](b-qa-012-verify-tenant-a-cannot-fetch-infer-delay-dead-letter-or-starve-tenant-b.md)
* [`B-QA-013`](b-qa-013-verify-every-deterministic-post-fetch-rejection-reaches-its-specified-co.md)
* [`B-QA-014`](b-qa-014-verify-crash-at-every-replacement-dispatch-old-job-completion-boundary-l.md)
* [`B-QA-015`](b-qa-015-verify-an-expired-worker-is-fenced-from-every-command-not-only-settlemen.md)
* [`B-QA-016`](b-qa-016-verify-heartbeat-never-revives-a-replaced-attempt.md)
* [`B-QA-017`](b-qa-017-verify-queue-core-heartbeat-and-settlement-interruption-converges-throug.md)
* [`B-QA-018`](b-qa-018-verify-crash-between-semantic-park-and-transport-completion-redelivers-a.md)
* [`B-QA-019`](b-qa-019-verify-an-expired-coordinator-claim-cannot-acknowledge-a-newer-outbox-ti.md)
* [`B-QA-020`](b-qa-020-verify-crash-at-every-dispatch-outbox-action-boundary-preserves-durable.md)
* [`B-QA-021`](b-qa-021-verify-missing-duplicate-vendor-jobs-reconcile-to-semantic-dispatch-stat.md)
* [`B-QA-022`](b-qa-022-verify-dead-letter-creates-attention-and-does-not-silently-fail-a-case.md)
* [`B-QA-023`](b-qa-023-verify-restart-of-every-service-reconstructs-the-complete-timeline.md)

## Objective

Run and record the Phase B gate. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Run and record the Phase B gate.
- The focused validation needed to prove: Concurrent/crash suite and a complete case/work/execution path pass.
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

1. Read `§34 Phase B` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Concurrent/crash suite and a complete case/work/execution path pass.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Concurrent/crash suite and a complete case/work/execution path pass.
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
