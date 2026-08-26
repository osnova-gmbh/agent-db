---
id: C-044
phase: C
stage: 4
executionPhase: C
kind: coordination
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - C-024
  - C-025
  - C-026
  - C-027
unlocks:
  - C-048
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-044: Test proposal immutability, revision, competing-version closure, and supervisor least privilege

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-024`](c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md), [`C-025`](c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md), [`C-026`](c-026-implement-request-revision-accept-and-reject-proposal-commands.md), [`C-027`](c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-048`](c-048-run-and-record-the-phase-c-gate.md)  
**Canonical source:** `§§21.2, 33.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Test proposal immutability, revision, competing-version closure, and supervisor least privilege. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

## Scope

### In scope

- Coordinate and verify: Test proposal immutability, revision, competing-version closure, and supervisor least privilege.
- The focused validation needed to prove: Supervisor uses ordinary explicit authority and cannot bypass commands.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§§21.2, 33.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Supervisor uses ordinary explicit authority and cannot bypass commands.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-QA-003`](c-qa-003-verify-submitted-proposal-versions-and-operations-are-immutable-revision.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
