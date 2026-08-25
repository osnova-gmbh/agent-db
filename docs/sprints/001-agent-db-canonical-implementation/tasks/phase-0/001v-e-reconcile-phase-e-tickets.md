# 001V-E: Reconcile Phase E tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase E implementation ticket into a mandatory baseline catalog/reference-data
slice and explicitly optional module, ingestion, analytics, and learning work. Split baseline
evaluation from optional module/learning administration without pre-empting `001W`, which finalizes
capability-profile flags and absence behavior.

## Required disposition evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-e-phase-e-reconciliation.md`.
Inventory the Phase E directory before editing and give every source ticket exactly one primary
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

## Required Phase E reconciliation

Apply every Phase E finding in the readiness assessment:

1. **Baseline boundary:** keep the baseline semantic catalog and reference-data work mandatory.
   Optional physical families must be absent from baseline migrations; this ticket identifies the
   split, while `001W` finalizes profile metadata, acceptance, and absence behavior.
2. **Ingestion/analytics:** classify `E-024`–`E-034`, `E-048`, `E-049`,
   `E-DB-004`–`E-DB-008`, `E-FR-038`, and `E-FR-039` as optional-profile work. Require no
   baseline DDL and record the exact `001W` handoff.
3. **Learning:** classify `E-035`–`E-038`, `E-050`, `E-DB-001`,
   `E-CMD-001`–`E-CMD-011`, `E-API-002`, `E-FR-041`, `E-QA-001`, and `E-PRO-018` as optional.
   Learning commands and routes install only after profile acceptance; `001W` finalizes the flags.
4. **Reference modules:** remove `E-016`, `E-017`, and `E-023` from the mandatory phase gate and
   treat them as explicitly selected reference modules.
5. **Module installation split:** split `E-010`–`E-012` and
   `E-CMD-012`–`E-CMD-014` between migrator-owned baseline seed work and profile-gated tenant
   module installation. Do not make runtime code the migration authority.
6. **Evaluation/API split:** split `E-039`, `E-API-001`, and `E-FR-040` into mandatory baseline
   evaluation behavior versus optional learning/module administration. Move FR-040 evidence to
   Phase D through the final `001U` trace disposition.
7. **Gate:** rewrite `E-051` so the baseline path proves optional APIs and tables are absent and
   return `capability_not_installed`; positive optional-profile gate details remain assigned to
   `001W`.
8. **Profile prerequisites:** represent the missing signed capability-profile manifest,
   profile-acceptance workflow, and FR-065 verification as explicit handoffs. Do not duplicate the
   trace ticket owned by `001U` or finalize profile flags owned by `001W`.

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
  §§18–19, 20.10–20.11, 33.7, 34 Stage 6, and resolved decision 27. Historical split documents and
  stale embedded excerpts are not authority.
- Check every dependency, parent/required-leaf relationship, optional-to-mandatory edge, gate
  membership, move target, and unlock. Baseline tickets may not depend on unaccepted optional
  physical contracts.
- Do not edit the Phase E README, counts, registry rows, gate-list tables, or overview tables;
  `001X` owns all of those derived surfaces.
- Resolve each blocking mismatch by a rewritten/moved/new mandatory ticket or assign it explicitly
  to `001W`; no blocking mismatch may remain unassigned.

## Ownership and concurrency

- This child exclusively owns non-README ticket paths under
  `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/**` and its evidence file while
  running; the Phase E README remains `001X`-owned.
- Paths or ticket groups claimed by `001Q`, `001R`, `001S`, or `001U` are exceptions to that phase
  lock. Do not edit them concurrently. Wait for the predecessor handoff and ownership release, then
  reconcile its final output without creating a competing copy.
- Coordinate FR-040's move with `001V-D`; Phase E records the source disposition and only the Phase
  D owner writes the target path.
- Other `001V-*` children may run in parallel because they own different phase directories.
- This child does not unlock or implement `001W`; only aggregate `001V` may unlock it.

## Acceptance criteria

- [ ] Every source Phase E ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] Baseline catalog/evaluation work is mandatory and has no dependency on optional physical
      contracts.
- [ ] Module, ingestion, analytics, learning, and administration work is separated with explicit
      `001W` handoffs; no profile flag is prematurely finalized.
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
const path = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-e-phase-e-reconciliation.md';
const text = fs.readFileSync(path, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase E evidence summary');
const summary = JSON.parse(match[1]);
if (summary.phase !== 'E' ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.finalTicketCount !== summary.stageAssignmentCount ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase E reconciliation summary failed');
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
    throw new Error(`Invalid or duplicate Phase E stage assignment: ${assignment.id}`);
  }
  assignedIds.add(assignment.id);
  assignedPaths.add(assignment.path);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase E evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-e-phase-e-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase E Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-e-phase-e-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase E diff check failed.' }
````
