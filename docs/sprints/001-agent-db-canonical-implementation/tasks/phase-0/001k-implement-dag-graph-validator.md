# 001K: Implement DAG graph validator

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001J`](001j-implement-task-manifest-compiler.md)  
**Unlocks:** [`001L`](001l-implement-scheduler-workflow.md)

## Objective

Build a script that loads `sprint-manifest.json`, validates graph integrity, and produces a diagnostic report. This prevents dispatching tasks into a broken DAG.

## Scope

### In scope

Create `scripts/sprint-dag/validate-graph.mjs`:

1. Load `sprint-manifest.json`.
2. Build an adjacency list (forward and reverse).
3. Run Kahn's algorithm. Reject if any cycle is detected; report the cycle.
4. Verify no phase inversion exists: for every edge (A → B), `phaseOrder(A.executionPhase) <= phaseOrder(B.executionPhase)`.
5. Verify every gate's `gateMemberships` set is complete: every mandatory task in that phase must belong to at least one gate.
6. Verify no dangling references: every ID in any `dependencies` array must exist as a key in `tasks`.
7. Compute and print metrics:
   - Max depth (longest path).
   - Maximum parallelism (widest topological layer).
   - Critical-path tasks.
   - Orphaned tasks (no dependencies AND not depended upon).
8. Exit 0 if valid. Exit 1 with specific error messages if invalid.

### Out of scope

- Implementing the scheduler (001L).
- Fixing detected issues (humans/agents use output to guide fixes).

## Acceptance criteria

- [ ] `node scripts/sprint-dag/validate-graph.mjs` exits 0 on the corrected manifest.
- [ ] When given a manifest with an injected cycle, it exits 1 and names the cycle members.
- [ ] When given a phase inversion, it exits 1 and names the violating edge.
- [ ] Reports max depth, max parallelism, and critical path length.
- [ ] Runs in < 2 seconds.
