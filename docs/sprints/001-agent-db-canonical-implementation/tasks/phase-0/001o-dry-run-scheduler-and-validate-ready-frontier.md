# 001O: Dry-run scheduler and validate first ready frontier

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001L`](001l-implement-scheduler-workflow.md), [`001M`](001m-implement-worker-workflow.md)  
**Unlocks:** Phase A dispatch

## Objective

Validate the entire Phase 0 pipeline end-to-end by running the scheduler in dry-run mode and confirming it produces the correct initial ready frontier.

## Scope

### In scope

1. Run `node scripts/sprint-dag/validate-graph.mjs` — must exit 0.
2. Run the scheduler workflow with `dry_run: true`.
3. Verify the ready frontier contains exactly the set of Phase A tasks with zero dependencies (the "roots" of Phase A):
   - Expected roots include: A-001, A-002, A-003, A-004, A-005, A-006, A-007, A-008, plus any other Phase A tasks whose `dependencies: []`.
4. Verify no task from Phase B+ appears in the ready set.
5. Verify resource lock logic: if two ready tasks share a resource, only one should be in the dispatch batch.
6. Document the ready frontier in a short report committed to `docs/sprints/001-agent-db-canonical-implementation/dispatch-log-000.md`.

### Out of scope

- Actually dispatching tasks (first real dispatch happens after this validation passes).
- Fixing any discovered issues (those become new tickets or re-opens of 001A–001N).

## Acceptance criteria

- [ ] Graph validator exits 0.
- [ ] Scheduler dry-run completes without error.
- [ ] Ready frontier contains only zero-dependency Phase A tasks.
- [ ] Resource lock filtering demonstrably works (migration:core tasks only dispatch one at a time).
- [ ] Dispatch log committed and readable.
