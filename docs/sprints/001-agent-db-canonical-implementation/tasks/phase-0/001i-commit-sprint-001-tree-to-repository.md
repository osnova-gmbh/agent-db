# 001I: Commit Sprint 001 tree to repository

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001A`](001a-bulk-rename-agent-core-to-core-in-all-sprint-001-task-files.md), [`001B`](001b-fix-normative-source-link-and-broken-markdown-links.md), [`001C`](001c-replace-schema-versions-references-with-normative-table-names.md), [`001H`](001h-reconcile-sprint-013-readme-with-current-repo-state.md)  
**Unlocks:** [`001J`](001j-implement-task-manifest-compiler.md), [`001K`](001k-implement-dag-graph-validator.md), [`001L`](001l-implement-scheduler-workflow.md)

## Objective

The 918-file Sprint 001 tree (`docs/sprints/001-agent-db-canonical-implementation/`) is currently untracked. Factory Actions workflows cannot read untracked files. Commit the corrected tree to `main` via a PR so it becomes the authoritative dispatch baseline.

## Scope

### In scope

1. Stage all files under `docs/sprints/001-agent-db-canonical-implementation/` including the new `phase-0/` tickets.
2. Stage the updated Sprint 013 README (from 001H).
3. Create a PR with title: "docs: commit Sprint 001 canonical backlog (corrected)".
4. PR body references tickets 001A–001H as prerequisites completed in this batch.

### Out of scope

- Implementing the scheduler (separate tickets).
- Deleting any Sprint 013 files.
- Adding frontmatter (001E depends on this being committed first, but can run on the same branch).

## Acceptance criteria

- [ ] `git ls-files docs/sprints/001-agent-db-canonical-implementation/` shows 918+ tracked files.
- [ ] `rg "agent_core" docs/sprints/001-agent-db-canonical-implementation/tasks/` returns zero matches.
- [ ] All links in the overview and registry resolve.
- [ ] Sprint 013 README is updated.
- [ ] PR passes CI.
