# 001V-A: Reconcile Phase A tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase A implementation ticket against specification 1.1 after the
publication, compatibility, event, stage, and trace regenerations complete. Preserve reusable
foundation work while correcting identity, event, migration, and Stage 0/1 gate semantics.

## Required disposition evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-a-phase-a-reconciliation.md`.
Inventory the Phase A directory before editing and give every source ticket exactly one primary
disposition:

- `keep`: semantics, placement, and dependencies remain correct; citation-only refresh is allowed;
- `rewrite`: retain the identity but materially replace stale semantics;
- `move`: preserve the work under a different stage/phase, with old and new paths recorded;
- `remove`: delete obsolete or duplicated work and identify its replacement when one exists;
- `new`: add missing schema, command, API, integration, or QA work.

The evidence matrix must include ticket ID, source path, disposition, target ID/path, canonical
sections, dependency/gate result, predecessor owner (`001Q`/`001R`/`001S`/`001U` when applicable),
and rationale. For every final `keep`, `rewrite`, `move`, or `new` ticket, also record exactly one
canonical `stage` integer from 0 through 7, non-empty `profile` value representing its baseline or
selected profile/track, and owning `gateId` under `001T` policy. A `remove` row has no final stage
assignment. Record moved-in and new tickets too.

Start the file with one fenced JSON summary containing `phase`, `sourceTicketCount`,
`classifiedSourceTicketCount`, `evidenceRowCount`, `dispositionCounts` (all five names above),
`finalTicketCount`, `stageAssignmentCount`, `unassignedStageAssignmentCount`,
`stageAssignmentConflictCount`, `unassignedBlockingMismatchCount`, and `stageAssignments`. Every
`stageAssignments` entry must contain `id`, final `path`, `stage`, `profile`, and `gateId`.

## Required Phase A reconciliation

Apply every Phase A finding in the readiness assessment:

1. **Reusable foundation:** retain `A-001`–`A-011`, `A-021`–`A-049`, `A-057`–`A-068`,
   `A-077`–`A-087` where specification 1.1 still supports them; add immutable object-type versions
   before treating `A-057`–`A-068` as complete.
2. **Migration authority:** rewrite `A-012`, `A-DB-001`, `A-013`, `A-019`, `A-020`, `A-088`, and
   `A-NFR-010` around separate `schema_migrations` and `component_versions` contracts.
3. **Physical identity:** refresh `A-015`, `A-032`, `A-DEC-002`, `A-093`, and `A-106` to use
   `core` and `tenant_t_<opaque>`.
4. **Publication identity:** remove the tenant-agent model from `A-050`–`A-056`, `A-DB-011`,
   `A-DB-012`, `A-DB-018`, `A-CMD-010`–`A-CMD-013`, `A-FR-004`, and `A-API-006`; consume the
   final `001Q`/`001R` output for publisher, definition/version, installation/principal,
   deployment, pool, worker, and `/v1/agents` projection ownership rather than duplicating it.
5. **Typed objects:** split stable `object_types` from immutable `object_type_versions` in `A-058`
   and `A-DB-019`; operational objects must pin a version.
6. **Events:** consume `001S` for `A-069`–`A-076`, `A-DB-024`–`A-DB-029`, `A-CMD-022`, and
   `A-CMD-023`. Require `scope_kind`, `event_type_versions`, `event_stream_heads`, null-safe
   platform allocation, platform/tenant audit streams, typed platform links, unified append, and
   external anchors. `A-071` must freeze the exact `agentdb-event-v1` encoding and cross-language
   golden fixtures.
7. **Gates:** replace the old Phase A gate assumptions in `A-091`, `A-093`, and `A-106` with the
   Stage 0 authority/bootstrap gate and Stage 1 identity/object/event gate from `001T`.
8. **Baseline seed:** keep only the minimal catalog/module seed mandatory in `A-099`–`A-105`.
   Record profile-sensitive remainder for `001W`; do not finalize capability-profile flags here.

## Stage-map handoff

- Consume `001T`'s canonical Stage 0–7 policy and checked-in seed map as inputs. The seed map is not
  the final map after `001U`, `001V`, and `001W` have rewritten, moved, removed, or added tickets.
- Give every final `keep`, `rewrite`, `move`, and `new` ticket exactly one stage/profile/gate
  assignment. A final ID or path may not have two assignments. Matching records for a cross-phase
  move must use the same final ID, path, stage, profile, and gate in both phase evidence files.
- If `001W` must refine profile details, assign the `001T` policy track now and mark the explicit
  `001W` handoff; do not leave stage, profile, or gate blank.
- Hand the complete assignment records and every delta from the `001T` seed map to `001X` through
  this evidence file. `001X` builds the final stage map and exclusively owns README, count,
  registry, gate-list-table, and overview updates after `001W`.

## Citation and dependency rules

- Refresh each retained or changed ticket from the consolidated specification 1.1, especially
  §§10, 20.1–20.5, 21, 23.5, 33.1–33.4, and 34 Stages 0–1. Historical split documents and stale
  embedded excerpts are not authority.
- Check every dependency, parent/required-leaf relationship, gate membership, move target, and
  unlock. Reject dangling IDs, self-dependencies, stage inversions, and gates that omit mandatory
  Stage 0/1 work.
- Do not edit the Phase A README, counts, registry rows, gate-list tables, or overview tables;
  `001X` owns all of those derived surfaces.
- Resolve each blocking mismatch by a rewritten/moved/new mandatory ticket or assign it explicitly;
  no blocking mismatch may remain unassigned.

## Ownership and concurrency

- This child exclusively owns non-README ticket paths under
  `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/**` and its evidence file while
  running; the Phase A README remains `001X`-owned.
- Paths or ticket groups claimed by `001Q`, `001R`, `001S`, or `001U` are exceptions to that phase
  lock. Do not edit them concurrently. Wait for the predecessor handoff and ownership release, then
  reconcile its final output without creating a competing copy.
- Other `001V-*` children may run in parallel because they own different phase directories.
- This child does not unlock `001W`; only aggregate `001V` may do so.

## Acceptance criteria

- [ ] Every source Phase A ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] All foundation, identity, event, migration, baseline-seed, and Stage 0/1 gate findings above
      are implemented or assigned to a named mandatory ticket.
- [ ] Canonical citations point to specification 1.1 sections that directly support each ticket.
- [ ] Dependency, parent, move, and gate checks have no dangling or inverted blocking edges.
- [ ] Every final ticket has exactly one valid `001T`-policy stage/profile/gate record, including
      matching assignments for cross-phase moves, and the records are handed to `001X`.
- [ ] The evidence JSON reports equal source/classified counts, equal final/stage-assignment counts,
      `unassignedStageAssignmentCount: 0`, `stageAssignmentConflictCount: 0`, and
      `unassignedBlockingMismatchCount: 0`.
- [ ] No README, count, registry row, gate-list table, or overview table is changed.

## Acceptance commands (PowerShell)

````powershell
node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed.' }
@'
const fs = require('node:fs');
const path = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-a-phase-a-reconciliation.md';
const text = fs.readFileSync(path, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase A evidence summary');
const summary = JSON.parse(match[1]);
if (summary.phase !== 'A' ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.finalTicketCount !== summary.stageAssignmentCount ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase A reconciliation summary failed');
}
for (const name of ['keep', 'rewrite', 'move', 'remove', 'new']) {
  if (!Number.isInteger(summary.dispositionCounts[name])) {
    throw new Error(`Missing disposition ${name}`);
  }
}
const assignedIds = new Set();
const assignedPaths = new Set();
for (const assignment of summary.stageAssignments) {
  if (!assignment.id ||
      !assignment.path ||
      !Number.isInteger(assignment.stage) ||
      assignment.stage < 0 ||
      assignment.stage > 7 ||
      typeof assignment.profile !== 'string' ||
      !assignment.profile.trim() ||
      typeof assignment.gateId !== 'string' ||
      !assignment.gateId.trim() ||
      assignedIds.has(assignment.id) ||
      assignedPaths.has(assignment.path)) {
    throw new Error(`Invalid or duplicate Phase A stage assignment: ${assignment.id}`);
  }
  assignedIds.add(assignment.id);
  assignedPaths.add(assignment.path);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase A evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-a-phase-a-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase A Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-a-phase-a-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase A diff check failed.' }
````
