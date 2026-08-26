---
id: 001AA
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies:
  - 001Y
unlocks: []
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001AA: Finalize 001C ledger split and merge PR #58

**Phase:** 0 — Pre-dispatch cleanup  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001Y`  
**Dependencies:** [`001Y`](001y-fix-duplicate-fr-065-leaf-identity.md)  
**Unlocks:** [`001D`](001d-fix-phase-inversion-and-materialize-gate-membership.md)

## Context

Draft [PR #58](https://github.com/osnova-gmbh/agent-db/pull/58) (branch
`codex/issue-57-32983080399-1`) implements the `001C` ticket: separate
`schema_versions` into `core.schema_migrations` + `core.component_versions`.
The factory produced 23 changed files (+468/−52). The PR is structurally
correct but has unresolved issues that must be fixed before merge.

## Known issues in PR #58

1. **`A-012` filename still contains `schema-versions`.**
   Path: `a-012-create-schema-versions-with-component-version-migration-checksum-applied.md`.
   The `001C` contract says titles and filenames must preserve the semantic split.
   Rename to reflect both ledgers (e.g.
   `a-012-create-schema-migrations-and-component-versions-ledgers.md`).

2. **`schema_versions` references remain on `main`.**
   Found in `A-DB-002` through `A-DB-013`, `G-INV-001`, and Phase A README.
   Some may be canonical excerpts (allowed if quoting spec history); others are
   stale and must become `schema_migrations` or `component_versions` per the
   001C scope rules.

3. **Evidence claim `obsoleteCanonicalSchemaVersionsExecutableMatches: 0`.**
   The `001c-ledger-split.json` asserts zero leftover executable matches. Verify
   post-merge with `rg schema_versions` scoped to A–G executable tickets
   (exclude Phase 0 contract text and historical prose).

4. **FR-065 collision.** If `001Y` changes `E-FR-065`, verify the `001C`
   evidence still checksums correctly against `001V-E`.

## Required actions

1. Review every file in PR #58 against the `001C` acceptance criteria (lines
   109–128 of the ticket).
2. Fix items 1–3 above. Push fixes to the PR branch or open a fresh PR.
3. Run the `001C` post-merge verification:
   ```powershell
   rg 'schema_versions' docs/sprints/001-agent-db-canonical-implementation/tasks/phase-{a,b,c,d,e,f,g}/ --glob '*.md' -l
   ```
   Each hit must be classified as historical/contract text or fixed.
4. Confirm `A-DB-001` owns only `core.schema_migrations` and `A-DB-053` owns
   only `core.component_versions`.
5. Confirm `A-012` is an aggregate with `requiredLeaves: [A-DB-001, A-DB-053]`
   and no combined-ledger semantics.
6. Merge with `gh pr ready 58 && gh pr merge 58 --admin --merge`.

## Acceptance criteria

- [ ] `A-012` filename no longer contains `schema-versions`.
- [ ] `rg schema_versions` over Phase A–G executable tickets returns zero
      hits (excluding quoted spec history and Phase 0 contracts).
- [ ] `A-DB-001` title/objective references only `core.schema_migrations`.
- [ ] `A-DB-053` title/objective references only `core.component_versions`.
- [ ] `001c-ledger-split.json` checksums match consumed `001T`/`001V`/`001W`/`001A`
      evidence on the merged tree.
- [ ] `001U` sequence validator still passes after merge.
- [ ] PR is merged to `main`.

## Out of scope

- README, registry, count, or gate-list updates (owned by `001X`).
- Implementing the actual SQL migrations (Phase A work).
