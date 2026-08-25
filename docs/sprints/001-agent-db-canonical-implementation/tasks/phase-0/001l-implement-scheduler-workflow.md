# 001L: Implement GitHub Actions scheduler workflow

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001J`](001j-implement-task-manifest-compiler.md), [`001K`](001k-implement-dag-graph-validator.md), [`001I`](001i-commit-sprint-001-tree-to-repository.md)  
**Unlocks:** [`001M`](001m-implement-worker-workflow.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Build a GitHub Actions workflow that acts as the DAG scheduler. It computes the "ready frontier" (tasks with all dependencies satisfied) and dispatches them to the worker workflow. It runs on a schedule, on push to main (when PRs merge), and on manual trigger.

## Scope

### In scope

Create `.github/workflows/sprint-001-scheduler.yml`:

**Triggers:**

- `schedule: cron '*/10 * * * *'` (every 10 minutes).
- `push` to `main` (when a task-PR merges).
- `workflow_dispatch` with optional `dry_run: boolean` input.

**State management:**
State is a JSON file committed to the repository at `docs/sprints/001-agent-db-canonical-implementation/state.json`:

```json
{
  "version": 1,
  "updatedAt": "2026-08-25T14:00:00Z",
  "taskStates": {
    "A-018": {
      "status": "completed",
      "pr": 42,
      "completedAt": "2026-08-25T13:00:00Z"
    },
    "A-019": {
      "status": "dispatched",
      "runId": 12345678,
      "dispatchedAt": "2026-08-25T13:30:00Z"
    }
  }
}
```

Valid statuses: `pending`, `dispatched`, `completed`, `failed`, `skipped`.

**Algorithm:**

1. Load `sprint-manifest.json` and `state.json`.
2. For each task still `pending`:
   - Check if all `dependencies` are `completed` or `skipped`.
   - Check if no `resources` conflict with a currently-dispatched task.
   - If both pass → add to `readySet`.
3. For the `readySet`, respect `max_concurrent` limit (default 5).
4. For each task in the ready batch:
   - Dispatch `sprint-task-worker.yml` via `workflow_dispatch`.
   - Mark as `dispatched` in state.
5. Commit updated `state.json` back to `main`.
6. If `dry_run`, log the ready set but don't dispatch.

**Concurrency:**

- Use a GitHub Actions concurrency group `sprint-scheduler` with `cancel-in-progress: false` to prevent simultaneous scheduler runs.

**Labels:**

- Apply label `sprint-001/phase-A` etc. to dispatched issues/PRs for filtering.

### Out of scope

- The worker workflow logic (001M).
- Handling manual overrides (skip, retry) beyond reading `state.json`.
- Dashboard UI.

## Acceptance criteria

- [ ] Workflow file is valid YAML and passes `actionlint`.
- [ ] `dry_run` mode outputs the ready frontier without dispatching.
- [ ] State file updates are atomic (single commit per scheduler run).
- [ ] Resource lock conflicts prevent double-dispatch.
- [ ] `max_concurrent` respected (no more than 5 dispatches per run).
- [ ] Concurrency group prevents race conditions between scheduler runs.
