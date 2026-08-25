# 001C: Replace `schema_versions` references with normative table names

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** —  
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

The normative specification (`docs/normative/012-agent-db/03-schema.md` §3) and the live migrations use `schema_migrations` (runner ledger) and `component_versions` (release tracking). Sprint 001 tickets A-012 and A-DB-001 reference a single `schema_versions` table that does not exist in the normative or implemented schema.

Update all Sprint 001 task files to use the correct table names.

## Scope

### In scope

- Replace `schema_versions` with `schema_migrations` where the context is the migration runner ledger (idempotent re-application, checksum verification, applied-at timestamp).
- Where the context is component/release identity tracking (component, version, release identity), use `component_versions`.
- Update ticket A-012 and A-DB-001 titles, objectives, acceptance criteria, and canonical excerpts accordingly.
- If a ticket references both concepts, split the reference into both table names.

### Out of scope

- Changing the actual migration SQL (already correct in `migrations/core/000002__core_bootstrap_tables.sql`).
- Renaming the tickets themselves (IDs stay `A-012`, `A-DB-001`).

## Acceptance criteria

- [ ] `rg "schema_versions" docs/sprints/001-agent-db-canonical-implementation/tasks/` returns zero matches (unless quoting the old name for context).
- [ ] A-012 acceptance criteria references `schema_migrations` and `component_versions`.
- [ ] A-DB-001 title and objective reference the correct table(s).
