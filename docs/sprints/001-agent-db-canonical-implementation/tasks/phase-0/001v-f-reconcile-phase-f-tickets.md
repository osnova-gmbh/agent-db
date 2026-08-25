# 001V-F: Reconcile Phase F tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase F implementation ticket so governed schema evolution remains an optional
Stage 6 capability and the baseline release proves the mandatory negative path. Identify the
profile boundary now, but leave final profile flags, acceptance, and absence behavior to `001W`.

## Required disposition evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-f-phase-f-reconciliation.md`.
Inventory the Phase F directory before editing and give every source ticket exactly one primary
disposition:

- `keep`: semantics, placement, and dependencies remain correct; citation-only refresh is allowed;
- `rewrite`: retain the identity but materially replace stale semantics;
- `move`: preserve the work under a different stage/phase, with old and new paths recorded;
- `remove`: delete obsolete or duplicated work and identify its replacement when one exists;
- `new`: add missing schema, command, API, integration, or QA work.

The evidence matrix must include ticket ID, source path, disposition, target ID/path, canonical
sections, dependency/gate result, predecessor owner (`001Q`/`001R`/`001S`/`001U` when applicable),
profile handoff to `001W` when applicable, and rationale. For every final `keep`, `rewrite`, `move`,
or `new` ticket, also record exactly one canonical `stage` integer from 0 through 7, non-empty
`profile` value representing its baseline or selected profile/track, and owning `gateId` under
`001T` policy. A `remove` row has no final stage assignment. Record moved-in and new tickets too.

Start the file with one fenced JSON summary containing `phase`, `sourceTicketCount`,
`classifiedSourceTicketCount`, `evidenceRowCount`, `dispositionCounts` (all five names above),
`finalTicketCount`, `stageAssignmentCount`, `unassignedStageAssignmentCount`,
`stageAssignmentConflictCount`, `unassignedBlockingMismatchCount`, and `stageAssignments`. Every
`stageAssignments` entry must contain `id`, final `path`, `stage`, `profile`, and `gateId`.

## Required Phase F reconciliation

Apply every Phase F finding in the readiness assessment:

1. **Optional governed-evolution body:** classify `F-003`–`F-029`, `F-DB-001`–`F-DB-006`,
   `F-CMD-001`–`F-CMD-004`, and their related FR/DEC/PRO leaves as requiring an accepted governance
   profile. Baseline migrations must omit their governance tables and commands.
2. **Baseline negative path:** rewrite `F-030` to remove learning-command verification owned by
   Phase E while retaining runtime-DDL denial and execution/schema-planning separation.
3. **Mandatory negative ticket:** add one mandatory baseline ticket proving runtime DDL fails and
   all governed schema-change commands/routes return `capability_not_installed` before profile
   acceptance. This ticket must be runnable without installing optional governance tables.
4. **Positive and negative gates:** rewrite `F-034` as the Stage 6 positive gate after profile
   acceptance and add an explicit baseline negative gate/member. The baseline release must not wait
   for the positive optional gate.
5. **Phase entry:** make governed-evolution execution depend on the Stage 5 gate, baseline catalog,
   and the profile-acceptance ticket supplied by `001W`.
6. **Profile handoff:** record every ticket that needs optional/profile metadata for `001W`; do not
   finalize profile flags, signed manifest semantics, or route/table absence wiring in this child.
7. **Trace ownership:** consume the final `001U` FR/DEC/PRO dispositions without editing those
   groups concurrently or creating duplicate trace leaves.

## Stage-map handoff

- Consume `001T`'s canonical Stage 0–7 policy and checked-in seed map as inputs. The seed map is not
  the final map after `001U`, `001V`, and `001W` have rewritten, moved, removed, or added tickets.
- Give every final `keep`, `rewrite`, `move`, and `new` ticket exactly one stage/profile/gate
  assignment. A final ID or path may not have two assignments. Matching records for a cross-phase
  move must use the same final ID, path, stage, profile, and gate in both phase evidence files.
- Assign the `001T` policy track now for every profile-sensitive ticket and mark the exact `001W`
  refinement handoff; profile details finalized by `001W` do not permit a blank or deferred stage,
  profile, or gate assignment here.
- Hand the complete assignment records and every delta from the `001T` seed map to `001X` through
  this evidence file. `001X` builds the final stage map and exclusively owns README, count,
  registry, gate-list-table, and overview updates after `001W`.

## Citation and dependency rules

- Refresh each retained or changed ticket from the consolidated specification 1.1, especially
  §§18.6, 18.8, 20.10, 23.10, 33.8, 34 Stage 6, and resolved decisions 26–27. Historical split
  documents and stale embedded excerpts are not authority.
- Check every dependency, parent/required-leaf relationship, optional-to-baseline edge, gate
  membership, move target, and unlock. Baseline migrations and gates may not depend on accepted
  governance profiles or optional physical contracts.
- Do not edit the Phase F README, counts, registry rows, gate-list tables, or overview tables;
  `001X` owns all of those derived surfaces.
- Resolve each blocking mismatch by a rewritten/moved/new mandatory ticket or assign it explicitly
  to `001W`; no blocking mismatch may remain unassigned.

## Ownership and concurrency

- This child exclusively owns non-README ticket paths under
  `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/**` and its evidence file while
  running; the Phase F README remains `001X`-owned.
- Paths or ticket groups claimed by `001Q`, `001R`, `001S`, or `001U` are exceptions to that phase
  lock. Do not edit them concurrently. Wait for the predecessor handoff and ownership release, then
  reconcile its final output without creating a competing copy.
- Other `001V-*` children may run in parallel because they own different phase directories.
- This child does not unlock or implement `001W`; only aggregate `001V` may unlock it.

## Acceptance criteria

- [ ] Every source Phase F ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] Baseline migrations contain no governed-evolution physical contracts.
- [ ] A mandatory baseline ticket and gate member prove runtime-DDL denial and
      `capability_not_installed`; the optional positive gate runs only after profile acceptance.
- [ ] Profile-sensitive work has an explicit `001W` handoff and no profile flag is prematurely
      finalized.
- [ ] Canonical citations, dependencies, moves, and gate membership pass with no dangling, inverted,
      or optional-to-baseline blocking edge.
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
const path = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-f-phase-f-reconciliation.md';
const text = fs.readFileSync(path, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase F evidence summary');
const summary = JSON.parse(match[1]);
if (summary.phase !== 'F' ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.finalTicketCount !== summary.stageAssignmentCount ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase F reconciliation summary failed');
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
    throw new Error(`Invalid or duplicate Phase F stage assignment: ${assignment.id}`);
  }
  assignedIds.add(assignment.id);
  assignedPaths.add(assignment.path);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase F evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-f-phase-f-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase F Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-f" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-f-phase-f-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase F diff check failed.' }
````
