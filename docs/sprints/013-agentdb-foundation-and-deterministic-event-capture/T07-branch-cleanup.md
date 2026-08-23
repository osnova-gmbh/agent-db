# T07 — Delete stale Factory branches

**Status:** Blocked
**Type:** Cleanup
**Effort:** S
**Repository:** `agent-db`
**Dependencies:** T05

## User story

As a repository maintainer, I want the ~20 stale Factory branches removed so
the branch list reflects only active work.

## Context

- The Factory run created `factory-dev/*` and `factory-task/*` branches.
- All useful work has been merged to `main` via the integration branch reconciliation.
- The branches have no remote and serve only as local provenance.
- Do not delete them before T05 proves the reconciled implementation and its
  evidence are complete.

## Acceptance criteria

- [ ] All `factory-dev/*` and `factory-task/*` branches are deleted.
- [ ] `main` is the only remaining branch.
- [ ] `git log --all --oneline` shows no orphaned commits beyond what's
      reachable from `main`.
- [ ] No data loss — the merge commit on `main` preserves full history.
- [ ] T05 evidence is committed before any branch is deleted.

## Implementation guidance

```powershell
git branch | Select-String "factory-" | ForEach-Object { git branch -D $_.Line.Trim() }
```

- Verify `git branch` shows only `* main` afterward.
- Record deleted branch names in evidence.
