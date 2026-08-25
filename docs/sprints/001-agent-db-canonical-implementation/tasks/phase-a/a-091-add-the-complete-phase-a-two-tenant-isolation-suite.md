# A-091: Add the complete Phase A two-tenant isolation suite

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-029`](a-029-add-a-tenant-negative-database-test-harness-that-runs-every-query-and-co.md), [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md)  
**Unlocks:** [`A-106`](a-106-run-and-record-the-phase-a-gate.md), [`G-057`](../phase-g/g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md), [`G-QA-006`](../phase-g/g-qa-006-verify-a-second-tenant-cannot-discover-read-mutate-infer-existence-or-li.md), [`G-QA-007`](../phase-g/g-qa-007-verify-application-roles-are-non-superuser-non-owner-and-non-bypassrls.md), [`G-QA-008`](../phase-g/g-qa-008-verify-missing-request-context-fails-closed.md), [`G-QA-009`](../phase-g/g-qa-009-verify-a-provisioning-suspended-tenant-cannot-claim-or-execute-work.md), [`G-QA-010`](../phase-g/g-qa-010-verify-tenant-lifecycle-rejects-stale-source-revisions-and-invalid-trans.md), [`G-QA-011`](../phase-g/g-qa-011-verify-the-active-default-workspace-cannot-be-suspended-retired-deleted.md), [`G-QA-012`](../phase-g/g-qa-012-verify-caller-supplied-tenant-ids-cannot-change-authenticated-scope.md), [`G-QA-013`](../phase-g/g-qa-013-verify-organization-workspace-membership-cannot-bypass-case-object-permi.md), [`G-QA-014`](../phase-g/g-qa-014-verify-revoked-participant-capability-tool-grant-or-attempt-immediately.md), [`G-QA-015`](../phase-g/g-qa-015-verify-principal-agent-and-agent-version-mismatches-are-rejected-by-tena.md), [`G-QA-016`](../phase-g/g-qa-016-verify-artifact-classification-and-separation-of-duty-are-negatively-tes.md), [`G-QA-017`](../phase-g/g-qa-017-verify-an-access-requester-cannot-approve-or-issue-its-own-temporary-gra.md), [`G-QA-018`](../phase-g/g-qa-018-verify-case-out-of-band-write-is-denied-unless-explicitly-case-scoped-ap.md), [`G-QA-019`](../phase-g/g-qa-019-verify-direct-sql-sees-only-the-same-purpose-classification-object-scope.md), [`G-QA-020`](../phase-g/g-qa-020-verify-a-multi-object-event-does-not-leak-hidden-objects-or-payload-fiel.md)  
**Canonical source:** `§§33.2, 34 Phase A`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Add the complete Phase A two-tenant isolation suite. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Add the complete Phase A two-tenant isolation suite.
- The focused validation needed to prove: Tenant B cannot discover, read, mutate, infer, or link Tenant A data through SQL, HTTP, errors, or events.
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

1. Read `§§33.2, 34 Phase A` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Tenant B cannot discover, read, mutate, infer, or link Tenant A data through SQL, HTTP, errors, or events.
4. Implement only this behavior: Add the complete Phase A two-tenant isolation suite.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.

## Acceptance criteria

- [ ] Tenant B cannot discover, read, mutate, infer, or link Tenant A data through SQL, HTTP, errors, or events.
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
