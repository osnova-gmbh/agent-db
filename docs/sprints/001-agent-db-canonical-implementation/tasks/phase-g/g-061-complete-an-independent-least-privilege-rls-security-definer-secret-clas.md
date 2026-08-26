---
id: G-061
phase: G
stage: 7
executionPhase: G
kind: gate
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: gate
dispatchable: false
dependencies:
  - G-045
  - G-057
unlocks:
  - G-069
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-061: Complete an independent least-privilege, RLS, security-definer, secret, classification, and separation-of-duty review

**Phase:** G — Hosted migration and hardening  
**Track:** G.5 Final verification and release gate  
**Kind:** `gate`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-057`](g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md), [`G-045`](g-045-implement-encryption-in-transit-storage-encryption-envelope-key-recovery.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-072`](g-072-run-and-record-the-phase-g-and-final-release-gate.md)  
**Canonical source:** `§§22, 34 Phase G`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Complete an independent least-privilege, RLS, security-definer, secret, classification, and separation-of-duty review. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2553: ## 22. Security model
> L2554:
> L2555: ### 22.1 Boundaries
> L2556:
> L2557: AgentDb uses four reinforcing boundaries:
> L2558:
> L2559: 1. the API authenticates a principal and derives tenant context;
> L2560: 2. capability, role, object, artifact, and policy checks authorize operations;
> L2561: 3. database roles restrict reachable commands and schemas;
> L2562: 4. forced RLS and constraints enforce tenant and state invariants.
> L2563:
> L2564: RLS protects against application query mistakes. It does not make a leaked
> L2565: all-tenant API database credential tenant-safe. That credential is trusted,
> L2566: isolated, rotated, monitored, and never given to ordinary agents.
> L2567:
> L2568: ### 22.2 Database roles
> L2569:
> L2570: | Role | Login | Purpose |
> L2571: | --- | --- | --- |
> L2572: | `agentdb_owner` | No | Owns `core` |
> L2573: | `agentdb_migrator` | Deployment only | Signed platform/module migrations |
> L2574: | `agentdb_extension_owner` | No | Approved extensions |
> L2575: | `agentdb_queue_owner` | No | Owns only `pgboss` |
> L2576: | `agentdb_queue_migrator` | Deployment only | Pinned queue migrations |
> L2577: | `agentdb_api` | Yes | Execute public command/query functions |
> L2578: | `agentdb_coordinator` | Yes | Bounded maintenance/reconciliation |
> L2579: | `agentdb_queue_api` | Yes | Minimal fetch/touch/complete/fail |
> L2580: | `agentdb_queue_coordinator` | Yes | Send/schedule/queue maintenance |
> L2581: | `agentdb_schema_judge` | Service only | Read isolated schema revisions and write findings |
> L2582: | `agentdb_migration_executor` | Service only | Apply one approved immutable revision |
> L2583: | `agentdb_analytics_builder` | Service only | Rebuild derived structures |
> L2584: | `agentdb_health` | Yes | Health/version checks |
> L2585: | `agentdb_backup` | Operations only | Backup and restore |
> L2586:
> L2587: No runtime role owns an application table or holds `SUPERUSER`, `BYPASSRLS`,
> L2588: `pg_read_all_data`, or membership in an owner role.
> L2589:
> L2590: API and coordinator each use separate core and queue pools. A queue-library
> L2591: credential cannot read `core`; a core credential cannot access `pgboss`.
> L2592:
> L2593: ### 22.3 RLS
> L2594:
> L2595: Every shared tenant table:
> L2596:
> L2597: - stores `tenant_id` directly;
> L2598: - enables and forces RLS;
> L2599: - has both `USING` and `WITH CHECK`;
> L2600: - uses indexed direct columns and leak-safe context helpers;
> L2601: - is owned by a no-login owner;
> L2602: - remains protected even from ordinary application table grants.
> L2603:
> L2604: Cross-tenant maintenance occurs only through bounded security-definer functions
> L2605: that claim limited batches, return minimal fields, and write audit events.
> L2606:
> L2607: Platform-global catalog rows use `tenant_id IS NULL`, are writable only by
> L2608: signed platform/module migration roles, and are exposed through explicit
> L2609: read policies. Tenant-created catalog rows remain tenant-scoped. A nullable
> L2610: catalog tenant key is never copied to operational tables.
> L2611:
> L2612: ### 22.4 Business authorization
> L2613:
> L2614: Tenant equality is necessary but insufficient. Command authorization may include:
> L2615:
> L2616: - active tenant, principal, and membership;
> L2617: - organization/workspace role;
> L2618: - case participant role and explicit access grant;
> L2619: - object type and relationship policy;
> L2620: - capability and exact tool grant;
> L2621: - artifact classification and purpose;
> L2622: - separation of duty;
> L2623: - policy and state-machine guard;
> L2624: - valid worker origin attempt.
> L2625:
> L2626: Human, service, and external-signal commands use their own explicit authority.
> L2627: They never fabricate worker tokens.
> L2628:
> L2629: An agent principal mutating an existing case normally requires a validated
> L2630: current origin attempt. The sole worker exception is the uncommon, explicit,
> L2631: case-scoped `case.out_of_band_write` capability. It requires a purpose, short
> L2632: validity, policy approval, and enhanced audit event; it never bypasses tenant,
> L2633: case role, classification, transition, or separation-of-duty checks. No generic
> L2634: service/agent grant implies this exception.
> L2635:
> L2636: For a multi-object event, tenant RLS alone is not sufficient. Event queries
> L2637: evaluate event classification and object-link visibility. They return only
> L2638: authorized links and a payload projection safe for the caller; policy may
> L2639: require access to every primary/affected object before revealing the event.
> L2640: Security/audit events use dedicated permissions and are not exposed merely
> L2641: because one linked business object is visible.
> L2642:
> L2643: ### 22.5 Access requests and temporary grants
> L2644:
> L2645: When a principal lacks required access, it may create an `access_request`
> L2646: identifying:
> L2647:
> L2648: - requested capability, object/case/artifact scope, and purpose;
> L2649: - requested duration and least privilege;
> L2650: - originating task, attempt, and execution;
> L2651: - data classification and policy context;
> L2652: - required approver and separation-of-duty rule.
> L2653:
> L2654: A dedicated grant broker may issue a `temporary_grant` only after approval. The
> L2655: grant records exact scope, issuer, policy version, validity, use limits, and
> L2656: revocation. It expires automatically, is checked at command time, and emits
> L2657: audit events on issue, use, expiry, and revocation.
> L2658:
> L2659: The requester, approving principal, and grant broker are distinct capabilities.
> L2660: An agent cannot approve or issue its own grant.
> L2661:
> L2662: ### 22.6 Optional direct SQL
> L2663:
> L2664: Direct SQL is optional and read-oriented. Every login maps through protected
> L2665: `session_user` records to one tenant, an accountable principal/service
> L2666: capability, allowed purposes, and expiry—not merely to a tenant. It may access
> L2667: only security-barrier views and functions that implement the same effective
> L2668: workspace, case/object, purpose, and classification predicates as API queries.
> L2669: It receives:
> L2670:
> L2671: - no base-table `SELECT` and no `core` write;
> L2672: - no `pgboss` access;
> L2673: - no cross-tenant role;
> L2674: - no protected or module DDL;
> L2675: - no arbitrary security-definer execution.
> L2676:
> L2677: Tenant-wide analytical access requires an explicit, time-bounded, audited
> L2678: administrative capability. Direct SQL is never an ordinary runtime-agent
> L2679: credential.
> L2680:
> L2681: ### 22.7 Security-definer baseline
> L2682:
> L2683: Every security-definer function:
> L2684:
> L2685: - is owned by a no-login owner;
> L2686: - pins `search_path` to trusted schemas;
> L2687: - fully qualifies objects;
> L2688: - revokes execute from `PUBLIC`;
> L2689: - validates dynamic identifiers;
> L2690: - accepts no arbitrary role or SQL expression;
> L2691: - has explicit input limits;
> L2692: - is covered by permission and tenant-negative tests.
> L2693:
> L2694: ### 22.8 Data protection
> L2695:
> L2696: - Secrets are external handles.
> L2697: - Sensitive fields and artifacts carry classifications.
> L2698: - Logs and traces redact credentials, tokens, personal data, and artifact bodies.
> L2699: - Encryption in transit is required.
> L2700: - Storage encryption and envelope-key integration are deployment requirements.
> L2701: - Legal holds override retention deletion.
> L2702: - Backup access is separately authorized and audited.
> L2703: - Exports preserve classification and provenance.
> L2704:
> L2705: `classification_profiles` and immutable `classification_profile_versions`
> L2706: define sensitivity, handling, residency, purpose, export, and redaction rules.
> L2707: `retention_profiles` and immutable `retention_profile_versions` define minimum
> L2708: and maximum retention, legal-hold behavior, payload erasure, envelope retention,
> L2709: and archival. Every classification or retention reference targets an exact
> L2710: version; mutable labels are never relied upon for historical enforcement.
> L2711:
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

- Complete an independent least-privilege, RLS, security-definer, secret, classification, and separation-of-duty review.
- The focused validation needed to prove: All critical/high findings are resolved or release is blocked.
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

1. Read `§§22, 34 Phase G` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Turn the acceptance statement into a binary checklist: All critical/high findings are resolved or release is blocked.
4. Locate the exact implementation task(s), migration(s), contract fixture(s), and automated test(s) that provide evidence.
5. Run the narrowest authoritative verification commands; do not accept screenshots, prose, or code inspection when an executable check is possible.
6. Record links and command output for every clause. Mark the ticket failed if any clause lacks direct evidence.
7. If a gap exists, create or reopen a narrowly scoped implementation ticket; do not hide implementation inside this verification ticket.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] All critical/high findings are resolved or release is blocked.
- [ ] Review uses canonical `core` naming and compares semantic specification, migrations, schema snapshots, OpenAPI, SDK fixtures, and security tests; any disagreement blocks release.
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
