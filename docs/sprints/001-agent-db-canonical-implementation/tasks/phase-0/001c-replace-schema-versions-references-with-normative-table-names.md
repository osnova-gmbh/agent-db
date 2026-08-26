---
id: 001C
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
  - 001A
  - 001W
unlocks:
  - 001D
  - 001X
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001C: Separate migration-runner and component-compatibility ledgers

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001A` and `001W` complete
**Dependencies:** [`001A`](001a-bulk-rename-agent-core-to-core-in-all-sprint-001-task-files.md), `001W`
**Unlocks:** [`001D`](001d-fix-phase-inversion-and-materialize-gate-membership.md), [`001X`](001x-reconcile-ticket-counts-readmes-registries-gate-lists.md)

## Objective

Make Sprint 001 encode two independent canonical contracts:
`core.schema_migrations` is the immutable migration-runner ledger, while
`core.component_versions` is the release-surface compatibility ledger. Remove
the generated backlog's combined `schema_versions` concept through semantic
ticket reslicing, not a global text replacement.

## Canonical source

The sole authority is AgentDb Specification 1.1,
[`docs/normative/agent.db -- full spec.md`](../../../../normative/agent.db%20--%20full%20spec.md):

- §6.3 states that neither ledger substitutes for the other and no combined
  ledger exists.
- §18.8 assigns applied migration truth to `schema_migrations` and compatibility
  truth to `component_versions`.
- §20.3 lists the two tables as distinct schema objects.
- §28.3 requires the migrator to record applied immutable
  migration/checksums and compatible release surfaces separately.
- §29.1 requires readiness to validate complete migrations and compatible
  component versions.
- §35 decision 4 freezes the separation.

Specification version `1.1` has SHA-256
`48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`.

## Scope

### In scope

1. Start after `001A` from the post-`001W` executable ticket tree. `001W`
   transitively requires aggregate `001V`, so its regenerated tickets are
   available without a direct `001V` dependency. Do not wait for or consume
   `001X`; discover every active ticket that describes migration history,
   compatibility state, migrator behavior, readiness, release audit, or
   generated-contract drift.
2. Rewrite `A-012` as an aggregate contract over two separately executable
   schema leaves. Its `requiredLeaves` must name both leaves, and its acceptance
   tests must prove the two ledgers cannot substitute for or overwrite one
   another.
3. Rewrite `A-DB-001` as the leaf that owns only
   `core.schema_migrations`: applied migration identity, immutable checksum,
   application ordering/time, repeat-application idempotency, and checksum
   tamper rejection.
4. Ensure a distinct schema-leaf ticket owns only
   `core.component_versions`: compatible product, schema, API, queue, OpenAPI,
   and SDK release surfaces. Reuse the regenerated ticket from `001V` if it
   exists; otherwise allocate the next free schema-leaf ID without renumbering
   unrelated tickets. Update affected executable ticket filenames, headings,
   parent relationships, dependencies, derived unlocks, and ticket-to-ticket
   references. Every create, edit, rename, split, or delete must carry
   `001T`'s checksummed `stageAssignment` data for `001X`.
5. Regenerate the bounded canonical excerpts and acceptance clauses in both
   leaves from specification 1.1. Do not carry forward the obsolete draft table
   excerpt.
6. Reclassify downstream dependencies by behavior:
   - migration application, repeat execution, immutable migration checksums,
     and ordering depend on the `schema_migrations` leaf;
   - release/API/queue/OpenAPI/SDK compatibility checks depend on the
     `component_versions` leaf;
   - migrator completion, API readiness, release audit, and drift checks that
     require both contracts depend on both leaves or on completed `A-012`.
7. At minimum, inspect and correct `A-013`, `A-019`, `A-020`, `A-088`,
   `A-NFR-010`, their regenerated successors, their verification leaves, and
   all reverse `unlocks`/parent relationships.
8. Write `tasks/phase-0/evidence/001c-ledger-split.json` as the deterministic
   handoff for `001D` and `001X`. It must checksum its consumed `001T`, `001V`,
   `001W`, and `001A` evidence; encode every created, edited, removed, renamed,
   or split ticket through `001T`'s operation-assignment schema; and list every
   derived README, registry, overview, gate-list, link, or count surface
   affected by the semantic split. `001X` alone performs that final
   derived-document reconciliation.

### Out of scope

- Blindly replacing one table name with another.
- Combining migration history and compatibility state in one physical table,
  ticket, migration slot, or acceptance contract.
- Changing live SQL unless a focused diff proves it contradicts specification
  1.1; such a product change belongs to the resulting implementation leaf.
- Renumbering unrelated tickets to make room for the compatibility leaf.
- Editing README registries, overview tables, gate-list tables, or final task
  counts; `001X` owns those derived surfaces after `001D`.

## Required verification

- Migration-ledger tests cover repeat application, ordering, immutable
  checksums, and tamper failure against `schema_migrations`.
- Compatibility-ledger tests cover incompatible product, schema, API, queue,
  OpenAPI, and SDK versions against `component_versions`.
- Migrator tests prove the two writes occur as distinct lifecycle steps.
- API readiness fails independently when migrations are incomplete or component
  versions are incompatible, as required by §29.1.
- A dependency audit demonstrates that every downstream ticket consumes the
  ledger or aggregate contract that matches its behavior.

## Acceptance criteria

- [ ] `A-012` is an aggregate with two explicit, independently executable
      required leaves and no combined-ledger semantics.
- [ ] `A-DB-001` owns only `core.schema_migrations`; a distinct schema leaf owns
      only `core.component_versions`.
- [ ] Titles, objectives, canonical excerpts, scopes, tests, acceptance
      criteria, parents, dependencies, and derived unlocks all preserve the
      semantic split.
- [ ] `A-013`, `A-019`, `A-020`, `A-088`, `A-NFR-010`, and every dynamically
      discovered downstream ticket depend on the correct leaf or completed
      aggregate.
- [ ] No executable ticket asserts that `schema_versions` is a canonical table
      or that one ledger can satisfy both contracts.
- [ ] All references inside executable ticket bodies resolve after the split,
      and the structural-delta handoff gives `001X` every created, removed,
      renamed, or split ID/path needed to reconcile derived links and counts.
- [ ] `001c-ledger-split.json` conforms to `001T`'s operation-assignment schema,
      covers every C operation, and records checksums for every consumed
      assignment source.
- [ ] This ticket changes no README, overview, registry, gate-list, or final
      count surface.
