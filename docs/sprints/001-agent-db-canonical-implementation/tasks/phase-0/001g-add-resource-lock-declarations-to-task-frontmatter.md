# 001G: Add resource lock declarations to task frontmatter

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready`  
**Dependencies:** [`001E`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md)  
**Unlocks:** [`001J`](001j-implement-task-manifest-compiler.md)

## Objective

Tasks that edit shared files (migrations, state machines, golden fixtures, generated contracts, OpenAPI) must declare exclusive resource locks so the scheduler prevents concurrent editing collisions. Currently no task file declares which shared resources it writes.

## Scope

### In scope

Populate the `resources` array in each task's YAML frontmatter with exclusive lock keys. Derive from the ticket's "Expected artifacts", "Parallelization and file ownership", and scope sections.

Standard lock key vocabulary:

| Key pattern            | Example      | Meaning                                   |
| ---------------------- | ------------ | ----------------------------------------- |
| `migration:core`       | A-018        | Adds/edits a `migrations/core/*.sql` file |
| `migration:queue`      | B-040        | Edits queue migration                     |
| `contract:openapi`     | A-084, A-086 | Edits generated OpenAPI spec              |
| `contract:json-schema` | A-084        | Edits SDK JSON Schema                     |
| `fixture:golden`       | D-046, D-047 | Edits golden-case dataset                 |
| `state-machine:<name>` | C-033        | Edits a state machine definition          |
| `workflow:factory`     | 001L, 001M   | Edits `.github/workflows/`                |
| `manifest:pnpm-lock`   | A-003        | Edits `pnpm-lock.yaml`                    |
| `seed:<name>`          | A-059, A-105 | Edits seed/catalog data                   |

Rules:

- A task with no shared-file writes gets `resources: []`.
- Schema-leaf tasks that add a single new migration file get `migration:core`.
- Command-leaf tasks that don't edit migrations get `resources: []`.
- Multiple locks are allowed per task.

### Out of scope

- Inventing new lock keys beyond the vocabulary above.
- Implementing lock acquisition in the scheduler (that's 001L).

## Acceptance criteria

- [ ] Every task that adds a migration file declares `migration:core` or `migration:queue`.
- [ ] Every task that edits OpenAPI declares `contract:openapi`.
- [ ] Tasks with `resources: []` do not mention migration/contract/fixture editing in their scope.
- [ ] The manifest compiler (001J) can read all `resources` arrays without error.
