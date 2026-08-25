# Phase 0 — Pre-dispatch Reconciliation

**Purpose:** Cut over to canonical specification 1.1, reconcile the generated
backlog, add machine-readable metadata, and implement the DAG scheduler before
dispatching any Phase A task.

**Total tickets:** 16

**Mandatory:** 15

**Optional:** 1 (001N)

## Dependency graph

```
001P → 001B
001A + 001B + 001C + 001H → 001I
001A + 001C + 001D → 001E → 001F + 001G
001E + 001F + 001G + 001I → 001J
001J → 001K → 001L → 001M → 001N → 001O
```

## Ticket registry

| ID   | Title                                      | Kind           | Deps                   | Status    |
| ---- | ------------------------------------------ | -------------- | ---------------------- | --------- |
| 001A | Bulk-rename `agent_core` to `core`         | implementation | —                      | ready     |
| 001B | Fix normative source link and broken links | implementation | 001P                   | blocked   |
| 001C | Replace `schema_versions` references       | implementation | —                      | ready     |
| 001D | Fix B-FR-019 inversion + gate membership   | implementation | —                      | ready     |
| 001E | Add YAML frontmatter to all 908 files      | implementation | 001A, 001C, 001D       | ready     |
| 001F | Expand Unicode range dependencies          | implementation | 001E                   | ready     |
| 001G | Add resource lock declarations             | implementation | 001E                   | ready     |
| 001H | Reconcile Sprint 013 README                | implementation | —                      | ready     |
| 001I | Commit Sprint 001 tree                     | implementation | 001A, 001B, 001C, 001H | ready     |
| 001J | Implement task manifest compiler           | implementation | 001E, 001F, 001G, 001I | ready     |
| 001K | Implement DAG graph validator              | implementation | 001J                   | ready     |
| 001L | Implement scheduler workflow               | implementation | 001J, 001K, 001I       | ready     |
| 001M | Implement worker workflow                  | implementation | 001L                   | ready     |
| 001N | Add branch protection + CODEOWNERS         | implementation | 001I                   | ready     |
| 001O | Dry-run scheduler + validate frontier      | implementation | 001L, 001M             | ready     |
| 001P | Synchronize canonical specification 1.1    | implementation | —                      | completed |

## Execution strategy

Phase 0 has its own internal DAG. `001P` is the authority cutover and must
precede `001B` and all semantic-regeneration work. The remaining dependency
graph will be expanded by tickets `001Q`–`001X` before implementation dispatch.

1. **Wave 1** (parallel): 001A, 001B, 001C, 001D, 001H
2. **Wave 2** (needs wave 1): 001E, 001I
3. **Wave 3** (needs 001E): 001F, 001G
4. **Wave 4** (needs waves 2-3): 001J
5. **Wave 5** (serial): 001K → 001L → 001M → 001N → 001O

Phase 0 can itself be dispatched through the existing `codex-factory.yml` since these tickets don't require the DAG scheduler (they build it). Use manual dispatch or a simple sequential script.
