# 001V-D: Reconcile Phase D tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase D implementation ticket with Stage 5 actions, advanced context, artifacts,
and evidence. Preserve the correctly placed work while adding event-stream prerequisites, fenced
artifact upload leases, completion-registry dependencies, and complete release-gate membership.

## Required disposition evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-d-phase-d-reconciliation.md`.
Inventory the Phase D directory before editing and give every source ticket exactly one primary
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

## Required Phase D reconciliation

Apply every Phase D finding in the readiness assessment:

1. **Stream prerequisites:** block `D-052` stream tests on `event_stream_heads`,
   `run_event_stream`, and the unified append implementation delivered by `001S`.
2. **Completion registry:** add an explicit dependency from `D-057` to the `C-047`
   completion-registry integration.
3. **Projection/history release coverage:** retain the distinctions in `D-058`–`D-062`, but make
   all five required members of the Stage 4/5 release gate rather than optional side evidence.
4. **Gate completeness:** rewrite `D-064` to include `D-058`–`D-062` and every mandatory Stage 5
   acceptance member.
5. **Approval command parents:** make `D-CMD-004` and `D-CMD-005` depend on the actual action
   approval/rejection implementation, not only the HTTP parent.
6. **Artifact upload leases:** add `D-065` or an equivalent explicit ticket for
   `artifact_upload_leases` plus allocate, extend, finalize, abort, and consume behavior. The lease
   is mutable fenced staging/consumption/orphan-cleanup coordination, never canonical artifact
   truth.
7. **Lease and lock-order tests:** add `D-066` or an equivalent explicit ticket for stale/upload
   fencing, orphan-cleanup races, run-grant authorization, and event lock-order tests.
8. **Moved action work:** accept any action-mutation work moved from Phase C and prove its
   command/attempt/reconciliation parents and Stage 5 gate placement.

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
  §§13.7, 17, 21, 23.7, 33.6–33.7, and 34 Stage 5. Historical split documents and stale embedded
  excerpts are not authority.
- Check every dependency, command parent, stream prerequisite, required leaf, gate membership, move
  target, and unlock. Reject dangling IDs, phase/stage inversions, unfenced upload state, and gates
  that omit mandatory projection/history or Stage 5 acceptance work.
- Do not edit the Phase D README, counts, registry rows, gate-list tables, or overview tables;
  `001X` owns all of those derived surfaces.
- Resolve each blocking mismatch by a rewritten/moved/new mandatory ticket or assign it explicitly;
  no blocking mismatch may remain unassigned.

## Ownership and concurrency

- This child exclusively owns non-README ticket paths under
  `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/**` and its evidence file while
  running; the Phase D README remains `001X`-owned.
- Paths or ticket groups claimed by `001Q`, `001R`, `001S`, or `001U` are exceptions to that phase
  lock. Do not edit them concurrently. Wait for the predecessor handoff and ownership release, then
  reconcile its final output without creating a competing copy.
- Coordinate moves from Phase C with `001V-C`; the source child records the `move`, and only this
  target child writes the Phase D path.
- Other `001V-*` children may run in parallel because they own different phase directories.
- This child does not unlock `001W`; only aggregate `001V` may do so.

## Acceptance criteria

- [ ] Every source Phase D ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] Event streams, completion registry, approval parents, upload leases, lease races, run grants,
      lock ordering, and all Stage 5/release-gate members are assigned.
- [ ] Artifact upload coordination is fenced and cannot become a competing artifact truth source.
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
const path = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-d-phase-d-reconciliation.md';
const text = fs.readFileSync(path, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase D evidence summary');
const summary = JSON.parse(match[1]);
if (summary.phase !== 'D' ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.finalTicketCount !== summary.stageAssignmentCount ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase D reconciliation summary failed');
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
    throw new Error(`Invalid or duplicate Phase D stage assignment: ${assignment.id}`);
  }
  assignedIds.add(assignment.id);
  assignedPaths.add(assignment.path);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase D evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-d-phase-d-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase D Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-d-phase-d-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase D diff check failed.' }
````
