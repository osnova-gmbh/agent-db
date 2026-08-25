# 001H: Reconcile Sprint 013 README with current repo state

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** —  
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

Sprint 013's README (`docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/README.md`) claims "no pools, no HTTP, no probes" and lists T01/T02 as blocked. These are stale: PRs #10 and #11 merged dual pools and HTTP probes. Update the README to reflect reality so it stops misleading future agents.

## Scope

### In scope

1. Update "Current facts" section:
   - API and coordinator have dual pools (`@agentdb/platform-runtime/src/pools.ts`).
   - HTTP probes serve `/health`, `/ready`, `/version` (`services/api/src/main.ts`, `services/coordinator/src/main.ts`).
   - `gate-slice-a.mjs` queries live PG (gates 1–8 implemented).
   - Update commit pin to current `main` HEAD.

2. Update ticket queue status:
   - T01 → Done (merged in PR #10/#11).
   - T02 → Done (merged in PR #10/#11).
   - T04 → Done or mostly done (gate script queries live PG).
   - T03 → Ready (no longer blocked on T02).
   - T05 → Blocked on T03 only.

3. Add a note at the top: "Sprint 013 is the near-term execution queue. Sprint 001 is the long-horizon master backlog (untracked, not yet dispatch-ready)."

### Out of scope

- Implementing T03 (OpenAPI skeleton).
- Changing Sprint 013 ticket files themselves.
- Deleting Sprint 013.

## Acceptance criteria

- [ ] Sprint 013 README no longer claims "no pools, no HTTP, no probes."
- [ ] T01 and T02 are marked Done.
- [ ] T03 shows as Ready.
- [ ] Current commit pin matches `main` HEAD.
