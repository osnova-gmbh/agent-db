---
id: C-026
phase: C
stage: 4
executionPhase: C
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
  - C-019
  - C-025
unlocks:
  - C-027
  - C-042
  - C-044
  - C-048
  - C-CMD-015
  - C-CMD-016
  - C-CMD-017
  - C-CMD-018
  - C-QA-001
  - C-QA-003
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-026: Implement request-revision, accept, and reject proposal commands

**Phase:** C — Long-running coordination  
**Track:** C.2 Proposals, preferences, policies, and state machines  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-025`](c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md), [`C-019`](c-019-implement-record-decision-and-supersession.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-027`](c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-044`](c-044-test-proposal-immutability-revision-competing-version-closure-and-superv.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`C-QA-003`](c-qa-003-verify-submitted-proposal-versions-and-operations-are-immutable-revision.md)  
**Canonical source:** `§§21.2, 23.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement request-revision, accept, and reject proposal commands. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L2782: ### 23.6 Waits and collaboration
> L2783:
> L2784: - `create_wait`, `satisfy_wait`, `cancel_wait`;
> L2785: - `request_attention`, `resolve_attention`;
> L2786: - `record_decision`;
> L2787: - `create_handoff`, `accept_handoff`, `reject_handoff`;
> L2788: - `create_proposal`, `revise_proposal`, `submit_proposal`,
> L2789: `request_proposal_revision`, `accept_proposal`, `reject_proposal`,
> L2790: `withdraw_proposal`;
> L2791: - `record_communication`.
> L2792:

## Scope

### In scope

- Implement request-revision, accept, and reject proposal commands.
- The focused validation needed to prove: Acceptance revalidates all base versions, policies, capabilities, and invariants atomically.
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

1. Read `§§21.2, 23.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Acceptance revalidates all base versions, policies, capabilities, and invariants atomically.
4. Implement only this behavior: Implement request-revision, accept, and reject proposal commands.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Acceptance revalidates all base versions, policies, capabilities, and invariants atomically.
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
