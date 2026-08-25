# 001V-C: Reconcile Phase C tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase C implementation ticket with the Stage 4 long-running coordination model.
Correct command-parent ownership and close the intake, immutable provenance, stream prerequisite,
completion-registry, and gate-dependency gaps.

## Required disposition evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-c-phase-c-reconciliation.md`.
Inventory the Phase C directory before editing and give every source ticket exactly one primary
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

## Required Phase C reconciliation

Apply every Phase C finding in the readiness assessment:

1. **Exact command parents:** set `C-CMD-006` and `C-CMD-007` to parent `C-017`;
   `C-CMD-009`–`C-CMD-011` to `C-021`; `C-CMD-012`–`C-CMD-014` to `C-025`; and
   `C-CMD-015`–`C-CMD-018` to `C-026`. Update matching dependencies and hand the derived Phase C
   README-row changes to `001X`.
2. **Context provenance:** rewrite `C-037` and `C-040` so context-manifest linkage is nullable until
   Phase D, then require the Phase D full-resume proof. Safe resume must reconstruct from current
   canonical truth while preserving immutable provenance.
3. **Boundary correction:** remove action mutation from `C-041` or move that portion to Phase D.
   Cover every current decision/attempt path in its fencing matrix.
4. **Typed intake:** replace `C-046` direct ingress-to-case behavior with
   inbox → `case_intakes` → `case_resolution_candidates` → explicit
   acceptance/proposal/resolution/quarantine. Preserve distinct receipt, intake, signal, and bulk
   ingestion identities.
5. **Gate dependencies:** make `C-048` depend on all coordination integrations and
   `C-QA-001`–`C-QA-003`, not only two parent tickets.
6. **Missing command/API leaves:** add or reconcile commands and routes for handoff
   expiry/completion, schedules/timers, waits, signals, attention, decisions, and handoffs.
7. **Missing prerequisites:** add or pull forward `case_intakes`,
   `case_resolution_candidates`, intake acceptance/proposal/resolution/quarantine commands,
   immutable `case_state_facts`, `event_stream_heads`, `run_event_stream`, and
   `platform_audit_stream`. Consume `001S` for stream contracts instead of duplicating them.
8. **Cross-phase moves:** accept schedule/timer work moved from Phase B and hand action-mutation
   work to Phase D using explicit source/target evidence rows and dependencies.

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
  §§9–10, 12–16, 21, 23.4–23.8, 33.3, and 34 Stage 4. Historical split documents and stale
  embedded excerpts are not authority.
- Check every dependency, command parent, required leaf, completion-registry dependency, gate
  membership, move target, and unlock. Reject dangling IDs, phase/stage inversions, and integration
  parents that can complete without their required leaves.
- Do not edit the Phase C README, counts, registry rows, gate-list tables, or overview tables;
  `001X` owns all of those derived surfaces.
- Resolve each blocking mismatch by a rewritten/moved/new mandatory ticket or assign it explicitly;
  no blocking mismatch may remain unassigned.

## Ownership and concurrency

- This child exclusively owns non-README ticket paths under
  `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/**` and its evidence file while
  running; the Phase C README remains `001X`-owned.
- Paths or ticket groups claimed by `001Q`, `001R`, `001S`, or `001U` are exceptions to that phase
  lock. Do not edit them concurrently. Wait for the predecessor handoff and ownership release, then
  reconcile its final output without creating a competing copy.
- Coordinate moves with `001V-B` and `001V-D`; the source child records the `move`, and only the
  target child writes the target directory.
- Other `001V-*` children may run in parallel because they own different phase directories.
- This child does not unlock `001W`; only aggregate `001V` may do so.

## Acceptance criteria

- [ ] Every source Phase C ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] The exact command-parent mapping is present, all matching dependencies agree, and the derived
      README-row handoff to `001X` is complete.
- [ ] Intake, provenance, stream prerequisites, action boundaries, completion registry, and the
      Stage 4 gate are completely assigned.
- [ ] Canonical citations, dependencies, parents, moves, and gate membership pass with no dangling
      or inverted blocking edge.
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
const path = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-c-phase-c-reconciliation.md';
const text = fs.readFileSync(path, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase C evidence summary');
const summary = JSON.parse(match[1]);
if (summary.phase !== 'C' ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.finalTicketCount !== summary.stageAssignmentCount ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase C reconciliation summary failed');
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
    throw new Error(`Invalid or duplicate Phase C stage assignment: ${assignment.id}`);
  }
  assignedIds.add(assignment.id);
  assignedPaths.add(assignment.path);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase C evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-c-phase-c-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase C Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-c" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-c-phase-c-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase C diff check failed.' }
````
