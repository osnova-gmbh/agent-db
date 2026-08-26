---
id: E-047
phase: E
stage: 6
executionPhase: E
kind: test
optional: true
profile: module-installation
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-010
  - E-011
  - E-012
  - E-013
  - E-014
  - E-015
  - E-016
  - E-017
  - E-023
  - E-053
unlocks:
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-047: Test typed module installation, catalog/physical consistency, and tenant opt-in

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `module-installation`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.4 Optional projections and Phase E verification  
**Kind:** `test`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-010`](e-010-implement-idempotent-install-module.md), [`E-011`](e-011-implement-upgrade-module-with-tenant-module-lock-and-immutable-checksums.md), [`E-012`](e-012-implement-policy-safe-disable-module.md), [`E-013`](e-013-add-module-lint-rules-for-typed-columns-pks-natural-keys-fks-tenant-keys.md), [`E-014`](e-014-add-read-contract-lint-rules-for-authorization-scope-keyset-pagination-b.md), [`E-015`](e-015-add-historical-version-strategy-validation-for-every-context-addressable.md), [`E-016`](e-016-build-the-shared-identity-party-organization-foundation-module.md), [`E-017`](e-017-build-the-contact-and-address-module-on-the-shared-foundation.md), [`E-023`](e-023-build-one-complete-procurement-or-service-operations-case-module.md), [`E-053`](e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-051`](e-051-run-and-record-the-phase-e-gate.md)  
**Canonical source:** `§§33.8, 34 Phase E`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Test typed module installation, catalog/physical consistency, and tenant opt-in. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Test typed module installation, catalog/physical consistency, and tenant opt-in.
- The focused validation needed to prove: Installation produces one typed object module and no unselected module.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One focused automated test file or one narrowly scoped case in the owning suite.
- Minimal fixtures that expose the exact positive and negative behavior.
- Recorded test command and result in the task handoff.

## Implementation steps

1. Read `§§33.8, 34 Phase E` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Installation produces one typed object module and no unselected module.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Installation produces one typed object module and no unselected module.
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

## Capability-profile contract

This is positive optional work for the signed `module-installation` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `module-installation` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
