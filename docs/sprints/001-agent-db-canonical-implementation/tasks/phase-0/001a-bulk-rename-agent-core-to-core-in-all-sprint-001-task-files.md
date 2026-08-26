---
id: 001A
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
  - 001W
unlocks:
  - 001C
  - 001X
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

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
- Treat checksummed predecessor evidence, allocation maps, operation ledgers,
  and manifests as validation-only inputs. If one contains the legacy
  identifier, fail and reopen its producing ticket; never mutate bytes already
  consumed by `001T`, `001U`, `001V`, `001W`, or another downstream checksum.
- Classify every literal match before editing. In executable contracts,
  canonical excerpts, examples, and SQL, replace the exact legacy identifier
  with `core`. In control-plane or historical prose that names the obsolete
  spelling only to prohibit, detect, or describe it, reword the sentence so a
  blind replacement cannot create a false “`core` is stale” or
  “`core`-to-`core`” claim.
- Preserve surrounding text and qualification so a legacy
  `<schema>.tenants` reference becomes `core.tenants`.
- Record the dynamically discovered files and match count before the edit, then
  rerun the same search after the edit.
- Persist
  `tasks/phase-0/evidence/001a-protected-schema-normalization.json` with the
  inspected commit, consumed `001W` evidence checksum, pre/post match
  inventories, and every replacement operation. Record paths, classifications,
  and counts without copying the prohibited literal or matched snippets into
  the evidence itself. A zero-operation final pass is valid only when the
  pre-edit inventory is already empty and the evidence records the earlier
  `9e20928` pass.

### Out of scope

- Any file outside
  `docs/sprints/001-agent-db-canonical-implementation/`.
- Any predecessor evidence, allocation map, operation ledger, stage-policy
  seed, or other checksummed handoff. Those files are immutable after their
  producer completes.
- Renaming `@agentdb/db-core` or other package identifiers that already use the
  canonical name.
- Changing role names such as `agentdb_coordinator` or `agentdb_api`.
- Rewording prose beyond the minimum needed to remove a control-plane or
  historical self-reference without changing its meaning.

## Implementation steps

1. Confirm `001W` and all of its transitive dependencies are complete, then set
   the Sprint 001 directory as the only edit root.
2. Use `rg -l 'agent[_]core' <sprint-root>` or an equivalent recursive,
   text-safe search to build the input file list dynamically. Partition matches
   into mutable documentation/task sources and immutable predecessor handoffs;
   abort on any immutable match.
3. Replace each executable-contract match with `core` and minimally reword each
   classified control-plane/historical match; do not apply a broad `agent` or
   `*_core` rewrite.
4. Inspect the diff to prove every changed hunk is either the one-token
   substitution or a classified self-reference reword, and every changed file
   is under the Sprint 001 root.
5. Rerun the recursive search and retain the command result as completion
   evidence.
6. Write the deterministic evidence JSON and fail if its post-edit inventory is
   non-empty or an operation points outside the Sprint 001 root.

## Acceptance criteria

- [ ] The pre-edit inventory and match count were calculated from the current
      Sprint 001 tree rather than copied from a ticket or README.
- [ ] `rg -n 'agent[_]core' docs/sprints/001-agent-db-canonical-implementation/`
      returns no matches.
- [ ] The zero-match check covers the whole Sprint 001 directory, including
      Phase 0, overview, architecture, READMEs, and gate material.
- [ ] No checksummed predecessor handoff was edited; any legacy match in one
      fails the ticket and identifies its producer.
- [ ] Every protected platform-schema reference now uses `core`, consistent
      with specification 1.1 §6.1 and §35 decision 3.
- [ ] The task diff contains no change outside the Sprint 001 root and no change
      other than the exact replacement or a recorded control-plane/historical
      self-reference reword.
- [ ] The evidence JSON checksums the completed `001W` handoff, records both
      dynamic inventories and every replacement, and explains a zero-operation
      final pass by referencing the earlier mechanical pass.
