# 001J: Implement task manifest compiler

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001E`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md), [`001F`](001f-expand-unicode-range-dependencies-into-explicit-arrays.md), [`001G`](001g-add-resource-lock-declarations-to-task-frontmatter.md), [`001I`](001i-commit-sprint-001-tree-to-repository.md)  
**Unlocks:** [`001K`](001k-implement-dag-graph-validator.md), [`001L`](001l-implement-scheduler-workflow.md)

## Objective

Build a script that reads all 908 task YAML frontmatters and produces a single `sprint-manifest.json` file that the scheduler workflow can load.

## Scope

### In scope

Create `scripts/sprint-dag/parse-tasks.mjs` (Node.js 22, no external dependencies beyond `js-yaml`):

1. Glob all `docs/sprints/001-agent-db-canonical-implementation/tasks/**/*.md`.
2. Parse YAML frontmatter from each file.
3. Validate required fields: `id`, `phase`, `kind`, `optional`, `executionMode`, `dependencies`, `resources`.
4. Emit `sprint-manifest.json` to `docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json`:

```json
{
  "version": 1,
  "generatedAt": "2026-08-25T14:00:00Z",
  "totalTasks": 908,
  "tasks": {
    "A-018": {
      "id": "A-018",
      "file": "tasks/phase-a/a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md",
      "phase": "A",
      "executionPhase": "A",
      "kind": "implementation",
      "optional": false,
      "executionMode": "agent",
      "dependencies": ["A-015"],
      "resources": ["migration:core"],
      "gateMemberships": ["A-106"]
    }
  },
  "edges": [["A-015", "A-018"]],
  "phases": ["0", "A", "B", "C", "D", "E", "F", "G"],
  "gates": {
    "A": "A-106",
    "B": "B-083",
    "C": "C-048",
    "D": "D-064",
    "E": "E-051",
    "F": "F-034",
    "G": "G-072"
  }
}
```

5. Exit non-zero if any frontmatter is missing required fields or references a nonexistent task ID.

### Out of scope

- Graph cycle detection (001K).
- Phase inversion detection (001K).
- Scheduler logic (001L).

## Acceptance criteria

- [ ] `node scripts/sprint-dag/parse-tasks.mjs` exits 0 and produces `sprint-manifest.json`.
- [ ] JSON is valid and parseable.
- [ ] Total task count matches glob count.
- [ ] Edge count matches sum of all `dependencies` arrays.
- [ ] Script runs in < 5 seconds on the 908-file tree.
