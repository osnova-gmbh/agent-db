# 001D: Fix B-FR-019 phase inversion and materialize phase gate membership

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** —  
**Unlocks:** [`001E`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md), [`001I`](001i-commit-sprint-001-tree-to-repository.md)

## Objective

Fix the one known phase-dependency inversion and define explicit gate membership so the DAG scheduler can enforce phase ordering deterministically.

## Scope

### In scope

1. **Fix B-FR-019:** This Phase B requirement-verification ticket depends on `C-041` (Phase C). Either:
   - Move `B-FR-019` to Phase C (rename file, update registry), or
   - Change its `executionPhase` to C in frontmatter while keeping its parent link to Phase B gate, or
   - Remove the `C-041` dependency if the ticket can be satisfied with Phase B evidence alone.
     Choose the option that preserves the requirement's intent with the least disruption.

2. **Materialize phase gate membership:** For each of the 7 phase-exit gates (A-106, B-083, C-048, D-064, E-051, F-034, G-072), add a `gate_members` section listing every mandatory non-optional same-phase task that must complete before the gate can run. The audit found 174 tasks missing from gate transitive closures. List them explicitly.

### Out of scope

- Adding frontmatter (that's 001E).
- Fixing dependency ranges (that's 001F).
- Implementing the scheduler itself.

## Acceptance criteria

- [ ] No phase inversion exists: no Phase X task depends on a Phase Y task where Y > X, unless explicitly marked with an `executionPhase` override.
- [ ] Each gate file contains a complete `gate_members` list covering all mandatory same-phase tasks.
- [ ] The 57 roadmap tasks and 117 verification leaves identified as missing from gate closures are now included.
