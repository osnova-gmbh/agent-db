---
id: A-029
phase: A
stage: 1
executionPhase: A
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-024
unlocks:
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-029: Add a tenant-negative database test harness that runs every query and command as two tenants

**Phase:** A — Executable foundation  
**Track:** A.2 Request context and reusable security primitives  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-024`](a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-091`](a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md), [`G-FR-042`](../phase-g/g-fr-042-trace-and-prove-fr-042-enforce-forced-rls-on-every-shared-tenant-table.md)  
**Canonical source:** `§§22, 33.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add a tenant-negative database test harness that runs every query and command as two tenants. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L3448: ### 33.2 Tenant and authorization tests
> L3449:
> L3450: - A second tenant cannot discover, read, mutate, infer existence, or link any
> L3451: first tenant row.
> L3452: - Application roles are non-superuser, non-owner, and non-`BYPASSRLS`.
> L3453: - Missing request context fails closed.
> L3454: - A provisioning/suspended tenant cannot claim or execute work.
> L3455: - Tenant lifecycle rejects stale source revisions and invalid transitions;
> L3456: restore requires a higher revision and successful reprovision checks.
> L3457: - The active default workspace cannot be suspended/retired/deleted without an
> L3458: atomic same-tenant active replacement.
> L3459: - Caller-supplied tenant IDs cannot change authenticated scope.
> L3460: - Organization/workspace membership cannot bypass case/object permission.
> L3461: - Revoked participant, capability, tool grant, or attempt immediately loses
> L3462: mutation authority.
> L3463: - Principal, agent, and agent-version mismatches are rejected by
> L3464: tenant-preserving constraints.
> L3465: - Artifact classification and separation of duty are negatively tested.
> L3466: - An access requester cannot approve or issue its own temporary grant, and an
> L3467: expired grant fails immediately.
> L3468: - `case.out_of_band_write` is denied unless explicitly case-scoped, approved,
> L3469: current, and audited.
> L3470: - Direct SQL sees only the same purpose/classification/object scope authorized
> L3471: for its accountable principal; tenant membership alone reveals nothing.
> L3472: - A multi-object event does not leak hidden objects or payload fields through a
> L3473: visible object link.
> L3474:

## Scope

### In scope

- Add a tenant-negative database test harness that runs every query and command as two tenants.
- The focused validation needed to prove: The harness detects read, write, link, error-message, count, and timing-based fixture leaks.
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

1. Read `§§22, 33.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: The harness detects read, write, link, error-message, count, and timing-based fixture leaks.
4. Implement only this behavior: Add a tenant-negative database test harness that runs every query and command as two tenants.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.

## Acceptance criteria

- [ ] The harness detects read, write, link, error-message, count, and timing-based fixture leaks.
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
