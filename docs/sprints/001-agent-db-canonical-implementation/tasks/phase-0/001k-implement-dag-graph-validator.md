# 001K: Implement the Sprint DAG policy validator

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001J` completes
**Dependencies:** [`001J`](001j-implement-task-manifest-compiler.md)  
**Unlocks:** [`001L`](001l-implement-scheduler-workflow.md)

## Objective

Build a fail-closed Node.js 22 validator for the compiled Sprint 001 manifest. It must validate not
only graph shape, but also canonical authority, Stage/profile semantics, completion relationships,
gate membership, resource vocabulary, and migration ownership before any scheduler can use the
manifest.

## Deliverables

- `scripts/sprint-dag/validate-graph.mjs`
- table-driven tests and isolated fixture manifests under `scripts/sprint-dag/`
- human-readable diagnostics, with an optional JSON diagnostic mode suitable for CI

The validator reads
`docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json` by default and accepts
alternate manifest/normative paths for tests. It must never repair or rewrite its input.

## Required validation

Run all checks and report every independently diagnosable error in one invocation. Exit non-zero
if any error exists.

### 1. Canonical authority

- Compare `canonicalAuthorityVersion` and `canonicalAuthorityChecksum` with
  `docs/normative-manifest.json`.
- Require every task’s nested `authority.version` and `authority.checksum` to equal the manifest
  identity.
- Recompute and verify the compiler’s normalized `sourceDigest` so a stale manifest cannot validate
  after ticket, Stage-map, profile, or gate input changes.
- Reject historical/draft authority identifiers as scheduling authority.

Use stable diagnostics such as `AUTHORITY_VERSION_MISMATCH`,
`AUTHORITY_CHECKSUM_MISMATCH`, and `SOURCE_DIGEST_MISMATCH`.

### 2. References and graph cycles

- Reject missing task IDs referenced by `dependencies`, `requiredLeaves`, `parent`,
  `gateMemberships`, gate member lists, or typed edges.
- Reject self-references and duplicate normalized typed edges, keyed by edge type and both
  endpoints. Different authoritative relationship types may share endpoints when symmetric
  aggregate/gate metadata requires them.
- Run Kahn’s algorithm over the union of all effective typed scheduling edges. If it does not
  consume every node, identify at least one concrete cycle path, including edge types, rather than
  reporting only a count.
- Also validate dependency-only and completion-only projections so diagnostics distinguish
  ordinary dependency cycles, completion cycles, and mixed-edge cycles.
- Require `parentScheduling` to obey the `001E` contract: `none` has no parent, `informational`
  creates no edge, and `aggregate` is symmetric with the parent’s `requiredLeaves` entry.

A bare `parent` value is never scheduling authority. `dependencies` controls ordinary readiness;
materialized required-leaf, gate-membership, and `parentScheduling: aggregate` relationships
control aggregate/gate completion.

### 3. Canonical Stage order

- Use the ordered Stage 0–7 catalog in the manifest, not Phase letter ordering.
- For every effective scheduling edge (`dependency`, `requiredLeaf`, `gateMembership`, or scheduled
  aggregate parent), reject a prerequisite whose canonical Stage is later than its dependent’s
  Stage.
- Permit Phase 0 control-plane records only when they are non-dispatchable; their retained Stage
  metadata must never make them implementation frontier members.
- Require every dispatchable implementation task and gate to have exactly one valid Stage mapping.

Report both task IDs, source files, and Stage values for every `STAGE_INVERSION`.

### 4. Profile consistency

- Every task’s singular `profile` reference must resolve to the manifest’s profile catalog.
- A mandatory baseline task must not depend on a task available only under an optional profile.
- A profile-scoped task may depend only on baseline work or work available in every profile in
  which the dependent can run.
- Positive work for an optional physical capability must name a non-baseline accepted profile;
  `optional: true` alone is insufficient.
- Mandatory baseline absence/denial evidence must remain baseline work and must not be pulled into
  an optional positive gate.
- Gate profile scope and every member’s profile availability must agree.

### 5. Gate memberships

- `gateMemberships` and each gate’s materialized member list must be symmetric.
- Every mandatory dispatchable task must belong to the appropriate materialized Stage/profile
  gate; no phase-wide inference or wildcard is allowed.
- Optional tasks must not enter a baseline gate unless the gate is explicitly selected-profile
  scoped.
- Every gate reference must identify an actual `executionMode: gate` task.
- A gate must list its executable acceptance members explicitly and must not be satisfied merely
  because unrelated same-phase work completed.

### 6. `requiredLeaves` completion semantics

- Every required leaf must exist, be a terminal executable leaf after flattening nested aggregates,
  and be compatible with the aggregate’s Stage/profile scope.
- Aggregates and gates that represent implementation completion must have a non-empty,
  materialized `requiredLeaves` set.
- A required leaf cannot be later than its aggregate/gate, cannot be optional when it is required
  by a mandatory baseline aggregate, and cannot be hidden behind an unselected profile.
- Verify typed required-leaf edges in `edges` exactly match task/gate metadata.

### 7. Resource-lock vocabulary

Reject malformed or unknown lock keys. Accept exactly the final `001G` vocabulary:

- `migration-sequence:<stream>`;
- `migration-slot:<slot>`;
- `contract:openapi` and `contract:json-schema`;
- `fixture:event-encoding`;
- `state-machine:<name>`;
- `workflow:<name>`;
- `manifest:<name>`;
- `state:scheduler`;
- `normative:canonical-spec`;
- `lockfile:pnpm`; and
- `seed:<name>`.

Suffixes must follow `001G`’s lowercase-kebab/path rules. Ad hoc aliases such as
`migration:<scope>`, `scheduler:state`, `fixture:golden`, or bare `openapi` are errors.

Require every task that writes a protected shared artifact to declare its corresponding lock, and
reject a lock whose declared scope conflicts with the task’s owned paths.

### 8. Migration slots

- Every task that creates or edits a migration must declare exactly one normalized migration
  slot/owned migration path plus matching `migration-sequence:<stream>` and
  `migration-slot:<migrationSlot>` locks.
- Non-migration tasks must not reserve a migration slot.
- Reject duplicate slots or owned paths, including duplicates introduced through different
  profiles.
- Verify slot scope/path format and monotonic ordering for dependencies in the same migration
  sequence.
- Name both owners when reporting `MIGRATION_SLOT_DUPLICATE`.

## Diagnostics and metrics

Each diagnostic must include a stable code, task/gate IDs, source files where applicable, and an
actionable explanation. On a valid manifest, print dynamically computed task/edge/gate/profile
counts, maximum dependency depth, widest topological layer, critical path, and isolated tasks.
Metrics are informational and cannot downgrade a policy error.

## Out of scope

- Fixing source tickets or regenerating the manifest.
- Scheduler state transitions, resource acquisition, issue creation, or dispatch.
- Treating a Phase label, authored `unlocks`, or an informational/bare `parent` as scheduling
  authority.

## Acceptance criteria

- [ ] `node scripts/sprint-dag/validate-graph.mjs` exits zero on the freshly compiled canonical
      manifest.
- [ ] Negative fixtures independently prove rejection of a dependency cycle, completion cycle,
      mixed-edge cycle, dangling reference, Stage inversion, profile mismatch, gate-membership mismatch,
      invalid/missing required leaf, unknown/missing resource lock, duplicate/missing migration
      slot, and authority/source-digest mismatch.
- [ ] Cycle diagnostics name a concrete path; edge diagnostics name both endpoints.
- [ ] Informational parent relationships do not become scheduling edges, while aggregate-parent
      fixtures require and exactly match the corresponding `requiredLeaves` edge.
- [ ] Metrics and all collection counts are computed from the supplied manifest.
- [ ] A failed validation leaves the manifest and ticket tree unchanged.

## Acceptance commands

```powershell
node --test scripts/sprint-dag/validate-graph.test.mjs
node scripts/sprint-dag/parse-tasks.mjs
node scripts/sprint-dag/validate-graph.mjs
git diff --check -- scripts/sprint-dag docs/sprints/001-agent-db-canonical-implementation/sprint-manifest.json
```
