# 001E: Add machine-readable YAML frontmatter to all 908 task files

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001A`](001a-bulk-rename-agent-core-to-core-in-all-sprint-001-task-files.md), [`001C`](001c-replace-schema-versions-references-with-normative-table-names.md), [`001D`](001d-fix-phase-inversion-and-materialize-gate-membership.md)  
**Unlocks:** [`001F`](001f-expand-unicode-range-dependencies-into-explicit-arrays.md), [`001G`](001g-add-resource-lock-declarations-to-task-frontmatter.md), [`001J`](001j-implement-task-manifest-compiler.md)

## Objective

Add a YAML frontmatter block to every task file so the DAG scheduler can parse task metadata without fragile Markdown regex. Currently all metadata is in unstructured Markdown headers.

## Scope

### In scope

Write a script that reads each of the 908 task `.md` files, extracts the existing metadata from the Markdown headers (Phase, Kind, Optional, Status, Dependencies, Unlocks, Parent), and prepends a structured YAML frontmatter block:

```yaml
---
id: A-018
phase: A
executionPhase: A
kind: implementation
optional: false
executionMode: agent  # agent | aggregate | gate
dependencies:
  - A-015
unlocks:
  - A-028
  - A-031
parent: null
requiredLeaves: []
gateMemberships:
  - A-106
resources: []  # populated by 001G
---
```

Rules:
- `id`: extracted from filename or first heading.
- `phase`: from the Phase line.
- `executionPhase`: same as `phase` unless overridden (B-FR-019 fix from 001D).
- `kind`: from Kind line, normalized to lowercase.
- `optional`: boolean from Optional line.
- `executionMode`: `agent` for leaf/implementation/schema-leaf/command-leaf/api-resource/adapter/spike/test, `aggregate` for integration/coordination, `gate` for gate.
- `dependencies`: explicit array of IDs (ranges NOT expanded here — that's 001F).
- `unlocks`: as listed (derived, not authoritative).
- `parent`: from Parent field if present.
- `requiredLeaves`: from "Required leaf tickets" body section if present.
- `gateMemberships`: which gate(s) this task belongs to (from 001D output).
- `resources`: empty array, populated later by 001G.

### Out of scope

- Expanding ranges (001F).
- Adding lock metadata (001G).
- Validating the graph (001K).
- Changing any ticket prose content.

## Acceptance criteria

- [ ] All 908 task files have valid YAML frontmatter between `---` delimiters.
- [ ] `yq '.id' < any-task.md` returns the correct task ID for every file.
- [ ] Existing Markdown body content is preserved verbatim below the frontmatter.
- [ ] A simple `node scripts/sprint-dag/parse-tasks.mjs` can load all 908 frontmatters without error.
