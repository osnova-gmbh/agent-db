# D-064: Run and record the Phase D gate

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-052`](d-052-test-immutable-event-attribution-relationship-mutation-denial-and-correc.md)–[`D-057`](d-057-test-complete-case-evaluation-using-the-golden-case-including-required-e.md), [`D-063`](d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md)  
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§34 Phase D`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## gate_members

Every mandatory Phase D registry task below must complete before this gate can run:

* [`D-001`](d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md)
* [`D-002`](d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md)
* [`D-003`](d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md)
* [`D-004`](d-004-create-artifact-links-to-all-canonical-target-types.md)
* [`D-005`](d-005-implement-bounded-artifact-upload-finalize-download-commands.md)
* [`D-006`](d-006-implement-legal-hold-and-retention-overlays-without-rewriting-hashed-eve.md)
* [`D-007`](d-007-add-artifact-object-store-version-hash-reconciliation.md)
* [`D-008`](d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md)
* [`D-009`](d-009-create-typed-context-links-to-objects-cases-tasks-artifacts-principals-p.md)
* [`D-010`](d-010-create-stable-context-policies-and-immutable-context-policy-versions.md)
* [`D-011`](d-011-create-context-policy-bindings-with-exact-scope-rank-priority-validity-p.md)
* [`D-012`](d-012-implement-primary-binding-resolution-in-the-canonical-thirteen-rank-orde.md)
* [`D-013`](d-013-implement-mandatory-overlay-composition.md)
* [`D-014`](d-014-create-immutable-context-manifests-and-ordered-context-manifest-items.md)
* [`D-015`](d-015-implement-create-context-manifest-with-authorization-selection-ranking-b.md)
* [`D-016`](d-016-implement-live-reference-reauthorization-before-compilation-and-trust-bo.md)
* [`D-017`](d-017-create-immutable-compiled-context-snapshots-with-rendered-artifact-hash.md)
* [`D-018`](d-018-implement-record-compiled-context.md)
* [`D-019`](d-019-implement-canonical-context-precedence-for-current-mode.md)
* [`D-020`](d-020-implement-historical-and-hybrid-context-modes-with-explicit-labels.md)
* [`D-021`](d-021-add-module-historical-strategy-registration-and-historical-version-unava.md)
* [`D-022`](d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md)
* [`D-023`](d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md)
* [`D-024`](d-024-create-immutable-one-per-action-action-intents.md)
* [`D-025`](d-025-enforce-provider-account-operation-idempotency-effect-uniqueness-across.md)
* [`D-026`](d-026-create-one-action-provider-operations-row-per-action-with-stable-preallo.md)
* [`D-027`](d-027-create-fenced-action-attempts-for-dispatch-and-reconciliation.md)
* [`D-028`](d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md)
* [`D-029`](d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md)
* [`D-030`](d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md)
* [`D-031`](d-031-implement-provider-dispatch-through-exact-tool-account-binding-and-artif.md)
* [`D-032`](d-032-implement-record-action-result-for-success-and-proved-failure.md)
* [`D-033`](d-033-implement-mark-action-unknown-after-possible-dispatch.md)
* [`D-034`](d-034-implement-begin-action-reconciliation-with-its-own-fenced-attempt.md)
* [`D-035`](d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md)
* [`D-036`](d-036-implement-retry-after-proved-not-applied-using-a-new-attempt-and-the-sam.md)
* [`D-037`](d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md)
* [`D-038`](d-038-implement-deterministic-callback-versus-reconciliation-precedence.md)
* [`D-039`](d-039-implement-cancel-action-for-pre-dispatch-states-only.md)
* [`D-040`](d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md)
* [`D-041`](d-041-implement-compensation-supersession-and-original-action-projection-trans.md)
* [`D-042`](d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md)
* [`D-043`](d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md)
* [`D-044`](d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md)
* [`D-045`](d-045-implement-record-evaluation-at-component-task-workflow-and-complete-case.md)
* [`D-046`](d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md)
* [`D-047`](d-047-select-and-record-the-first-production-domain-module-then-seed-its-golde.md)
* [`D-048`](d-048-create-integrity-anchors-with-scope-range-encoding-root-signer-key-signa.md)
* [`D-049`](d-049-implement-periodic-case-execution-and-tenant-audit-stream-anchoring.md)
* [`D-050`](d-050-implement-stream-hash-anchor-verification-commands.md)
* [`D-051`](d-051-implement-bounded-audited-retention-deletion-with-legal-hold-checks-tomb.md)
* [`D-052`](d-052-test-immutable-event-attribution-relationship-mutation-denial-and-correc.md)
* [`D-053`](d-053-test-concurrent-case-execution-ordering-canonical-encoding-multi-stream.md)
* [`D-054`](d-054-test-trace-retrieval-for-exact-agent-model-tool-policy-context-evidence.md)
* [`D-055`](d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md)
* [`D-056`](d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md)
* [`D-057`](d-057-test-complete-case-evaluation-using-the-golden-case-including-required-e.md)
* [`D-058`](d-058-implement-authorized-historical-queries-by-event-sequence-or-time-withou.md)
* [`D-059`](d-059-implement-a-versioned-deterministic-case-projection-reducer-that-writes.md)
* [`D-060`](d-060-implement-controlled-candidate-versus-live-comparison-and-coordinator-on.md)
* [`D-061`](d-061-implement-decision-replay-against-recorded-inputs-as-a-new-experiment-ev.md)
* [`D-062`](d-062-test-historical-query-projection-rebuild-decision-replay-and-execution-r.md)
* [`D-063`](d-063-register-action-artifact-evaluation-evidence-and-context-completion-canc.md)
* [`D-API-001`](d-api-001-implement-http-resource-v1-context-items.md)
* [`D-API-002`](d-api-002-implement-http-resource-v1-artifacts.md)
* [`D-API-003`](d-api-003-implement-http-resource-v1-actions.md)
* [`D-CMD-001`](d-cmd-001-implement-database-command-create-context-manifest.md)
* [`D-CMD-002`](d-cmd-002-implement-database-command-record-compiled-context.md)
* [`D-CMD-003`](d-cmd-003-implement-database-command-prepare-action.md)
* [`D-CMD-004`](d-cmd-004-implement-database-command-approve-action.md)
* [`D-CMD-005`](d-cmd-005-implement-database-command-reject-action.md)
* [`D-CMD-006`](d-cmd-006-implement-database-command-begin-action-attempt.md)
* [`D-CMD-007`](d-cmd-007-implement-database-command-record-action-result.md)
* [`D-CMD-008`](d-cmd-008-implement-database-command-mark-action-unknown.md)
* [`D-CMD-009`](d-cmd-009-implement-database-command-begin-action-reconciliation.md)
* [`D-CMD-010`](d-cmd-010-implement-database-command-reconcile-action.md)
* [`D-CMD-011`](d-cmd-011-implement-database-command-cancel-action.md)
* [`D-CMD-012`](d-cmd-012-implement-database-command-prepare-compensation.md)
* [`D-CMD-013`](d-cmd-013-implement-database-command-record-evaluation.md)
* [`D-DB-001`](d-db-001-implement-canonical-schema-object-integrity-anchors-external-hash-chain.md)
* [`D-DB-002`](d-db-002-implement-canonical-schema-object-context-items-durable-versioned-contex.md)
* [`D-DB-003`](d-db-003-implement-canonical-schema-object-context-links-typed-context-relationsh.md)
* [`D-DB-004`](d-db-004-implement-canonical-schema-object-context-policies-versioned-selection-r.md)
* [`D-DB-005`](d-db-005-implement-canonical-schema-object-context-policy-versions-versioned-sele.md)
* [`D-DB-006`](d-db-006-implement-canonical-schema-object-context-policy-bindings-scoped-primary.md)
* [`D-DB-007`](d-db-007-implement-canonical-schema-object-context-manifests-immutable-authorized.md)
* [`D-DB-008`](d-db-008-implement-canonical-schema-object-context-manifest-items-ordered-exact-i.md)
* [`D-DB-009`](d-db-009-implement-canonical-schema-object-compiled-context-snapshots-exact-rende.md)
* [`D-DB-010`](d-db-010-implement-canonical-schema-object-artifacts-immutable-external-content-m.md)
* [`D-DB-011`](d-db-011-implement-canonical-schema-object-artifact-links-evidence-relationships.md)
* [`D-DB-012`](d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md)
* [`D-DB-013`](d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md)
* [`D-DB-014`](d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md)
* [`D-DB-015`](d-db-015-implement-canonical-schema-object-action-provider-operations-stable-exte.md)
* [`D-DB-016`](d-db-016-implement-canonical-schema-object-action-attempts-provider-dispatch-reco.md)
* [`D-DEC-013`](d-dec-013-guard-resolved-decision-13-external-actions-use-intent-unknown-reconcili.md)
* [`D-DEC-014`](d-dec-014-guard-resolved-decision-14-preferences-are-soft-context-policies-invaria.md)
* [`D-DEC-018`](d-dec-018-guard-resolved-decision-18-opentelemetry-phoenix-is-not-canonical-truth.md)
* [`D-FR-010`](d-fr-010-trace-and-prove-fr-010-append-an-immutable-event-with-actor-time-schema.md)
* [`D-FR-011`](d-fr-011-trace-and-prove-fr-011-attribute-one-event-to-multiple-objects.md)
* [`D-FR-012`](d-fr-012-trace-and-prove-fr-012-allocate-authoritative-per-case-and-per-execution.md)
* [`D-FR-013`](d-fr-013-trace-and-prove-fr-013-preserve-immutable-model-tool-action-context-evid.md)
* [`D-FR-014`](d-fr-014-trace-and-prove-fr-014-correct-historical-facts-only-through-superseding.md)
* [`D-FR-015`](d-fr-015-trace-and-prove-fr-015-verify-anchored-stream-integrity.md)
* [`D-FR-023`](d-fr-023-trace-and-prove-fr-023-store-provenance-aware-context-items-and-links.md)
* [`D-FR-024`](d-fr-024-trace-and-prove-fr-024-compile-an-authorized-budgeted-immutable-context.md)
* [`D-FR-025`](d-fr-025-trace-and-prove-fr-025-record-the-exact-rendered-input-and-hash.md)
* [`D-FR-027`](d-fr-027-trace-and-prove-fr-027-enforce-classification-and-case-object-access-dur.md)
* [`D-FR-031`](d-fr-031-trace-and-prove-fr-031-persist-external-action-intent-before-provider-di.md)
* [`D-FR-032`](d-fr-032-trace-and-prove-fr-032-represent-unknown-reconciliation-and-compensation.md)
* [`D-FR-033`](d-fr-033-trace-and-prove-fr-033-keep-secrets-outside-ordinary-database-strings-an.md)
* [`D-NFR-003`](d-nfr-003-measure-and-prove-nfr-003-integrity-constraints-hashes-idempotency-fenci.md)
* [`D-NFR-006`](d-nfr-006-measure-and-prove-nfr-006-reproducibility-agent-model-tool-policy-schema.md)
* [`D-NFR-007`](d-nfr-007-measure-and-prove-nfr-007-explainability-accepted-outcomes-can-be-traced.md)
* [`D-PRO-014`](d-pro-014-enforce-prohibition-14-agentdb-must-not-expose-provider-secrets-in-datab.md)
* [`D-PRO-015`](d-pro-015-enforce-prohibition-15-agentdb-must-not-treat-telemetry-or-vendor-queue.md)
* [`D-QA-001`](d-qa-001-verify-attempts-to-update-delete-immutable-records-fail-under-every-runt.md)
* [`D-QA-002`](d-qa-002-verify-attempts-to-mutate-event-attribution-or-relationship-assertions-f.md)
* [`D-QA-003`](d-qa-003-verify-removing-a-correction-assertion-or-attribution-head-mismatch-is-d.md)
* [`D-QA-004`](d-qa-004-verify-multi-object-event-attribution-is-queryable.md)
* [`D-QA-005`](d-qa-005-verify-per-case-and-per-execution-ordering-survives-concurrent-writers-a.md)
* [`D-QA-006`](d-qa-006-verify-one-event-cannot-occupy-two-positions-in-the-same-stream-attribut.md)
* [`D-QA-007`](d-qa-007-verify-corrections-append-rather-than-mutate.md)
* [`D-QA-008`](d-qa-008-verify-stream-hash-verification-detects-mutation-when-checked-against-a.md)
* [`D-QA-009`](d-qa-009-verify-trace-retrieval-identifies-exact-agent-model-tool-policy-context.md)
* [`D-QA-010`](d-qa-010-verify-no-provider-call-occurs-before-committed-intent.md)
* [`D-QA-011`](d-qa-011-verify-two-principals-cannot-prepare-the-same-provider-account-operation.md)
* [`D-QA-012`](d-qa-012-verify-approval-and-separation-of-duty-block-dispatch.md)
* [`D-QA-013`](d-qa-013-verify-timeout-after-possible-dispatch-becomes-unknown.md)
* [`D-QA-014`](d-qa-014-verify-non-idempotent-retry-is-blocked-until-reconciliation.md)
* [`D-QA-015`](d-qa-015-verify-a-not-applied-reconciliation-may-authorize-one-new-fenced-attempt.md)
* [`D-QA-016`](d-qa-016-verify-a-stale-action-attempt-token-cannot-record-provider-result-or-rec.md)
* [`D-QA-017`](d-qa-017-verify-provider-operation-intent-action-and-attempt-action-mismatches-ar.md)
* [`D-QA-018`](d-qa-018-verify-provider-callbacks-resolve-exactly-one-uniquely-constrained-provi.md)
* [`D-QA-019`](d-qa-019-verify-a-delayed-provider-callback-racing-a-current-reconciliation-attem.md)
* [`D-QA-020`](d-qa-020-verify-case-cancellation-never-labels-a-possibly-dispatched-effect-cance.md)
* [`D-QA-021`](d-qa-021-verify-expired-human-approval-never-transitions-an-action-case-as-approv.md)
* [`D-QA-022`](d-qa-022-verify-compensation-is-a-new-authorized-action-with-its-own-evidence.md)
* [`D-QA-023`](d-qa-023-verify-at-most-one-nonterminal-compensation-targets-an-original-action-a.md)
* [`D-QA-024`](d-qa-024-verify-context-selection-respects-access-classification-precedence-and-b.md)
* [`D-QA-025`](d-qa-025-verify-equal-ranked-conflicting-primary-context-bindings-fail-closed-man.md)
* [`D-QA-026`](d-qa-026-verify-manifest-item-versions-and-compiled-input-hash-are-reproducible.md)
* [`D-QA-027`](d-qa-027-verify-historical-and-current-context-are-visibly-distinct.md)
* [`D-QA-028`](d-qa-028-verify-historical-compilation-pins-exact-resource-versions-and-fails-whe.md)
* [`D-QA-029`](d-qa-029-verify-summary-hypothesis-cannot-overwrite-canonical-state.md)
* [`D-QA-030`](d-qa-030-verify-large-data-is-passed-by-authorized-reference-not-bulk-prompt-embe.md)

## Objective

Run and record the Phase D gate. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Run and record the Phase D gate.
- The focused validation needed to prove: Ambiguous-provider, compensation, context reproduction, and complete-case evaluation scenarios pass.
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

1. Read `§34 Phase D` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Ambiguous-provider, compensation, context reproduction, and complete-case evaluation scenarios pass.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Ambiguous-provider, compensation, context reproduction, and complete-case evaluation scenarios pass.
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
