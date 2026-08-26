---
id: G-034
phase: G
stage: 7
executionPhase: G
kind: verification
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - G-032
  - G-033
unlocks:
  - G-035
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-034: Verify both supported Factory integration profiles against the same canonical identity, event, policy, and evidence contracts

**Phase:** G — Hosted migration and hardening  
**Track:** G.3 Factory integration  
**Kind:** `verification`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-032`](g-032-package-the-cohosted-factory-repository-objective-sprint-run-session-bra.md), [`G-033`](g-033-implement-the-separate-factory-deployment-through-apis-and-resource-refs.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-035`](g-035-add-optional-derived-factory-repository-retrieval-and-process-mining-pro.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§§27.5, 34 Phase G`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Verify both supported Factory integration profiles against the same canonical identity, event, policy, and evidence contracts. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3121: ### 27.5 Factory integration
> L3122:
> L3123: Factory DB is a specialized module or peer, not a competing AgentDb core:
> L3124:
> L3125: - AgentDb provides generic object, case, task, work, attempt, execution, event,
> L3126: action, context, policy, and evidence identities;
> L3127: - Factory retains repository, objective/task group, sprint and self-sprint, run,
> L3128: session, branch, commit, merge, worktree, evaluator/verdict, and
> L3129: software-delivery tables;
> L3130: - cohosted Factory tables live in the tenant domain schema as a versioned module;
> L3131: - separate Factory deployments integrate through AgentDb APIs and resource refs;
> L3132: - Factory transport rows never become business truth;
> L3133: - a Factory run/objective may link to a case;
> L3134: - Factory tasks and executions map to generic identities without duplicate
> L3135: independently authored facts;
> L3136: - vector indexes and graph projections may support Factory repository retrieval
> L3137: and process mining, but remain derived/rebuildable rather than canonical
> L3138: ownership or event history.
> L3139:
> L3140: A legacy `factory` schema may coexist only as a migration source or temporary
> L3141: compatibility surface. New cohosted installations never create it as a second
> L3142: canonical namespace: its typed tables install into the tenant's opaque domain
> L3143: schema, and cutover records the sole writer and source-to-object mappings.
> L3144:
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

- Verify both supported Factory integration profiles against the same canonical identity, event, policy, and evidence contracts.
- The focused validation needed to prove: Cohosted module and API-peer profiles both pass the shared contract suite without a competing generic core.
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

1. Read `§§27.5, 34 Phase G` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: Cohosted module and API-peer profiles both pass the shared contract suite without a competing generic core.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Cohosted module and API-peer profiles both pass the shared contract suite without a competing generic core.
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
