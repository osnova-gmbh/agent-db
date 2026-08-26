---
id: 001Z
phase: '0'
stage: null
executionPhase: '0'
kind: quality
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

# 001Z: Replace placeholder validation commands with real acceptance gates

**Phase:** 0 — Pre-dispatch cleanup  
**Kind:** `quality`  
**Optional:** `no`  
**Status:** `blocked` on `001Y`  
**Dependencies:** [`001Y`](001y-fix-duplicate-fr-065-leaf-identity.md)  
**Unlocks:** [`001D`](001d-fix-phase-inversion-and-materialize-gate-membership.md)

## Problem

`001U` requires every trace and QA leaf to carry a "concrete PowerShell/Node
acceptance command" that validates evidence. The factory produced `G-QA-030`
through `G-QA-051`, all FR/NFR/DEC/PRO leaves, and several gate aggregates
with commands that only check file existence:

```javascript
node -e "const fs=require('node:fs');if(!fs.existsSync('<own-file>'))process.exit(1)"
```

These commands pass trivially if the ticket file exists and fail only if it is
deleted. They would not fail if the implementation were wrong in any way. This
violates `001U`'s acceptance standard and provides zero verification value for
downstream Phase A–G implementation.

## Scope of the problem

- All 22 `G-QA-030` through `G-QA-051` files.
- All `G-FR-*`, `G-NFR-*`, `G-DEC-*`, `G-PRO-*` trace leaves (sampled;
  pattern is consistent).
- Gate aggregates `G-063`, `G-064`, `G-065`, `G-067`, `G-070`.

## Required fix

For each affected file, replace the `existsSync` / `includes` command with one
of:

1. **Named test command** — a command that will run the focused test once
   implementation exists and fail closed ("command not found" / non-zero) until
   then. Pattern:

   ```powershell
   pnpm exec vitest run --reporter=verbose "src/tests/<obligation>.test.ts"
   ```

2. **Structural assertion** — a command that inspects the file body for
   implementation-specific evidence beyond its own existence. Pattern:

   ```powershell
   node -e "const fs=require('fs');const b=fs.readFileSync('<path>','utf8');if(!b.includes('## Evidence'))process.exit(1);if(!b.match(/exit.code.*0/))process.exit(1)"
   ```

3. **Deferred with fail-closed marker** — if the test cannot be named yet,
   write an explicit `exit 1` with a comment explaining what must replace it:
   ```powershell
   node -e "throw new Error('001Z: replace with focused test for <obligation>')"
   ```
   This preserves the "would fail if wrong" invariant.

Option 3 is the minimum bar. Options 1 and 2 are preferred where the
implementation ticket is sufficiently scoped.

## Acceptance criteria

- [ ] No `G-QA-*`, `G-FR-*`, `G-NFR-*`, `G-DEC-*`, `G-PRO-*`, or gate
      aggregate file contains `existsSync` in its validation command block.
- [ ] Every replaced command either (a) names a real test path that will fail
      until implementation, or (b) unconditionally throws with a descriptive
      message identifying the obligation.
- [ ] The `001U` stale-count scan still passes (no "48/12/21" strings).
- [ ] No file outside `tasks/phase-g/` is edited.
- [ ] Evidence: a count of files changed and the replacement pattern used.

## Out of scope

- Implementing the tests themselves (that is Phase A–G work).
- Editing Phase 0 evidence JSONs (checksums are not affected; only markdown
  body validation blocks change).
- Changing ticket semantics, dependencies, or stage assignments.
