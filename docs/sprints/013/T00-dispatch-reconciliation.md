# T00 — Reconcile queue after state changes

**Status:** Ready
**Type:** Control
**Effort:** S
**Repository:** `agent-db`
**Dependencies:** State-change event (ticket completion, external change)

## Purpose

Update the queue table in `README.md` whenever a ticket completes or an external
dependency changes. Only T00 edits status cells or unlocks successors.

## Acceptance criteria

- [ ] Status cells reflect actual state after each completion event.
- [ ] Successors are unlocked only when all listed dependencies are `Done`.
- [ ] Evidence files exist for every completed ticket.
