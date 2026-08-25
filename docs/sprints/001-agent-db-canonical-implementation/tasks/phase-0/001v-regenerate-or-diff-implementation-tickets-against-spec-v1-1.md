# 001V: Regenerate or diff implementation tickets against specification 1.1

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` on all seven `001V-*` children  
**Dependencies:** [`001V-A`](001v-a-reconcile-phase-a-tickets.md), [`001V-B`](001v-b-reconcile-phase-b-tickets.md), [`001V-C`](001v-c-reconcile-phase-c-tickets.md), [`001V-D`](001v-d-reconcile-phase-d-tickets.md), [`001V-E`](001v-e-reconcile-phase-e-tickets.md), [`001V-F`](001v-f-reconcile-phase-f-tickets.md), [`001V-G`](001v-g-reconcile-phase-g-tickets.md)  
**Unlocks:** [`001W`](001w-add-capability-profile-gating-tickets.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Coordinate and validate the seven phase-local implementation-ticket reconciliations. Prove complete
A–G coverage, coherent cross-phase moves and dependencies, current specification 1.1 citations, and
zero unassigned blocking mismatches. Merge the child stage assignments under `001T` policy before
capability-profile ticket `001W` or the downstream `001C` handoff can proceed.

## Child contract

All seven children are mandatory and depend directly on `001U`, which carries `001Q`, `001R`,
`001S`, and `001T` transitively. `001T` supplies the canonical stage policy and seed map; each child
must record its post-reconciliation stage assignments for `001X` to build the final map:

| Child    | Exclusive non-README phase ownership | Required evidence                           |
| -------- | ------------------------------------ | ------------------------------------------- |
| `001V-A` | `tasks/phase-a/**`                   | `evidence/001v-a-phase-a-reconciliation.md` |
| `001V-B` | `tasks/phase-b/**`                   | `evidence/001v-b-phase-b-reconciliation.md` |
| `001V-C` | `tasks/phase-c/**`                   | `evidence/001v-c-phase-c-reconciliation.md` |
| `001V-D` | `tasks/phase-d/**`                   | `evidence/001v-d-phase-d-reconciliation.md` |
| `001V-E` | `tasks/phase-e/**`                   | `evidence/001v-e-phase-e-reconciliation.md` |
| `001V-F` | `tasks/phase-f/**`                   | `evidence/001v-f-phase-f-reconciliation.md` |
| `001V-G` | `tasks/phase-g/**`                   | `evidence/001v-g-phase-g-reconciliation.md` |

Within each phase, paths or ticket groups already claimed by `001Q`, `001R`, `001S`, or `001U`
remain exceptions to the child's phase lock. No child may edit those groups concurrently; it must
wait for the predecessor handoff and ownership release. A source-phase child records a move, while
only the target-phase child writes the target path.

## Aggregate evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-implementation-ticket-reconciliation.md`.
It must:

1. Link all seven per-phase evidence files and reproduce their source, classified, new/final, and
   disposition totals.
2. Prove every source ticket has exactly one primary `keep`, `rewrite`, `move`, or `remove`
   disposition and every missing ticket has a `new` row.
3. Prove every final ticket is covered, every move has one source and one target, every removal has
   a reason/replacement, and no ticket ID or owned path has conflicting dispositions.
4. Prove that, within each child, every final `keep`, `rewrite`, `move`, or `new` ticket has exactly
   one evidence record containing its final ID/path, canonical Stage 0–7, non-empty profile/track,
   and owning gate under `001T` policy. Removed tickets have no final stage assignment.
5. Merge child stage assignments by final ID/path. Coalesce only equivalent five-field cross-phase
   move records and reject any conflicting ID, path, stage, profile, or gate assignment.
6. Record a cross-phase mismatch ledger with owner, resolution ticket, blocking status, and
   canonical section. The final unassigned blocking count must be zero.
7. Record citation validation against the checksummed consolidated specification 1.1 and reject
   historical split documents or stale embedded excerpts as semantic authority.
8. Record dependency validation for dangling IDs, self-dependencies, parent/required-leaf
   composition, stage inversions, optional-to-baseline inversions, move targets, gate membership,
   and aggregate-suite membership.
9. Hand one merged stage-assignment ledger to both `001W` and `001X`. Start the evidence with a
   fenced JSON summary containing `phases`, `sourceTicketCount`, `classifiedSourceTicketCount`,
   `evidenceRowCount`, `finalTicketCount`, `stageAssignmentCount`,
   `unassignedStageAssignmentCount`, `stageAssignmentConflictCount`,
   `completeStageAssignmentCoverage`, `completeCoverage`, `unassignedBlockingMismatchCount`,
   `stageAssignments`, and per-phase disposition totals. Every `stageAssignments` entry contains
   `id`, final `path`, `stage`, `profile`, and `gateId`.

## Stage-map handoff

- Treat `001T`'s stage policy and checked-in seed map as authoritative inputs, not as the final
  post-`001U`/`001V`/`001W` inventory.
- The aggregate `stageAssignments` array is the unique merged ledger. An ID maps to one final path,
  and a final path maps to one ID, stage, profile/track, and owning gate. Identical duplicate records
  created by a cross-phase move are coalesced; any difference reopens both owning children.
- `001W` consumes the merged ledger when finalizing capability-profile details and records its
  deltas. `001X` consumes the `001T` seed, this merged ledger, and `001W` deltas to build the final
  stage map and derived README/count/registry/gate-list views.
- This aggregate records the downstream `001C` handoff where represented, but does not make `001C`
  ready by itself. The `001X`-owned Phase 0 README defines `001C` sequencing after `001A`/`001W`;
  this ticket must not edit that README.

## Required coverage decision

The aggregate must explicitly confirm the readiness findings are completely assigned:

- **A:** reusable foundation plus corrected migration/identity, object-type version, event, and
  Stage 0/1 gate work;
- **B:** Stage 2 publication/query/run/admission, attempt-before-execution, Stage 3 hardening, and
  Stage 4 case reslice;
- **C:** exact command parents, intake/resolution, immutable provenance, stream prerequisites, and
  complete coordination gate;
- **D:** event streams, completion registry, action command parents, fenced artifact upload leases,
  and complete Stage 5/release gates;
- **E:** mandatory baseline catalog/evaluation versus optional modules, ingestion, analytics, and
  learning, with module/evaluation splits and profile details deferred to `001W`;
- **F:** optional governed evolution plus a mandatory baseline runtime-DDL and
  `capability_not_installed` negative path, with profile details deferred to `001W`;
- **G:** complete release aggregation, operational envelope, one-writer migration/cutover, and the
  boundary keeping public product/auth/billing surfaces outside AgentDb.

If any row is missing, contradictory, unsupported by specification 1.1, or assigned only to an
optional future ticket while blocking baseline dispatch, this aggregate remains blocked and the
owning child must be reopened.

## Ownership and concurrency

- This aggregate is read-only over `tasks/phase-a/**` through `tasks/phase-g/**`; the children own
  those directories.
- It exclusively owns
  `evidence/001v-implementation-ticket-reconciliation.md` and coordination of child reopen/handoff
  decisions.
- It must not repair a child phase silently or overlap `001Q`/`001R`/`001S`/`001U` ownership.
- It must not edit any README, count, registry row, gate-list table, overview table, or the final
  stage map owned by `001X`.
- No child unlocks `001W` or `001C`. The aggregate emits those handoffs only after every criterion
  passes, and neither the children nor aggregate may overlap `001W` execution.

## Acceptance criteria

- [ ] All seven mandatory child tickets and all seven per-phase evidence files are complete.
- [ ] Every source and final A–G ticket is covered by an unambiguous disposition; moves, removals,
      and new tickets are fully cross-referenced.
- [ ] Every readiness finding listed above is resolved or assigned to a named mandatory ticket.
- [ ] Canonical citations and all dependency/parent/gate/aggregate relationships pass validation.
- [ ] Each phase reports equal source/classified counts and zero unassigned blocking mismatches.
- [ ] Every final child ticket has one valid Stage 0–7/profile/gate assignment; merged IDs and paths
      are complete, unique, and nonconflicting under `001T` policy.
- [ ] The merged stage-assignment ledger is handed to `001W` and `001X`, while all README/count and
      final-map updates remain `001X`-owned.
- [ ] Aggregate evidence reports `completeCoverage: true` and
      `completeStageAssignmentCoverage: true`, with zero unassigned stage assignments, stage
      conflicts, and blocking mismatches.
- [ ] `001W` and the downstream `001C` handoff remain blocked unless and until this aggregate is
      complete; `001C` readiness remains subject to the README-defined `001A`/`001W` sequence.
- [ ] No README, count, registry row, gate-list table, overview table, or `001X` final map is changed.

## Acceptance commands (PowerShell)

````powershell
node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed.' }
@'
const fs = require('node:fs');
function readSummary(path) {
  const text = fs.readFileSync(path, 'utf8');
  const match = text.match(/```json\s*([\s\S]*?)```/);
  if (!match) throw new Error(`Missing evidence summary in ${path}`);
  return JSON.parse(match[1]);
}
function validateAssignments(summary, label) {
  if (summary.finalTicketCount !== summary.stageAssignmentCount ||
      summary.unassignedStageAssignmentCount !== 0 ||
      summary.stageAssignmentConflictCount !== 0 ||
      !Array.isArray(summary.stageAssignments) ||
      summary.stageAssignments.length !== summary.stageAssignmentCount) {
    throw new Error(`${label} stage-assignment counts failed`);
  }
  const ids = new Set();
  const paths = new Set();
  return summary.stageAssignments.map((assignment) => {
    if (!assignment.id ||
        !assignment.path ||
        !Number.isInteger(assignment.stage) ||
        assignment.stage < 0 ||
        assignment.stage > 7 ||
        typeof assignment.profile !== 'string' ||
        !assignment.profile.trim() ||
        typeof assignment.gateId !== 'string' ||
        !assignment.gateId.trim()) {
      throw new Error(`Invalid ${label} stage assignment: ${assignment.id}`);
    }
    const normalized = {
      id: assignment.id,
      path: assignment.path.replaceAll('\\', '/'),
      stage: assignment.stage,
      profile: assignment.profile,
      gateId: assignment.gateId,
    };
    if (ids.has(normalized.id) || paths.has(normalized.path)) {
      throw new Error(`Duplicate ${label} stage assignment: ${normalized.id}`);
    }
    ids.add(normalized.id);
    paths.add(normalized.path);
    return normalized;
  });
}
const mergedById = new Map();
const mergedPathOwners = new Map();
for (const phase of ['A', 'B', 'C', 'D', 'E', 'F', 'G']) {
  const key = phase.toLowerCase();
  const path = `docs/sprints/001-agent-db-canonical-implementation/evidence/001v-${key}-phase-${key}-reconciliation.md`;
  const summary = readSummary(path);
  if (summary.phase !== phase ||
      summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
      summary.unassignedBlockingMismatchCount !== 0) {
    throw new Error(`Incomplete ${phase} evidence`);
  }
  for (const name of ['keep', 'rewrite', 'move', 'remove', 'new']) {
    if (!Number.isInteger(summary.dispositionCounts[name])) {
      throw new Error(`Missing ${phase} disposition ${name}`);
    }
  }
  for (const assignment of validateAssignments(summary, `Phase ${phase}`)) {
    const existing = mergedById.get(assignment.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(assignment)) {
      throw new Error(`Conflicting child stage assignment for ${assignment.id}`);
    }
    const pathOwner = mergedPathOwners.get(assignment.path);
    if (pathOwner && pathOwner !== assignment.id) {
      throw new Error(`Conflicting child stage path ${assignment.path}`);
    }
    mergedById.set(assignment.id, assignment);
    mergedPathOwners.set(assignment.path, assignment.id);
  }
}
const aggregate = readSummary(
  'docs/sprints/001-agent-db-canonical-implementation/evidence/001v-implementation-ticket-reconciliation.md',
);
const aggregateAssignments = validateAssignments(aggregate, 'Aggregate 001V');
if (JSON.stringify(aggregate.phases) !== JSON.stringify(['A', 'B', 'C', 'D', 'E', 'F', 'G']) ||
    aggregate.sourceTicketCount !== aggregate.classifiedSourceTicketCount ||
    aggregate.completeCoverage !== true ||
    aggregate.completeStageAssignmentCoverage !== true ||
    aggregate.finalTicketCount !== mergedById.size ||
    aggregate.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Aggregate 001V coverage failed');
}
if (aggregateAssignments.length !== mergedById.size) {
  throw new Error('Aggregate 001V stage-assignment coverage failed');
}
for (const assignment of aggregateAssignments) {
  if (JSON.stringify(mergedById.get(assignment.id)) !== JSON.stringify(assignment)) {
    throw new Error(`Aggregate stage-assignment mismatch for ${assignment.id}`);
  }
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Aggregate 001V evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-{a,b,c,d,e,f,g}/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-*.md"
if ($LASTEXITCODE -ne 0) { throw 'Aggregate 001V Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks" "docs/sprints/001-agent-db-canonical-implementation/evidence"
if ($LASTEXITCODE -ne 0) { throw 'Aggregate 001V diff check failed.' }
````
