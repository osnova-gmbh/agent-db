---
id: A-041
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
  - A-039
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

# A-041: Add cycle-safe organization hierarchy mutation under an appropriate lock

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-039`](a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-FR-002`](a-fr-002-trace-and-prove-fr-002-represent-organization-hierarchy-and-scoped-membe.md)  
**Canonical source:** `§§7.2, 21.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add cycle-safe organization hierarchy mutation under an appropriate lock. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L378: ### 7.2 Organization
> L379:
> L380: An organization is a legal entity, business unit, department, program, or other
> L381: durable organizational scope inside one tenant. It is not the security tenant
> L382: itself, although a simple deployment may have one root organization per tenant.
> L383:
> L384: `organizations` contains:
> L385:
> L386: - `id uuid`, also registered as a first-class business object;
> L387: - `tenant_id`;
> L388: - optional `parent_organization_id`;
> L389: - `kind`: `legal_entity`, `business_unit`, `department`, `program`, or approved
> L390: tenant extension;
> L391: - `name`, `external_ref`, `status`;
> L392: - effective dates and audit timestamps.
> L393:
> L394: Organization hierarchy must remain inside one tenant and must be cycle-free.
> L395: Organization membership can grant scoped authority but never bypass tenant
> L396: isolation.
> L397:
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

## Scope

### In scope

- Add cycle-safe organization hierarchy mutation under an appropriate lock.
- The focused validation needed to prove: Self and concurrent multi-node cycles are rejected.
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

1. Read `§§7.2, 21.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Self and concurrent multi-node cycles are rejected.
4. Implement only this behavior: Add cycle-safe organization hierarchy mutation under an appropriate lock.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Self and concurrent multi-node cycles are rejected.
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
