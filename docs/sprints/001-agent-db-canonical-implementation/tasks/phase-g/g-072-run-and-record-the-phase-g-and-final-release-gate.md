# G-072: Run and record the Phase G and final release gate

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-034`](g-034-verify-both-supported-factory-integration-profiles-against-the-same-cano.md), [`G-057`](g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md)–[`G-071`](g-071-benchmark-integrity-anchor-cadence-independently-from-event-partitioning.md)  
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§34 Phase G`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## gate_members

Every mandatory Phase G registry task below must complete before this gate can run:

* [`G-001`](g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)
* [`G-002`](g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md)
* [`G-003`](g-003-implement-legacy-context-as-immutable-request-metadata-without-using-it.md)
* [`G-004`](g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md)
* [`G-005`](g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md)
* [`G-006`](g-006-retain-exact-legacy-kernel-routes-through-canonical-commands-queries.md)
* [`G-007`](g-007-map-legacy-logical-queue-name-to-authorized-internal-routing.md)
* [`G-008`](g-008-implement-hosted-ai-org-compatibility-facades-for-auth-shape-translation.md)
* [`G-009`](g-009-implement-constrained-legacy-check-batch-find-or-create-claim-release-co.md)
* [`G-010`](g-010-publish-support-horizons-replacements-release-notes-and-deprecation-tele.md)
* [`G-011`](g-011-refuse-to-advertise-old-non-token-queue-clients-as-safe-for-concurrent-w.md)
* [`G-012`](g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md)
* [`G-013`](g-013-create-migration-cutovers-with-tenant-resource-family-source-target-auth.md)
* [`G-014`](g-014-implement-hosted-signed-short-lived-identity-assertion-verification-and.md)
* [`G-015`](g-015-implement-atomic-source-outbox-lifecycle-synchronization-with-stable-ids.md)
* [`G-016`](g-016-implement-explicit-higher-revision-hosted-identity-restore.md)
* [`G-017`](g-017-build-repeatable-legacy-case-backfill-with-default-workspace-provisionin.md)
* [`G-018`](g-018-map-justified-processed-agents-to-participants-task-assignments.md)
* [`G-019`](g-019-map-reliable-retry-evidence-to-work-attempt-records-without-inventing-ev.md)
* [`G-020`](g-020-import-legacy-execution-step-evidence-with-completeness-and-exact-known.md)
* [`G-021`](g-021-append-one-case-imported-event-per-imported-case-with-source-revision-ch.md)
* [`G-022`](g-022-implement-source-target-count-natural-key-timestamp-external-id-and-hash.md)
* [`G-023`](g-023-implement-read-only-shadow-comparison.md)
* [`G-024`](g-024-implement-ai-org-as-an-execution-provider-adapter-using-canonical-work-a.md)
* [`G-025`](g-025-map-legacy-schedules-fan-out-items-parents-children-cursors-leases-to-ca.md)
* [`G-026`](g-026-implement-stop-old-claimant-before-new-dispatch-cutover-ordering.md)
* [`G-027`](g-027-implement-tenant-resource-family-compare-and-set-writer-cutover.md)
* [`G-028`](g-028-implement-pre-semantic-cutover-rollback-and-shadow-rebuild.md)
* [`G-029`](g-029-enforce-post-semantic-cutover-forward-fix-full-agentdb-restore-boundary.md)
* [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md)
* [`G-031`](g-031-define-the-factory-module-api-mapping-to-generic-agentdb-object-case-tas.md)
* [`G-032`](g-032-package-the-cohosted-factory-repository-objective-sprint-run-session-bra.md)
* [`G-033`](g-033-implement-the-separate-factory-deployment-through-apis-and-resource-refs.md)
* [`G-034`](g-034-verify-both-supported-factory-integration-profiles-against-the-same-cano.md)
* [`G-036`](g-036-migrate-any-legacy-factory-schema-as-a-source-compatibility-surface-with.md)
* [`G-037`](g-037-publish-the-complete-versioned-release-bundle-with-images-migrations-pin.md)
* [`G-038`](g-038-add-standalone-hosted-shared-local-single-tenant-and-regulated-dedicated.md)
* [`G-039`](g-039-document-and-enforce-that-sqlite-is-only-a-disposable-cache-test-export.md)
* [`G-040`](g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md)
* [`G-041`](g-041-create-access-requests-and-object-backed-temporary-grants.md)
* [`G-042`](g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md)
* [`G-045`](g-045-implement-encryption-in-transit-storage-encryption-envelope-key-recovery.md)
* [`G-046`](g-046-define-rpo-rto-retention-integrity-anchor-cadence-and-compliance-profile.md)
* [`G-047`](g-047-implement-postgresql-physical-backup-and-point-in-time-recovery-automati.md)
* [`G-048`](g-048-align-object-store-versioning-retention-and-encryption-key-recovery-with.md)
* [`G-049`](g-049-start-restored-installations-in-recovery-read-only-mode-with-all-dispatc.md)
* [`G-050`](g-050-reconcile-in-flight-actions-queue-dispatch-inbox-outbox-object-store-has.md)
* [`G-051`](g-051-implement-authorized-recovery-complete-decision-and-controlled-runtime-u.md)
* [`G-052`](g-052-implement-independent-retention-schedules-for-events-artifacts-traces-ra.md)
* [`G-053`](g-053-benchmark-tenant-case-queue-time-access-paths-command-bounds-and-large-b.md)
* [`G-054`](g-054-benchmark-event-audit-partitioning-and-implement-it-only-when-measured-t.md)
* [`G-055`](g-055-implement-metrics-traces-for-api-auth-denial-queue-attempts-outbox-inbox.md)
* [`G-056`](g-056-add-operational-alerts-and-slos-for-stale-work-long-waits-dead-letters-a.md)
* [`G-057`](g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md)
* [`G-058`](g-058-run-migration-backfill-fan-out-independent-retry-shadow-divergence-and-s.md)
* [`G-059`](g-059-run-backup-restore-dispatch-freeze-action-reconciliation-readiness-and-e.md)
* [`G-060`](g-060-execute-a-canary-tenant-cutover-and-observe-the-configured-reconciliatio.md)
* [`G-061`](g-061-complete-an-independent-least-privilege-rls-security-definer-secret-clas.md)
* [`G-062`](g-062-complete-an-isolated-restore-drill-against-the-canary-release.md)
* [`G-063`](g-063-verify-all-48-functional-requirements-with-trace-links-to-tasks-and-auto.md)
* [`G-064`](g-064-verify-all-12-nonfunctional-requirements-with-measured-or-tested-evidenc.md)
* [`G-065`](g-065-audit-the-21-resolved-decisions-against-schema-code-contracts-deployment.md)
* [`G-066`](g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md)
* [`G-067`](g-067-add-automated-architecture-tests-for-every-design-prohibition.md)
* [`G-068`](g-068-verify-release-change-control-evidence-for-any-normative-change.md)
* [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md)
* [`G-070`](g-070-run-the-complete-empty-install-upgrade-all-tests-canary-restore-performa.md)
* [`G-071`](g-071-benchmark-integrity-anchor-cadence-independently-from-event-partitioning.md)
* [`G-API-001`](g-api-001-implement-http-resource-v1-access-requests.md)
* [`G-CMD-001`](g-cmd-001-implement-database-command-request-access.md)
* [`G-CMD-002`](g-cmd-002-implement-database-command-approve-access.md)
* [`G-CMD-003`](g-cmd-003-implement-database-command-issue-temporary-grant.md)
* [`G-CMD-004`](g-cmd-004-implement-database-command-revoke-temporary-grant.md)
* [`G-DB-001`](g-db-001-implement-canonical-schema-object-access-requests-purpose-bound-requests.md)
* [`G-DB-002`](g-db-002-implement-canonical-schema-object-temporary-grants-approved-expiring-lea.md)
* [`G-DB-003`](g-db-003-implement-canonical-schema-object-migration-cutovers-per-tenant-authorit.md)
* [`G-DEC-019`](g-dec-019-guard-resolved-decision-19-cogit-sdk-openapi-is-the-public-compatibility.md)
* [`G-FR-042`](g-fr-042-trace-and-prove-fr-042-enforce-forced-rls-on-every-shared-tenant-table.md)
* [`G-FR-043`](g-fr-043-trace-and-prove-fr-043-derive-request-tenant-principal-from-trusted-auth.md)
* [`G-FR-044`](g-fr-044-trace-and-prove-fr-044-enforce-case-object-capability-policy-in-addition.md)
* [`G-FR-045`](g-fr-045-trace-and-prove-fr-045-keep-queue-core-migration-and-backup-credentials.md)
* [`G-FR-046`](g-fr-046-trace-and-prove-fr-046-preserve-compatible-cogit-sdk-serialization-and-l.md)
* [`G-FR-047`](g-fr-047-trace-and-prove-fr-047-support-hosted-standalone-local-and-dedicated-dep.md)
* [`G-FR-048`](g-fr-048-trace-and-prove-fr-048-request-approve-issue-expire-and-revoke-temporary.md)
* [`G-INV-001`](g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)
* [`G-NFR-001`](g-nfr-001-measure-and-prove-nfr-001-security-least-privilege-fail-closed-authoriza.md)
* [`G-NFR-002`](g-nfr-002-measure-and-prove-nfr-002-durability-committed-canonical-state-survives.md)
* [`G-NFR-005`](g-nfr-005-measure-and-prove-nfr-005-scalability-indexes-and-bounded-commands-suppo.md)
* [`G-NFR-008`](g-nfr-008-measure-and-prove-nfr-008-privacy-purpose-classification-retention-redac.md)
* [`G-NFR-009`](g-nfr-009-measure-and-prove-nfr-009-portability-the-http-sdk-contract-is-language.md)
* [`G-NFR-011`](g-nfr-011-measure-and-prove-nfr-011-observability-failures-waits-stale-work-ambigu.md)
* [`G-NFR-012`](g-nfr-012-measure-and-prove-nfr-012-recovery-documented-rpo-rto-and-tested-restore.md)
* [`G-PRO-016`](g-pro-016-enforce-prohibition-16-agentdb-must-not-dual-write-canonical-resources-i.md)
* [`G-PRO-017`](g-pro-017-enforce-prohibition-17-agentdb-must-not-fabricate-migration-history.md)
* [`G-QA-001`](g-qa-001-verify-sdk-camelcase-payloads-round-trip-against-generated-openapi.md)
* [`G-QA-002`](g-qa-002-verify-datetimes-additive-fields-status-values-errors-and-idempotency-ar.md)
* [`G-QA-003`](g-qa-003-verify-legacy-cogit-clients-retain-documented-basic-case-execution-behav.md)
* [`G-QA-004`](g-qa-004-verify-legacy-cases-check-batch-remains-read-only-and-tenant-scoped.md)
* [`G-QA-005`](g-qa-005-verify-token-capable-clients-demonstrate-park-heartbeat-and-stale-attemp.md)
* [`G-QA-006`](g-qa-006-verify-a-second-tenant-cannot-discover-read-mutate-infer-existence-or-li.md)
* [`G-QA-007`](g-qa-007-verify-application-roles-are-non-superuser-non-owner-and-non-bypassrls.md)
* [`G-QA-008`](g-qa-008-verify-missing-request-context-fails-closed.md)
* [`G-QA-009`](g-qa-009-verify-a-provisioning-suspended-tenant-cannot-claim-or-execute-work.md)
* [`G-QA-010`](g-qa-010-verify-tenant-lifecycle-rejects-stale-source-revisions-and-invalid-trans.md)
* [`G-QA-011`](g-qa-011-verify-the-active-default-workspace-cannot-be-suspended-retired-deleted.md)
* [`G-QA-012`](g-qa-012-verify-caller-supplied-tenant-ids-cannot-change-authenticated-scope.md)
* [`G-QA-013`](g-qa-013-verify-organization-workspace-membership-cannot-bypass-case-object-permi.md)
* [`G-QA-014`](g-qa-014-verify-revoked-participant-capability-tool-grant-or-attempt-immediately.md)
* [`G-QA-015`](g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md)
* [`G-QA-016`](g-qa-016-verify-artifact-classification-and-separation-of-duty-are-negatively-tes.md)
* [`G-QA-017`](g-qa-017-verify-an-access-requester-cannot-approve-or-issue-its-own-temporary-gra.md)
* [`G-QA-018`](g-qa-018-verify-case-out-of-band-write-is-denied-unless-explicitly-case-scoped-ap.md)
* [`G-QA-019`](g-qa-019-verify-direct-sql-sees-only-the-same-purpose-classification-object-scope.md)
* [`G-QA-020`](g-qa-020-verify-a-multi-object-event-does-not-leak-hidden-objects-or-payload-fiel.md)
* [`G-QA-021`](g-qa-021-verify-backfill-preserves-external-ids-counts-natural-keys-timestamps-an.md)
* [`G-QA-022`](g-qa-022-verify-legacy-fan-out-maps-schedule-items-parent-children-cursor-to-the.md)
* [`G-QA-023`](g-qa-023-verify-ai-org-and-pg-boss-cannot-create-independent-retries-for-one-non.md)
* [`G-QA-024`](g-qa-024-verify-shadow-comparison-finds-deliberate-divergence.md)
* [`G-QA-025`](g-qa-025-verify-cutover-has-one-writer.md)
* [`G-QA-026`](g-qa-026-verify-backup-restore-reconstructs-db-object-store-references-and-queue.md)
* [`G-QA-027`](g-qa-027-verify-restored-dispatch-remains-frozen-until-potentially-in-flight-exte.md)
* [`G-QA-028`](g-qa-028-verify-readiness-fails-on-incompatible-migration-or-extension-versions.md)
* [`G-QA-029`](g-qa-029-verify-extension-verification-rejects-unmanifested-prohibited-extensions.md)

## Objective

Run and record the Phase G and final release gate. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Run and record the Phase G and final release gate.
- The focused validation needed to prove: Canary tenant, reconciliation window, security review, restore drill, and operational SLOs pass.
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

1. Read `§34 Phase G` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Canary tenant, reconciliation window, security review, restore drill, and operational SLOs pass.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Canary tenant, reconciliation window, security review, restore drill, and operational SLOs pass.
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
