# 001B: Fix normative source link and broken Markdown links

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** —  
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

Fix the four broken links identified in the Sprint 001 documentation tree. The overview file cites a nonexistent normative source and uses incorrect relative paths.

## Scope

### In scope

Fix these four links:

1. **`001-agent-db-canonical-implementation.md` line 4** — normative source link `../agent-db/agent.db -- full spec.md` points to a nonexistent file. Replace with: `docs/normative/012-agent-db.md` (the authoritative in-repo copy). Add a note that section/line numbers in ticket excerpts refer to the consolidated specification and may need reverification.

2. **`001-agent-db-canonical-implementation.md` line 8** — task registry link uses `001-agent-db-canonical-implementation/tasks/README.md` (repeats sprint directory). Change to `tasks/README.md`.

3. **`001-agent-db-canonical-implementation.md` line 9** — architecture contract link uses `001-agent-db-canonical-implementation/architecture-boundaries.md`. Change to `architecture-boundaries.md`.

4. **`tasks/README.md` line 6** — back-link uses `../../001-agent-db-canonical-implementation.md`. Change to `../001-agent-db-canonical-implementation.md`.

### Out of scope

- Reverifying all 908 ticket excerpt line numbers against `docs/normative/`.
- Changing any task file content beyond these four links.

## Acceptance criteria

- [ ] All four links resolve to existing files when followed from their containing file.
- [ ] `normative source` line in the overview points to `docs/normative/012-agent-db.md`.
- [ ] No new broken relative links introduced.
