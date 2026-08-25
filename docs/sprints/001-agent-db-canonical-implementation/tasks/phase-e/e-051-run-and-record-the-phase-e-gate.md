# E-051: Run and record the Phase E gate

**Phase:** E — Domain platform  
**Track:** E.4 Optional projections and Phase E verification  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-047`](e-047-test-typed-module-installation-catalog-physical-consistency-and-tenant-o.md)–[`E-050`](e-050-test-every-learning-state-event-edge-including-failed-experiment-and-pau.md)  
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§34 Phase E`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## gate_members

Every mandatory Phase E registry task below must complete before this gate can run:

* [`E-001`](e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md)
* [`E-002`](e-002-populate-and-govern-column-semantic-metadata-over-the-phase-a-catalog-fo.md)
* [`E-003`](e-003-expose-relationship-catalog-event-type-catalog-signal-type-catalog-polic.md)
* [`E-004`](e-004-implement-schema-introspection-plus-reviewed-semantic-annotation-refresh.md)
* [`E-005`](e-005-implement-one-bounded-versioned-catalog-bundle-artifact-for-tenant-works.md)
* [`E-006`](e-006-add-v1-catalog-and-v1-catalog-bundle-routes-with-bounded-authorization.md)
* [`E-007`](e-007-create-immutable-reference-sets-and-reference-values-with-validity-prove.md)
* [`E-008`](e-008-implement-module-registry-lifecycle-and-installation-metadata-over-the-p.md)
* [`E-009`](e-009-implement-module-signature-and-dependency-verification.md)
* [`E-010`](e-010-implement-idempotent-install-module.md)
* [`E-011`](e-011-implement-upgrade-module-with-tenant-module-lock-and-immutable-checksums.md)
* [`E-012`](e-012-implement-policy-safe-disable-module.md)
* [`E-013`](e-013-add-module-lint-rules-for-typed-columns-pks-natural-keys-fks-tenant-keys.md)
* [`E-014`](e-014-add-read-contract-lint-rules-for-authorization-scope-keyset-pagination-b.md)
* [`E-015`](e-015-add-historical-version-strategy-validation-for-every-context-addressable.md)
* [`E-016`](e-016-build-the-shared-identity-party-organization-foundation-module.md)
* [`E-017`](e-017-build-the-contact-and-address-module-on-the-shared-foundation.md)
* [`E-023`](e-023-build-one-complete-procurement-or-service-operations-case-module.md)
* [`E-024`](e-024-create-ingestion-sources-with-source-schema-version-identity-authorizati.md)
* [`E-025`](e-025-create-idempotent-import-batches-with-checksum-time-range-status-key-cou.md)
* [`E-026`](e-026-create-import-records-with-raw-artifact-payload-natural-key-source-event.md)
* [`E-027`](e-027-implement-record-intent-and-raw-evidence-ingestion-steps.md)
* [`E-028`](e-028-implement-validate-normalize-and-natural-identity-resolution-steps.md)
* [`E-029`](e-029-implement-typed-domain-command-application-plus-event-provenance-append.md)
* [`E-030`](e-030-implement-batch-source-accepted-rejected-duplicate-reconciliation-and-ra.md)
* [`E-031`](e-031-create-derived-datasets-with-definition-tenant-classification-retention.md)
* [`E-032`](e-032-create-dataset-builds-with-watermark-lineage-status-freshness-error-and.md)
* [`E-033`](e-033-implement-rebuildable-process-mining-projections-from-canonical-events-a.md)
* [`E-034`](e-034-implement-case-task-agent-action-evaluation-metrics-and-quality-anomaly.md)
* [`E-035`](e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md)
* [`E-036`](e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md)
* [`E-037`](e-037-implement-experiment-start-completion-failure-transitions.md)
* [`E-038`](e-038-implement-rollout-start-pause-resume-failure-and-completion-transitions.md)
* [`E-039`](e-039-add-v1-evals-v1-learnings-and-installed-module-routes.md)
* [`E-047`](e-047-test-typed-module-installation-catalog-physical-consistency-and-tenant-o.md)
* [`E-048`](e-048-test-ingestion-idempotency-quarantine-natural-key-mapping-provenance-and.md)
* [`E-049`](e-049-test-derived-data-rebuild-stale-marking-lineage-policy-and-no-write-isol.md)
* [`E-050`](e-050-test-every-learning-state-event-edge-including-failed-experiment-and-pau.md)
* [`E-API-001`](e-api-001-implement-http-resource-v1-evals.md)
* [`E-API-002`](e-api-002-implement-http-resource-v1-learnings.md)
* [`E-API-003`](e-api-003-implement-http-resource-v1-catalog.md)
* [`E-API-004`](e-api-004-implement-http-resource-v1-catalog-bundle.md)
* [`E-CMD-001`](e-cmd-001-implement-database-command-propose-learning.md)
* [`E-CMD-002`](e-cmd-002-implement-database-command-request-learning-review.md)
* [`E-CMD-003`](e-cmd-003-implement-database-command-accept-learning.md)
* [`E-CMD-004`](e-cmd-004-implement-database-command-reject-learning.md)
* [`E-CMD-005`](e-cmd-005-implement-database-command-supersede-learning.md)
* [`E-CMD-006`](e-cmd-006-implement-database-command-start-learning-experiment.md)
* [`E-CMD-007`](e-cmd-007-implement-database-command-complete-learning-experiment.md)
* [`E-CMD-008`](e-cmd-008-implement-database-command-start-learning-rollout.md)
* [`E-CMD-009`](e-cmd-009-implement-database-command-pause-learning-rollout.md)
* [`E-CMD-010`](e-cmd-010-implement-database-command-resume-learning-rollout.md)
* [`E-CMD-011`](e-cmd-011-implement-database-command-complete-learning-rollout.md)
* [`E-CMD-012`](e-cmd-012-implement-database-command-install-module.md)
* [`E-CMD-013`](e-cmd-013-implement-database-command-upgrade-module.md)
* [`E-CMD-014`](e-cmd-014-implement-database-command-disable-module.md)
* [`E-DB-001`](e-db-001-implement-canonical-schema-object-learnings-governed-improvement-proposa.md)
* [`E-DB-002`](e-db-002-implement-canonical-schema-object-reference-sets-versioned-controlled-vo.md)
* [`E-DB-003`](e-db-003-implement-canonical-schema-object-reference-values-versioned-controlled.md)
* [`E-DB-004`](e-db-004-implement-canonical-schema-object-ingestion-sources-authorized-source-co.md)
* [`E-DB-005`](e-db-005-implement-canonical-schema-object-import-batches-idempotent-ingestion-un.md)
* [`E-DB-006`](e-db-006-implement-canonical-schema-object-import-records-raw-to-canonical-reconc.md)
* [`E-DB-007`](e-db-007-implement-canonical-schema-object-derived-datasets-versioned-analytical.md)
* [`E-DB-008`](e-db-008-implement-canonical-schema-object-dataset-builds-watermark-lineage-and-r.md)
* [`E-DEC-007`](e-dec-007-guard-resolved-decision-7-typed-tenant-tables-own-business-state-the-obj.md)
* [`E-DEC-017`](e-dec-017-guard-resolved-decision-17-the-semantic-catalog-is-required.md)
* [`E-DEC-020`](e-dec-020-guard-resolved-decision-20-factory-is-a-specialized-module-or-api-peer-n.md)
* [`E-DEC-021`](e-dec-021-guard-resolved-decision-21-tenant-isolation-profiles-are-shared-cluster.md)
* [`E-FR-034`](e-fr-034-trace-and-prove-fr-034-maintain-an-agent-readable-semantic-schema-column.md)
* [`E-FR-035`](e-fr-035-trace-and-prove-fr-035-install-signed-versioned-tenant-modules.md)
* [`E-FR-038`](e-fr-038-trace-and-prove-fr-038-import-raw-data-idempotently-with-quarantine-and.md)
* [`E-FR-039`](e-fr-039-trace-and-prove-fr-039-build-derived-analytics-without-write-authority-o.md)
* [`E-FR-040`](e-fr-040-trace-and-prove-fr-040-evaluate-complete-cases-and-preserve-versioned-ev.md)
* [`E-FR-041`](e-fr-041-trace-and-prove-fr-041-store-learnings-as-governed-proposals-never-silen.md)
* [`E-PRO-018`](e-pro-018-enforce-prohibition-18-agentdb-must-not-silently-apply-learnings-or-sche.md)
* [`E-QA-001`](e-qa-001-verify-every-learning-command-follows-the-specified-state-event-matrix-i.md)

## Objective

Run and record the Phase E gate. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Run and record the Phase E gate.
- The focused validation needed to prove: Typed object module, catalog consistency, raw-data reconciliation, and derived-data isolation pass.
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

1. Read `§34 Phase E` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Typed object module, catalog consistency, raw-data reconciliation, and derived-data isolation pass.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Typed object module, catalog consistency, raw-data reconciliation, and derived-data isolation pass.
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
