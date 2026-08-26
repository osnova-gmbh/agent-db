---
id: 001G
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
  - 001E
  - 001X
unlocks:
  - 001I
  - 001J
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001G: Add canonical shared-write locks and migration slots

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001E` and `001X` complete
**Dependencies:** [`001E`](001e-add-machine-readable-yaml-frontmatter-to-all-task-files.md), `001X`
**Unlocks:** [`001I`](001i-commit-sprint-001-tree-to-repository.md), [`001J`](001j-implement-task-manifest-compiler.md)

## Objective

Populate every ticket's `resources` and `migrationSlot` fields from its actual
write set so the scheduler serializes shared artifacts and migration allocation
without unnecessarily serializing unrelated work.

## Canonical context

Use AgentDb Specification 1.1,
[`docs/normative/agent.db -- full spec.md`](../../../../normative/agent.db%20--%20full%20spec.md),
including the immutable event-encoding fixtures, versioned state machines,
generated OpenAPI/SDK artifacts, and one-shot migration lifecycle. `001X` must
complete first so ticket identities and owned artifacts are stable.

## Scope

### Discover writes

For every dynamically discovered executable ticket, inspect its scope,
expected artifacts, implementation steps, tests, and parallelization/file
ownership section. Resolve named and globbed paths against the current
repository. Classify every file the ticket may create or modify as:

- ticket-private: no lock needed because no other ticket can own the path; or
- shared: every writer must declare a common exclusive lock key.

Do not infer `resources: []` from ticket kind alone. A command, test, aggregate,
or Phase 0 ticket can still write a generated contract, fixture, workflow,
manifest, state file, lockfile, or seed.

### Canonical lock vocabulary

Only these normalized key families are valid:

| Key pattern                   | Protects                                                                                                |
| ----------------------------- | ------------------------------------------------------------------------------------------------------- |
| `migration-sequence:<stream>` | Allocation and ordering for a migration stream such as `core`, `queue`, or a named tenant/module stream |
| `migration-slot:<slot>`       | The exact migration path/ordinal named by `migrationSlot`                                               |
| `contract:openapi`            | The canonical OpenAPI source and generated OpenAPI output                                               |
| `contract:json-schema`        | Shared JSON Schema sources and generated SDK schema output                                              |
| `fixture:event-encoding`      | Cross-language canonical event-envelope/hash fixtures                                                   |
| `state-machine:<name>`        | One named shared state-machine or policy-machine definition                                             |
| `workflow:<name>`             | One shared workflow, including factory and scheduler workflows                                          |
| `manifest:<name>`             | A generated manifest, including `sprint` and `normative` manifests                                      |
| `state:scheduler`             | Scheduler `state.json` and its atomic update/recovery path                                              |
| `normative:canonical-spec`    | `docs/normative/agent.db -- full spec.md`                                                               |
| `lockfile:pnpm`               | `pnpm-lock.yaml`                                                                                        |
| `seed:<name>`                 | One named shared seed, catalog, or baseline fixture set                                                 |

Names after `:` use lowercase kebab case, except that a `migration-slot:` suffix
must exactly equal its `migrationSlot` value and may therefore contain `/` or a
repository-relative path. A new key family requires an explicit change to this
ticket contract and the validator; agents may not create ad hoc synonyms such
as `openapi`, `golden`, `manifest:pnpm-lock`, or `workflow:all`.

### Migration slots

- Every ticket that creates or modifies a migration has one non-null,
  immutable `migrationSlot`, expressed as `<stream>/<zero-padded-ordinal>` or an
  already assigned repository-relative migration path.
- Its `resources` must contain both
  `migration-sequence:<stream>` and `migration-slot:<migrationSlot>`.
- Non-null migration slots are unique across executable tickets. A non-writing
  aggregate may reference child-owned slots in prose but keeps
  `migrationSlot: null` and does not claim a `migration-slot:*` lock.
- A ticket that does not write a migration has `migrationSlot: null` and no
  `migration-slot:*` key.
- Schema leaves, migrator tests, seeds, and aggregates must be classified by
  their real write paths rather than their kind. A read-only migration test does
  not claim a slot.

Example:

```yaml
resources:
  - migration-sequence:core
  - migration-slot:core/000018
migrationSlot: core/000018
```

### Shared-write validation

Build a deterministic write-set report keyed by normalized repository path.
For every path with more than one potential writer:

1. all writers must declare at least one common lock that canonically protects
   that path;
2. all writers must use the same canonical protecting key set; the required
   migration sequence-plus-slot pair is one valid compound set, while
   synonymous or conflicting keys are an error;
3. writers that share a lock must never run concurrently; an explicit
   dependency may order them, otherwise the scheduler must serialize them
   through the lock;
4. a ticket with `resources: []` must have no shared write in its resolved
   artifact set.

Validate at least these shared surfaces: migration sequences and slots, OpenAPI,
JSON Schema, event-encoding fixtures, state-machine definitions, workflows,
`sprint-manifest.json`, scheduler `state.json`, the canonical normative
specification, `docs/normative-manifest.json`, `pnpm-lock.yaml`, and shared
seeds/catalogs.

Sort and deduplicate every `resources` array. Rerunning the classifier against
the same ticket tree must produce no diff.

### Out of scope

- Implementing runtime lock acquisition or scheduler state transitions.
- Adding a lock to a read-only consumer.
- Using one global lock for unrelated shared surfaces.
- Inventing key families outside the canonical vocabulary above.

## Acceptance criteria

- [ ] Every executable ticket has a sorted, duplicate-free `resources` array
      and a valid `migrationSlot` value or explicit `null`.
- [ ] Every migration writer has one unique slot plus matching
      `migration-sequence:*` and `migration-slot:*` locks.
- [ ] All writers of OpenAPI, JSON Schema, event fixtures, state machines,
      workflows, manifests, scheduler state, the normative specification,
      lockfile, and seeds use the canonical key for that shared surface.
- [ ] The path-based write-set validator reports no shared artifact whose
      writers lack a common canonical lock.
- [ ] Tickets with `resources: []` have no dynamically resolved shared writes.
- [ ] No ad hoc or synonymous lock keys exist.
- [ ] The manifest compiler can parse every lock and migration slot, and a
      second classification run produces no diff.
