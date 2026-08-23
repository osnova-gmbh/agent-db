# T00 — Correct and reconcile the Sprint 013 queue

**Status:** Ready
**Type:** Control
**Effort:** S
**Repository:** `agent-db`
**Dependencies:** State-change event (ticket completion, external change)

## User story

As the Sprint 013 dispatcher, I want one accurate queue with unambiguous ticket
IDs, dependencies, evidence, and external-repository state so any agent can
take one ticket and execute it without another planning conversation.

## Immediate correction

Reconcile these known facts before dispatching successors:

- Sprint name is **AgentDb Foundation and Deterministic Event Capture**.
- Current AgentDb `main` starts at or after `a6eda15`.
- T01 is `Ready`.
- T06 depends on the complete upstream cogit-core T03-T05 amendment chain.
- T07 is cleanup after T05, not parallel startup work.
- T09 is the event-producer/fidelity authority ticket and may run alongside T01.
- AgentDb tickets are authoritative inside this repository; references to
  cogit-core tickets must include the repository name.
- The old cogit-core T07/T08 bootstrap assumptions are superseded by this
  existing repository and must not cause a second repository initialization.

## Ongoing responsibility

Update `README.md` whenever a ticket completes, a PR merges, or an external
dependency changes. Only T00 edits queue status cells or unlocks successors.

## Acceptance criteria

- [ ] The queue includes T00-T17 with exact dependencies and statuses.
- [ ] Every ticket names its target repository and can be executed independently.
- [ ] No two ticket references are ambiguous across `agent-db` and `cogit-core`.
- [ ] T07 is blocked until T05 preserves all useful Factory history.
- [ ] T10 is blocked until Slice A, normative refresh, and T09 are complete.
- [ ] Status cells reflect actual state after each completion event.
- [ ] Successors are unlocked only when all listed dependencies are `Done`.
- [ ] Evidence files exist for every completed ticket.
- [ ] Reconciliation evidence records exact commits/PRs rather than prose claims.

## Verification

- Validate every relative Markdown link under
  `docs/sprints/013-agentdb-foundation-and-deterministic-event-capture`.
- Compare each dependency in the queue with the corresponding ticket header.
- Run `git status --short --branch` and record the current commit.
- Write `evidence/T00.md` and stop; do not execute T01 or T09 from this ticket.
