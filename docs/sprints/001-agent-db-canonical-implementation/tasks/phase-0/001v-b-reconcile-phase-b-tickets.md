# 001V-B: Reconcile Phase B tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reslice every Phase B implementation ticket around canonical Stages 2, 3, and 4. Fill the missing
publication/query/run vertical, make attempts mandatory before production execution, and move case
and coordination work to its actual execution stage.

## Required disposition evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-b-phase-b-reconciliation.md`.
Inventory the Phase B directory before editing and give every source ticket exactly one primary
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

## Required Phase B reconciliation

Apply every Phase B finding in the readiness assessment:

1. **Stage 4 cases:** move `B-001`–`B-018` case types, cases, participants, state, and completion
   work to the Stage 4 slice. Refresh source-less case and immutable object/type-version rules.
2. **Parent and attempt invariants:** rewrite `B-027`–`B-031` for run-only, task-only, and
   run-plus-task work/execution parents. Inherit publication routing, reject parent/case/routing
   mismatches, and require a current fenced attempt before every production execution.
3. **Model-call admission:** add immutable `model_call_intents` and token/cost budget reservations
   before provider dispatch in `B-034` or its explicit replacement.
4. **Stage 2 queue path:** retain `B-038`–`B-047` only after they depend on run admission,
   publication routing, deterministic dispatch identity, and transport-not-truth boundaries.
5. **Stage 2 worker path:** retain relevant claim/heartbeat/settlement work in `B-048`–`B-057`,
   `B-073`–`B-075`, and `B-082` only after adding runs, grants, reservations, pool-worker context,
   and claim-created attempts.
6. **Stage 3 hardening:** move `B-058`–`B-065`, `B-075`, `B-076`, `B-080`, and `B-081` park,
   redrive, dead-letter, checkpoint, and coordination-hardening work to Stage 3.
7. **Command ownership:** move `B-CMD-024`–`B-CMD-028` and `B-066` schedule/timer work to Phase C,
   or make it depend explicitly on the Phase C implementation that owns the behavior.
8. **Vertical and gate:** rewrite `B-077` as
   query → run → grant → reservations → run-only work → dispatch → pool claim → attempt →
   execution → result artifact → restart. Replace `B-083` with the canonical Stage 2
   publication/run/admission gate.
9. **Phase inversion:** consume the `001U` disposition for `B-FR-019` and move it to the phase that
   contains its actual dependency instead of retaining a forward dependency on `C-041`.
10. **Missing Stage 2 slice:** consume `001Q`/`001R`/`001S` outputs and add any still-missing
    schema, command, API, integration, and QA tickets for publishers, definitions, immutable
    versions, installations, deployments, deployment pools, worker identities, entitlement/quota
    snapshots, object-backed runs, exclusive `run_access_grants`, `run_event_stream`,
    usage/occupancy/model-call reservations, `accept_query`, `/v1/queries`, `/v1/runs/*`,
    `/v1/agents`, shared-pool claim context, and all sixteen §33.10 tests.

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
  §§8.6–8.7, 11, 23.2–23.3, 24.3, 33.5, 33.10, and 34 Stages 2–4. Historical split documents and
  stale embedded excerpts are not authority.
- Check every dependency, parent/required-leaf relationship, gate membership, move target, and
  unlock. Reject dangling IDs, self-dependencies, stage inversions, execution without a current
  attempt, and Stage 2 gates that omit publication/run/admission coverage.
- Do not edit the Phase B README, counts, registry rows, gate-list tables, or overview tables;
  `001X` owns all of those derived surfaces.
- Resolve each blocking mismatch by a rewritten/moved/new mandatory ticket or assign it explicitly;
  no blocking mismatch may remain unassigned.

## Ownership and concurrency

- This child exclusively owns non-README ticket paths under
  `docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/**` and its evidence file while
  running; the Phase B README remains `001X`-owned.
- Paths or ticket groups claimed by `001Q`, `001R`, `001S`, or `001U` are exceptions to that phase
  lock. Do not edit them concurrently. Wait for the predecessor handoff and ownership release, then
  reconcile its final output without creating a competing copy.
- Coordinate moves into Phase C with `001V-C`; the source child records the `move`, and only the
  target child writes the target directory.
- Other `001V-*` children may run in parallel because they own different phase directories.
- This child does not unlock `001W`; only aggregate `001V` may do so.

## Acceptance criteria

- [ ] Every source Phase B ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] Stage 2 publication/query/run/admission, Stage 3 hardening, and Stage 4 case ownership match
      specification 1.1 and the `001T` stage map.
- [ ] Every production execution path requires a current fenced attempt and exact parent/routing
      consistency.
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
const path = 'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-b-phase-b-reconciliation.md';
const text = fs.readFileSync(path, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase B evidence summary');
const summary = JSON.parse(match[1]);
if (summary.phase !== 'B' ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.finalTicketCount !== summary.stageAssignmentCount ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase B reconciliation summary failed');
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
    throw new Error(`Invalid or duplicate Phase B stage assignment: ${assignment.id}`);
  }
  assignedIds.add(assignment.id);
  assignedPaths.add(assignment.path);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase B evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-b-phase-b-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase B Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-b-phase-b-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase B diff check failed.' }
````
