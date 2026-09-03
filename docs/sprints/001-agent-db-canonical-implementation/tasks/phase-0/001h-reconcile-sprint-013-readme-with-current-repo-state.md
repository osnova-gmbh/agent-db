---
id: 001H
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies: []
unlocks:
  - 001I
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001H: Reconcile Sprint 013 README from execution-time evidence

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `completed`  
**Dependencies:** —  
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

Reconcile
`docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/README.md`
with the repository state observed when this ticket executes. Describe Sprint
013 as the tracked current execution queue and Sprint 001 as the tracked
long-horizon backlog that is not yet dispatch-ready.

## Scope

### Derive current facts

At execution time:

1. Determine the current default branch and inspected commit for the evidence
   log, and confirm the Sprint 013 README and ticket files are tracked with
   `git ls-files`.
2. Inspect the current implementations and focused tests for:
   - API and coordinator pool separation;
   - `/health`, `/ready`, and `/version` probes;
   - `scripts/validate-foundation.mjs` and the checks it actually executes against
     PostgreSQL.
3. Inspect the tracked Sprint 013 tickets, evidence files, dependency links,
   merged history, and current test output before assigning queue statuses.
   Historical PR numbers are supporting evidence, not a substitute for the
   current tree.
4. Update the README's "Current facts" and ticket queue from those results.
   Preserve uncertainty explicitly as `partially complete` or `blocked` rather
   than guessing.
5. Add or retain clear positioning near the top:
   - Sprint 013 is the tracked current/near-term execution queue.
   - Sprint 001 is the tracked long-horizon canonical backlog and remains
     blocked from automated dispatch until its reconciliation gates pass.

Do not copy the former T01–T05 status assumptions without verification. If the
current evidence still proves the previously reported dual pools, probes, live
PostgreSQL gate checks, and dependency unlocks, record them with stable file or
evidence references.

### Avoid a stale HEAD claim

Use the inspected commit only in execution evidence. In the README, prefer
stable tracked paths, test commands, and a "verify from the current checkout"
instruction over a SHA described as the perpetually current `main` HEAD. Remove
or reword any such pin so the README does not become false on the next commit.

### Out of scope

- Implementing an incomplete Sprint 013 ticket.
- Changing Sprint 013 ticket or evidence files; this task edits only the Sprint
  013 README.
- Editing Sprint 001 implementation tickets while reconciling Sprint 013.
- Deleting or archiving Sprint 013.

## Required verification

- Run the narrow tests or inspection commands that prove every current-fact
  claim added to the README.
- Resolve every queue dependency from tracked ticket metadata and evidence.
- Review the README diff for claims based only on old prose, old PR state, or an
  unverified commit.
- Confirm the task changes only the Sprint 013 README.

## Acceptance criteria

- [ ] The README describes Sprint 013 as the tracked current execution queue,
      not as untracked or superseded.
- [ ] The README describes Sprint 001 as the tracked long-horizon backlog and
      accurately states its execution block.
- [ ] Claims about pools, probes, live PostgreSQL gates, and T01–T05 statuses
      match files, tests, dependencies, and evidence observed at execution time.
- [ ] Stale "no pools, no HTTP, no probes" wording is removed when contradicted
      by current executable evidence.
- [ ] Every queue status is derived from current tracked evidence; no historical
      status list is accepted without revalidation.
- [ ] The README does not claim that a fixed commit SHA is the permanently
      current `main` HEAD.
- [ ] Only
      `docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/README.md`
      changes when this ticket is executed.
