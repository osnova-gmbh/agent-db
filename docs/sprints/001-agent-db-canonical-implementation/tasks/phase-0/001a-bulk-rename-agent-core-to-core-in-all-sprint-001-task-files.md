# 001A: Bulk-rename `core` to `core` in all Sprint 001 task files

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** —  
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

Replace every occurrence of `core` with `core` across all 908 task files under `docs/sprints/001-agent-db-canonical-implementation/tasks/`. The normative Proposal 012 (`docs/normative/012-agent-db.md`) declares "`core` replaces `core`"; `init-slice-a.md` and `README.md` both lock the protected platform schema as `core`. The Sprint 001 tickets were generated from an earlier draft that used the old name.

## Scope

### In scope

- Find and replace the string `core` with `core` in every `.md` file under `docs/sprints/001-agent-db-canonical-implementation/tasks/`.
- Include titles, acceptance criteria, canonical excerpts, SQL samples, and scope sections.
- Preserve surrounding context (e.g. `core.tenants` → `core.tenants`).

### Out of scope

- Renaming `@agentdb/db-core` or any TypeScript/package references (those are already correct).
- Changing `agentdb_coordinator`, `agentdb_api`, etc. (those are role names, not schema names).
- Editing tracked Sprint 013 files.

## Acceptance criteria

- [ ] `rg "core" docs/sprints/001-agent-db-canonical-implementation/tasks/` returns zero matches.
- [ ] No ticket title, acceptance line, or SQL excerpt references `core`.
- [ ] No other text was changed besides the `core` → `core` replacement.

## Implementation notes

A single `find . -name '*.md' -exec sed -i 's/core/core/g' {} +` or equivalent script suffices. Verify with grep afterward.
