---
id: E-CMD-013
phase: E
stage: 6
executionPhase: E
kind: command-leaf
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
  - E-053
unlocks:
  - F-034
parent: E-011
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-CMD-013: Implement database command `upgrade_module`

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `module-installation`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** Database command boundary: §23.8  
**Kind:** `command-leaf`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-010`](e-010-implement-idempotent-install-module.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-011`](e-011-implement-upgrade-module-with-tenant-module-lock-and-immutable-checksums.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§21.2, 23.8; §18.2; §23.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`E-011`](e-011-implement-upgrade-module-with-tenant-module-lock-and-immutable-checksums.md)

## Capability-profile boundary

This is optional `module-installation` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Implement database command `upgrade_module`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1928: ### 18.2 Reusable tenant modules
> L1929:
> L1930: A tenant module is a signed, immutable, versioned bundle containing:
> L1931:
> L1932: - SQL migrations and checksums;
> L1933: - object, table, column, relationship, event, signal, state-machine, and policy
> L1934: catalog entries;
> L1935: - command/query functions and OpenAPI adapters;
> L1936: - seed/reference data;
> L1937: - validation and migration tests;
> L1938: - compatibility and retention metadata;
> L1939: - optional context and UI descriptors.
> L1940:
> L1941: The maintained starter library should include:
> L1942:
> L1943: - shared identity, organization, party, contact, and address foundations;
> L1944: - optional product/catalog, order, invoicing/payment, project/deliverable, and
> L1945: shipment/fulfilment modules;
> L1946: - at least one complete case domain such as procurement or service operations.
> L1947:
> L1948: These are reusable installable modules, not one mandatory universal CRM schema.
> L1949: No tenant receives a module it did not explicitly install.
> L1950:
> L2441: ### 21.2 Optimistic and serialized updates
> L2442:
> L2443: - Mutable resources use expected `version` compare-and-set.
> L2444: - Case event sequence, task graph changes, and multi-row case transitions take a
> L2445: transaction-scoped advisory lock keyed by case.
> L2446: - Execution event sequence takes an execution-scoped transaction lock or stream
> L2447: head compare-and-set.
> L2448: - Attempt settlement locks attempt and work item.
> L2449: - Action dispatch locks action and validates current status.
> L2450: - Organization and task graph updates detect cycles under an appropriate lock.
> L2451: - Schema migration uses tenant/module advisory locks and immutable checksums.
> L2452:
> L2453: When concurrent commands target one version, one commits and the other receives
> L2454: a structured conflict with the new version. The losing caller rereads and
> L2455: rebases, withdraws, or raises attention. Arbitrary JSON patches are not
> L2456: automatically merged.
> L2457:
> L2458: Long-running or multi-agent planning uses explicit proposal artifacts:
> L2459:
> L2460: - `proposals` is the mutable lifecycle envelope with status `draft`,
> L2461: `submitted`, `revision_requested`, `accepted`, `rejected`, `withdrawn`,
> L2462: `expired`, or `superseded`, and a current-version pointer;
> L2463: - immutable `proposal_versions` record author, base object/case versions,
> L2464: affected resources, evidence, expected result, expiry, content hash, and
> L2465: superseded version;
> L2466: - ordered `proposal_operations` belong to one immutable version and use
> L2467: cataloged typed command operations rather than arbitrary patches;
> L2468: - a reviewer/supervisor accepts, rejects, requests revision, or selects among
> L2469: proposals through the same decision and command APIs;
> L2470: - acceptance revalidates every base version, policy, capability, and invariant
> L2471: in one command and records the exact accepted proposal version;
> L2472: - module-defined branch/merge is permitted only for immutable proposal state,
> L2473: never by merging live table snapshots or letting a supervisor write around
> L2474: normal commands.
> L2475:
> L2476: A revision request never edits a submitted version. The author creates a new
> L2477: version linked to the prior version and resubmits it; accepting/rejecting one
> L2478: version atomically closes competing versions according to the proposal's
> L2479: selection policy.
> L2480:
> L2481: Supervisors are ordinary authorized principals or agents with explicit roles and
> L2482: capabilities. They have no hidden database authority. Escalation produces an
> L2483: attention item, decision, or handoff and remains fully attributable.
> L2484:
> L2810: ### 23.8 Governance
> L2811:
> L2812: - `submit_schema_change`, `submit_schema_revision`;
> L2813: - `record_schema_validation`;
> L2814: - `approve_schema_revision`;
> L2815: - coordinator/executor-only migration and catalog-refresh commands;
> L2816: - `record_evaluation`, `propose_learning`, `request_learning_review`,
> L2817: `accept_learning`, `reject_learning`, `supersede_learning`,
> L2818: `start_learning_experiment`, `complete_learning_experiment`,
> L2819: `start_learning_rollout`,
> L2820: `pause_learning_rollout`, `resume_learning_rollout`,
> L2821: `complete_learning_rollout`;
> L2822: - `request_access`, `approve_access`, `issue_temporary_grant`,
> L2823: `revoke_temporary_grant`;
> L2824: - `install_module`, `upgrade_module`, `disable_module`.
> L2825:
> L2826: Every lifecycle command requires expected version where applicable, idempotency,
> L2827: authorization/policy evaluation, immutable event emission, and atomic
> L2828: outbox/timer writes. Corresponding queries apply the same effective-access
> L2829: policy as commands.
> L2830:

## Scope

### In scope

- Implement database command `upgrade_module`.
- The focused validation needed to prove: `upgrade_module` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§§21.2, 23.8; §18.2; §23.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `upgrade_module`.
4. Start one database transaction and establish the trusted platform-administrator or tenant/principal/request/correlation/attempt context assigned to this command. Never trust a caller-supplied tenant identifier.
5. Acquire only locks or compare-and-set versions required by the cited lifecycle; validate tenant-preserving identity, capability, policy, state-machine guard, evidence, and current fencing token only where the canonical command requires them.
6. Write every immutable input/decision/version/attempt record, projection change, event/stream position, policy/signal result, and outbox/timer row assigned by the cited source in that same transaction.
7. Map idempotent replay and every rejection to a stable typed result without leaking cross-tenant existence.
8. Add direct database-function tests plus API-boundary integration tests using the least-privileged command role.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] `upgrade_module` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
