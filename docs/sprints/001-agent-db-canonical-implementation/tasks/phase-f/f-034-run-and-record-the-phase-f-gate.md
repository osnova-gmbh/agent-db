# F-034: Run and record the Phase F gate

**Phase:** F — Governed evolution  
**Track:** F.2 Approval, restricted execution, catalog activation, and Phase F verification  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`F-030`](f-030-test-runtime-ddl-denial-and-execution-schema-planning-capability-separat.md)–[`F-033`](f-033-test-physical-catalog-agreement-and-failed-migration-non-installation.md)  
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§34 Phase F`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## gate_members

Every mandatory Phase F registry task below must complete before this gate can run:

* [`F-001`](f-001-enforce-immutable-execution-mode-execution-or-schema-planning-and-exact.md)
* [`F-002`](f-002-separate-execution-mode-schema-planning-judge-approver-and-migration-exe.md)
* [`F-003`](f-003-create-schema-change-requests-with-business-need-tenant-module-scope-req.md)
* [`F-004`](f-004-create-immutable-schema-change-revisions-with-base-versions-checksums-de.md)
* [`F-005`](f-005-create-ordered-typed-schema-change-operations.md)
* [`F-006`](f-006-create-schema-validation-runs-and-immutable-findings.md)
* [`F-007`](f-007-create-schema-migration-runs-with-executor-approved-revision-base-cas-st.md)
* [`F-008`](f-008-create-scratch-environments-with-isolated-namespace-database-owner-capab.md)
* [`F-009`](f-009-spike-and-select-tenant-module-migration-runner-and-scratch-isolation-me.md)
* [`F-010`](f-010-implement-scratch-provision-load-representative-data-statistics-validate.md)
* [`F-011`](f-011-implement-schema-change-risk-classification-for-classes-1-4.md)
* [`F-012`](f-012-implement-database-judge-protected-schema-rls-ownership-destructive-data.md)
* [`F-013`](f-013-implement-semantic-catalog-compatibility-and-object-registration-checks.md)
* [`F-014`](f-014-implement-operational-impact-estimates-for-locks-scans-runtime-disk-wal.md)
* [`F-015`](f-015-run-module-representative-data-and-golden-case-tests-in-validation.md)
* [`F-016`](f-016-implement-revision-rebase-after-schema-catalog-module-drift.md)
* [`F-017`](f-017-implement-submit-schema-change-and-submit-schema-revision.md)
* [`F-018`](f-018-implement-record-schema-validation-for-judge-only-authority.md)
* [`F-019`](f-019-implement-risk-based-approval-policy-and-approve-schema-revision.md)
* [`F-020`](f-020-revalidate-exact-base-schema-catalog-module-versions-immediately-before.md)
* [`F-021`](f-021-implement-restricted-executor-allowlist-and-one-approved-revision-scope.md)
* [`F-022`](f-022-implement-expand-migration-orchestration.md)
* [`F-023`](f-023-implement-bounded-resumable-backfill-orchestration.md)
* [`F-024`](f-024-implement-constraint-validation-and-compatibility-observation.md)
* [`F-025`](f-025-implement-explicitly-authorized-contract-migration.md)
* [`F-026`](f-026-implement-forward-fix-restore-recovery-recording-rather-than-trusting-a.md)
* [`F-027`](f-027-refresh-semantic-catalog-and-compare-it-with-physical-schema-after-migra.md)
* [`F-028`](f-028-run-post-migration-validation-and-record-success-recovery-governance-eve.md)
* [`F-029`](f-029-add-schema-change-request-revision-validation-approval-routes.md)
* [`F-030`](f-030-test-runtime-ddl-denial-and-execution-schema-planning-capability-separat.md)
* [`F-031`](f-031-test-scratch-isolation-and-unsafe-protected-rls-destructive-judge-reject.md)
* [`F-032`](f-032-test-immutable-revisions-operations-rebase-on-drift-and-concurrent-revis.md)
* [`F-033`](f-033-test-physical-catalog-agreement-and-failed-migration-non-installation.md)
* [`F-CMD-001`](f-cmd-001-implement-database-command-submit-schema-change.md)
* [`F-CMD-002`](f-cmd-002-implement-database-command-submit-schema-revision.md)
* [`F-CMD-003`](f-cmd-003-implement-database-command-record-schema-validation.md)
* [`F-CMD-004`](f-cmd-004-implement-database-command-approve-schema-revision.md)
* [`F-DB-001`](f-db-001-implement-canonical-schema-object-schema-change-requests-business-need-a.md)
* [`F-DB-002`](f-db-002-implement-canonical-schema-object-schema-change-revisions-immutable-prop.md)
* [`F-DB-003`](f-db-003-implement-canonical-schema-object-schema-change-operations-ordered-typed.md)
* [`F-DB-004`](f-db-004-implement-canonical-schema-object-schema-validation-runs-judge-test-resu.md)
* [`F-DB-005`](f-db-005-implement-canonical-schema-object-schema-migration-runs-restricted-execu.md)
* [`F-DB-006`](f-db-006-implement-canonical-schema-object-scratch-environments-isolated-temporar.md)
* [`F-DEC-016`](f-dec-016-guard-resolved-decision-16-runtime-ddl-is-prohibited-governed-agent-prop.md)
* [`F-FR-036`](f-fr-036-trace-and-prove-fr-036-allow-agent-proposed-schema-changes-through-scrat.md)
* [`F-FR-037`](f-fr-037-trace-and-prove-fr-037-prevent-runtime-ddl-on-persistent-production-sche.md)
* [`F-PRO-011`](f-pro-011-enforce-prohibition-11-agentdb-must-not-grant-ordinary-agents-direct-pro.md)
* [`F-QA-001`](f-qa-001-verify-runtime-ddl-fails.md)
* [`F-QA-002`](f-qa-002-verify-execution-mode-grants-cannot-propose-schema-changes-schema-planni.md)
* [`F-QA-003`](f-qa-003-verify-scratch-changes-cannot-reach-production-directly.md)
* [`F-QA-004`](f-qa-004-verify-unsafe-protected-rls-destructive-operations-are-rejected-by-the-j.md)
* [`F-QA-005`](f-qa-005-verify-approved-immutable-revisions-alone-can-be-executed.md)
* [`F-QA-006`](f-qa-006-verify-base-schema-catalog-drift-invalidates-validation-and-approval-bef.md)
* [`F-QA-007`](f-qa-007-verify-concurrent-revisions-serialize-safely.md)
* [`F-QA-008`](f-qa-008-verify-physical-schema-and-semantic-catalog-agree-before-activation.md)
* [`F-QA-009`](f-qa-009-verify-a-failed-migration-cannot-report-installed-status.md)

## Objective

Run and record the Phase F gate. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Run and record the Phase F gate.
- The focused validation needed to prove: An agent-proposed safe change reaches production only after deterministic validation and approval; unsafe changes fail.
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

1. Read `§34 Phase F` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: An agent-proposed safe change reaches production only after deterministic validation and approval; unsafe changes fail.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] An agent-proposed safe change reaches production only after deterministic validation and approval; unsafe changes fail.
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
