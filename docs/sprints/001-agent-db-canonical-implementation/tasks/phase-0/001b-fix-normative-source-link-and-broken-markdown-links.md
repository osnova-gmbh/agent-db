# 001B: Fix normative source link and broken Markdown links

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001P` synchronizes specification 1.1

**Dependencies:** [`001P`](001p-synchronize-consolidated-agentdb-specification-v1-1.md)

**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

Point Sprint 001 at the pinned consolidated specification 1.1 and fix the
broken relative links identified in the documentation tree.

## Scope

### In scope

Verify or fix these four links:

1. **`001-agent-db-canonical-implementation.md` normative source** — point to
   `docs/normative/agent.db -- full spec.md`, version `1.1`, consolidated
   2026-08-25. State that embedded A–G excerpts are non-authoritative until
   `001V` completes.

2. **`001-agent-db-canonical-implementation.md` line 8** — task registry link uses `001-agent-db-canonical-implementation/tasks/README.md` (repeats sprint directory). Change to `tasks/README.md`.

3. **`001-agent-db-canonical-implementation.md` line 9** — architecture contract link uses `001-agent-db-canonical-implementation/architecture-boundaries.md`. Change to `architecture-boundaries.md`.

4. **`tasks/README.md` line 6** — back-link uses `../../001-agent-db-canonical-implementation.md`. Change to `../001-agent-db-canonical-implementation.md`.

### Out of scope

- Reverifying A–G ticket excerpts against specification 1.1; `001V` owns that
  semantic pass.
- Changing any task file content beyond these four links.

## Acceptance criteria

- [ ] All four links resolve to existing files when followed from their containing file.
- [ ] The overview points to `docs/normative/agent.db -- full spec.md` and
      declares version 1.1 dated 2026-08-25.
- [ ] The overview states that old excerpts are non-authoritative until `001V`.
- [ ] No new broken relative links introduced.
