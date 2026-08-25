# 001N: Add branch protection and CODEOWNERS

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `yes`  
**Status:** `ready`  
**Dependencies:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)  
**Unlocks:** [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Ensure that auto-generated PRs from the worker workflow cannot merge without CI passing and at least one approval. Add CODEOWNERS so critical paths (migrations, workflows, normative docs) have mandatory reviewers.

## Scope

### In scope

1. **Branch ruleset** (via GitHub UI or `gh api`):
   - Target: `main`.
   - Require status checks: `validate` (from task-worker), `lint`, `typecheck`.
   - Require 1 approval.
   - Dismiss stale reviews on push.
   - Require linear history (squash-merge only).

2. **CODEOWNERS** file at repo root:

   ```
   # Critical paths requiring human review
   migrations/              @{owner}
   .github/workflows/       @{owner}
   docs/normative/          @{owner}
   docs/sprints/*/state.json @{owner}
   ```

3. **Merge queue** (optional, enable if repo supports):
   - Batch size 3.
   - Merge method: squash.

### Out of scope

- Implementing auto-merge bots.
- Adding additional CI jobs beyond what already exists.

## Acceptance criteria

- [ ] PRs targeting `main` cannot merge without CI passing.
- [ ] PRs modifying migrations require owner approval.
- [ ] `CODEOWNERS` file exists and is syntactically valid.
