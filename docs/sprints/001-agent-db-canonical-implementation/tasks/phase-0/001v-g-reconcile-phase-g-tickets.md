# 001V-G: Reconcile Phase G tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase G implementation ticket with the Stage 7 hosted migration and public-product
boundary. Preserve strong migration/cutover work while rebuilding final release aggregation,
trace-suite consumption, operational-envelope evidence, and the rule that the public gateway,
product UI/authentication, marketplace, and billing transactions remain outside AgentDb.

## Required disposition evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-g-phase-g-reconciliation.md`.
Inventory the Phase G directory before editing and give every source ticket exactly one primary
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

## Required Phase G reconciliation

Apply every Phase G finding in the readiness assessment:

1. **Trace aggregates:** consume `001U` outputs so `G-063` covers all 65 FRs, `G-064` all 17 NFRs,
   `G-065` all 31 resolved decisions, and `G-067` all 30 current prohibitions. Do not regenerate or
   edit those trace groups concurrently.
2. **Decision 19:** consume the rewritten `G-DEC-019` for independent usage-window, active-run
   occupancy, and model-call token/cost reservation lifecycles.
3. **Publication/run negatives:** rewrite `G-QA-015` to test installation,
   definition/version, deployment, pool, worker, and attempt-route mismatches. Expand `G-057` with
   both run-grant scope negative tests.
4. **Operational envelope:** replace the obsolete `G-066` spike with measurement and publication
   of the tenant-schema operational envelope, including migration fan-out/window, restore, failure
   isolation, and the dedicated/sharded fallback trigger.
5. **Release aggregation:** rewrite `G-070` to aggregate every §33 suite and every phase/stage gate,
   including all sixteen §33.10 publication/run/admission tests and the run-grant scope tests.
6. **Stage 7 gate:** rewrite `G-072` for revision/tombstone races, one-writer cutover, canary
   reconciliation, public gateway boundary, restore drill, published operational envelope,
   dedicated fallback, security review, and production SLOs.
7. **Release consistency:** refresh `G-037`, `G-061`, and `G-069` for `core` naming and
   release-blocking semantic/migration/OpenAPI/SDK/test consistency.
8. **Missing final verification:** add or consume final tickets for FR-049–FR-065,
   NFR-013–NFR-017, decisions 22–31, all missing/renumbered prohibitions, all sixteen §33.10 tests,
   the two §33.2 run-grant tests, public-gateway/no-duplicate-ledger verification, operational
   envelope publication, Proposal 013 end-to-end trace, and release consistency. `001U` owns trace
   leaves; `001Q`/`001R`/`001S` own their regenerated semantic groups.
9. **Migration boundary:** retain migration, shadow comparison, one-writer cutover, restore,
   dispatch-freeze, and reconciliation work only where AgentDb owns accepted operational state.
   External credentials/commercial desired state and public product surfaces remain outside the
   AgentDb ledger.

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
  §§27–29, 33.2, 33.9–33.10, 34 Stage 7, and resolved decisions 20–21 and 28–31. Historical split
  documents and stale embedded excerpts are not authority.
- Check every dependency, parent/required-leaf relationship, aggregate suite member, gate member,
  move target, and unlock. Reject dangling IDs, stage inversions, a second product/auth/billing
  ledger, or a release aggregate that can pass while a mandatory suite is absent.
- Do not edit the Phase G README, counts, registry rows, gate-list tables, or overview tables;
  `001X` owns all of those derived surfaces.
- Resolve each blocking mismatch by a rewritten/moved/new mandatory ticket or assign it explicitly;
  no blocking mismatch may remain unassigned.

## Ownership and concurrency

- This child exclusively owns non-README ticket paths under
  `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/**` and its evidence file while
  running; the Phase G README remains `001X`-owned.
- Paths or ticket groups claimed by `001Q`, `001R`, `001S`, or `001U` are exceptions to that phase
  lock. Do not edit them concurrently. Wait for the predecessor handoff and ownership release, then
  reconcile its final output without creating a competing copy.
- Other `001V-*` children may run in parallel because they own different phase directories.
- This child does not unlock `001W`; only aggregate `001V` may do so.

## Acceptance criteria

- [ ] Every source Phase G ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] The final release aggregate consumes 65 FRs, 17 NFRs, 31 decisions, 30 prohibitions, every
      §33 suite, and every mandatory stage gate without duplicating `001U` ownership.
- [ ] Migration/cutover work preserves one writer and keeps public product/auth/billing surfaces
      outside AgentDb.
- [ ] Operational envelope, restore/freeze/reconciliation, public-boundary, release-consistency, and
      Stage 7 gate findings are completely assigned.
- [ ] Canonical citations, dependencies, aggregates, and gates pass with no dangling or inverted
      blocking edge.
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
const path = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-g-phase-g-reconciliation.md';
const text = fs.readFileSync(path, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase G evidence summary');
const summary = JSON.parse(match[1]);
if (summary.phase !== 'G' ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.finalTicketCount !== summary.stageAssignmentCount ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase G reconciliation summary failed');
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
    throw new Error(`Invalid or duplicate Phase G stage assignment: ${assignment.id}`);
  }
  assignedIds.add(assignment.id);
  assignedPaths.add(assignment.path);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase G evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-g-phase-g-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase G Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-g" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-g-phase-g-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase G diff check failed.' }
````
