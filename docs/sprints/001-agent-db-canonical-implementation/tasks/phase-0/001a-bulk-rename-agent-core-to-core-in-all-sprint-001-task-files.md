# 001A: Normalize the protected schema name across Sprint 001

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001W` completes
**Dependencies:** `001W`
**Unlocks:** [`001C`](001c-replace-schema-versions-references-with-normative-table-names.md), [`001X`](001x-reconcile-ticket-counts-readmes-registries-gate-lists.md)

## Objective

Replace the legacy protected-schema identifier matched by `agent[_]core` with
`core` everywhere under
`docs/sprints/001-agent-db-canonical-implementation/`. Canonical AgentDb
Specification 1.1
([`docs/normative/agent.db -- full spec.md`](../../../../normative/agent.db%20--%20full%20spec.md),
§6.1 and §35 decision 3) defines the shared platform schema as `core`.

An early mechanical pass merged in commit `9e20928` before `001W` and its
semantic predecessors. That pass corrected the then-current files but cannot
complete this ticket: regenerated or split tickets may reintroduce the legacy
identifier. Re-run the dynamic normalization in its declared post-`001W`
position and validate the settled tree.

## Scope

### In scope

- Wait for `001W` and its transitive semantic-regeneration dependencies so all
  ticket additions, splits, profile assignments, and other semantic mutations
  have settled before the sprint-wide rename.
- Discover the work set at execution time by searching the entire Sprint 001
  directory. Do not assume a file count, extension, phase list, or `tasks/`
  boundary.
- Replace only the exact legacy identifier in every matching text file,
  including the overview, architecture boundaries, READMEs, task files, Phase 0
  tickets, gate material, examples, SQL excerpts, and generated textual
  manifests.
- Preserve surrounding text and qualification so a legacy
  `<schema>.tenants` reference becomes `core.tenants`.
- Record the dynamically discovered files and match count before the edit, then
  rerun the same search after the edit.

### Out of scope

- Any file outside
  `docs/sprints/001-agent-db-canonical-implementation/`.
- Renaming `@agentdb/db-core` or other package identifiers that already use the
  canonical name.
- Changing role names such as `agentdb_coordinator` or `agentdb_api`.
- Rewording prose beyond the exact identifier replacement.

## Implementation steps

1. Confirm `001W` and all of its transitive dependencies are complete, then set
   the Sprint 001 directory as the only edit root.
2. Use `rg -l 'agent[_]core' <sprint-root>` or an equivalent recursive,
   text-safe search to build the input file list dynamically.
3. Replace each exact match with `core`; do not apply a broad `agent` or
   `*_core` rewrite.
4. Inspect the diff to prove every changed hunk is the same one-token
   substitution and every changed file is under the Sprint 001 root.
5. Rerun the recursive search and retain the command result as completion
   evidence.

## Acceptance criteria

- [ ] The pre-edit inventory and match count were calculated from the current
      Sprint 001 tree rather than copied from a ticket or README.
- [ ] `rg -n 'agent[_]core' docs/sprints/001-agent-db-canonical-implementation/`
      returns no matches.
- [ ] The zero-match check covers the whole Sprint 001 directory, including
      Phase 0, overview, architecture, READMEs, and gate material.
- [ ] Every protected platform-schema reference now uses `core`, consistent
      with specification 1.1 §6.1 and §35 decision 3.
- [ ] The task diff contains no change outside the Sprint 001 root and no change
      other than the exact identifier replacement.
