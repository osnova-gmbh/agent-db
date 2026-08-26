---
id: 001V
phase: '0'
stage: null
executionPhase: '0'
kind: coordination
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - 001V-A
  - 001V-B
  - 001V-C
  - 001V-D
  - 001V-E
  - 001V-F
  - 001V-G
unlocks:
  - 001O
  - 001W
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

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
zero unassigned blocking mismatches. After the explicit child dependency DAG
completes, merge the seven checksummed operation ledgers in canonical phase
order under `001T` policy, preserve complete final-tree assignments, and hand
one checksummed merged ledger to `001W`, `001C`, `001D`, and `001X`.

## Child contract

All seven children are mandatory and consume `001U`, which carries `001Q`,
`001R`, `001S`, and `001T` transitively. `001V-A`, `001V-B`, `001V-E`,
`001V-F`, and `001V-G` form the first bounded parallel wave; `001V-C` then
consumes `001V-B`; `001V-D` finally consumes both `001V-C` and `001V-E`.
This explicit DAG serializes every known cross-phase source/target move while
preserving safe phase-local parallelism. `001T` supplies the canonical stage
policy and seed map; each child must record every reconciliation operation plus
its phase-local final assignments:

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
wait for the predecessor handoff and ownership release. The eight gate IDs/paths in `001T` evidence
are stricter immutable predecessor outputs during V: each child validates the recorded file hash
and emits only `keep` for those paths. A mismatch reopens T. A source-phase child records a move,
while only the target-phase child writes the target path.

Each child evidence summary must carry the checked-in `001T` `policyVersion` and `policySha256`,
an `operationLedgerSha256`, and a `stageAssignmentLedgerSha256`. Its `operations` array is the
authoritative disposition ledger. Every entry contains `ticketId`, `operation`, `path`, and nested
`stageAssignment` with exactly `policyVersion`, `stage`, `profile`, `gateId`, and `rationale`.
Moves additionally contain `sourcePath`. Removes contain the removed assignment and exactly one of
`replacementTicketId` or `noReplacementReason`. The separate `stageAssignments` array is retained
only as the complete phase-local final-tree projection; removed tickets never appear in it.
Serialize core and nested fields in the order listed, followed by the one operation-specific field.

## Aggregate evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-implementation-ticket-reconciliation.md`.
It must:

1. Link all seven per-phase evidence files and reproduce their source, classified, operation,
   new/final, and disposition totals plus both child ledger checksums.
2. Prove every source ticket has exactly one primary `keep`, `rewrite`, `move`, or `remove`
   operation and every missing ticket has a `new` operation.
3. Validate every child operation against `001T`'s exact core and nested schemas. Prove every move
   has matching source/target records and every remove carries its removed assignment and exactly
   one replacement ID or explicit no-replacement reason. Prove every T-owned gate has exactly one
   `keep` operation at its recorded path and remains byte-identical to T's `contentSha256`.
4. After the child execution DAG completes, merge child `operations` in
   deterministic canonical phase order
   `001V-A` → `001V-B` → `001V-C` → `001V-D` → `001V-E` → `001V-F` → `001V-G`.
   Coalesce only byte-equivalent duplicate move operations. Reject duplicate or conflicting ticket
   IDs, active paths, operations, policy versions, assignments, or replacement dispositions.
5. Merge the seven phase-local `stageAssignments` lists in the same order. Rediscover the final
   A–G tree dynamically and prove every final ID/path has exactly one Stage 0–7, non-empty
   profile/track, and gate plus a matching non-remove operation carrying policy version and
   rationale. Prove every removed ticket ID is absent; if a replacement reuses its path, that path
   must resolve only to the replacement ID.
6. Record a cross-phase mismatch ledger with owner, resolution ticket, blocking status, and
   canonical section. The final unassigned blocking count must be zero.
7. Record citation validation against the checksummed consolidated specification 1.1 and reject
   historical split documents or stale embedded excerpts as semantic authority.
8. Record dependency validation for dangling IDs, self-dependencies, parent/required-leaf
   composition, stage inversions, optional-to-baseline inversions, move targets, gate membership,
   and aggregate-suite membership.
9. Start the evidence with a fenced JSON summary containing `phases`,
   `executionWaves`, `mergeOrder`, `handoffs`, `policyVersion`, `policySha256`,
   `sourceTicketCount`, `classifiedSourceTicketCount`,
   `evidenceRowCount`, `operationCount`, `dispositionCounts`, `perPhaseDispositionCounts`,
   `unassignedOperationCount`, `operationConflictCount`, `childOperationLedgerSha256`,
   `operationLedgerSha256`, `finalTicketCount`, `stageAssignmentCount`,
   `unassignedStageAssignmentCount`, `stageAssignmentConflictCount`,
   `childStageAssignmentLedgerSha256`, `stageAssignmentLedgerSha256`, `mergedLedgerSha256`,
   `completeOperationCoverage`, `completeStageAssignmentCoverage`, `completeCoverage`,
   `unassignedBlockingMismatchCount`, `operations`, and `stageAssignments`.

The aggregate `operations` array is the dependency-ordered, first-occurrence merge of child
operations. Preserve the final-tree projection shape: every final `stageAssignments` entry contains
exactly `id`, `path`, `stage`, `profile`, and `gateId`; its matching non-remove operation supplies
`policyVersion` and `rationale`. Compute the operation and assignment SHA-256 values over
`JSON.stringify` of their arrays. Compute `mergedLedgerSha256` over `JSON.stringify` of an object
containing, in this order, `policyVersion`, `policySha256`, `mergeOrder`,
`executionWaves`, `childOperationLedgerSha256`,
`childStageAssignmentLedgerSha256`, `operations`, `stageAssignments`, and
`handoffs`. `executionWaves` is exactly
`[["001V-A","001V-B","001V-E","001V-F","001V-G"],["001V-C"],["001V-D"]]`.
The `handoffs` array is exactly `["001W", "001C", "001D", "001X"]`.
`evidenceRowCount` is the sum of child rows before equivalent cross-phase moves
are coalesced; `operationCount` is the merged operation count.

## Stage-map handoff

- Treat `001T`'s stage policy and checked-in seed map as authoritative inputs, not as the final
  post-`001U`/`001V`/`001W` inventory.
- The aggregate `operations` array is the unique merged `001V` mutation ledger. The
  `stageAssignments` array remains a complete five-field final-tree projection: one ID maps to one
  final path and one stage/profile/gate, while its operation supplies policy version and rationale.
  Any child conflict reopens every owner.
- `001W`, `001C`, and `001D` consume this checksummed ledger in their declared sequence and append
  their own `001T`-conforming operation ledgers. `001X` consumes the `001T` seed plus the `001U`,
  merged `001V`, `001W`, `001C`, and `001D` ledgers in dependency order to rebuild the final map
  and derived README/count/registry/gate-list views.
- The checksummed handoff does not make `001C`, `001D`, or `001X` ready early. Their existing
  dependency sequence remains authoritative, and the `001X`-owned Phase 0 README must not be edited
  here.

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
- It must not repair a child phase silently or overlap
  `001Q`/`001R`/`001S`/`001T`/`001U` ownership.
- It must not edit any README, count, registry row, gate-list table, overview table, or the final
  stage map owned by `001X`.
- No child unlocks `001W` or `001C`. The aggregate emits those handoffs only after every criterion
  passes, and neither the children nor aggregate may overlap `001W` execution.

## Acceptance criteria

- [ ] All seven mandatory child tickets and all seven per-phase evidence files are complete.
- [ ] Child execution followed the explicit waves
      `{001V-A,001V-B,001V-E,001V-F,001V-G}` → `{001V-C}` → `{001V-D}`;
      every target child consumed the checksummed source move ledger before
      writing a cross-phase target.
- [ ] Every source and final A–G ticket is covered by an unambiguous disposition; moves, removals,
      and new tickets are fully cross-referenced.
- [ ] Every readiness finding listed above is resolved or assigned to a named mandatory ticket.
- [ ] Canonical citations and all dependency/parent/gate/aggregate relationships pass validation.
- [ ] Each phase reports equal source/classified counts and zero unassigned blocking mismatches.
- [ ] Every child operation ledger matches `001T`'s policy version, checksum, operation schema, and
      nested assignment schema; remove operations retain removed assignments and replacement
      disposition.
- [ ] All seven child operation ledgers are merged in canonical phase order after the dependency
      DAG completes; only identical
      cross-phase moves are coalesced, and operation/ID/path/assignment conflicts are rejected.
- [ ] Every gate listed by `001T` has exactly one `keep` operation at the
      recorded path and its current bytes match T's `contentSha256`; no V child
      edits, moves, removes, or replaces a T-owned gate.
- [ ] Every final child ticket has one valid five-field Stage 0–7/profile/gate assignment and a
      matching policy-versioned operation assignment/rationale; no removed ticket does.
- [ ] The checksummed merged operation and final-assignment ledger is handed to `001W`, `001C`,
      `001D`, and `001X`, while all README/count and final-map updates remain `001X`-owned.
- [ ] Aggregate evidence reports `completeCoverage: true` and
      `completeOperationCoverage: true` and `completeStageAssignmentCoverage: true`, with zero
      unassigned operations, operation conflicts, unassigned stage assignments, stage conflicts,
      and blocking mismatches.
- [ ] `001W` and the downstream `001C` handoff remain blocked unless and until this aggregate is
      complete; `001C` readiness remains subject to the README-defined `001A`/`001W` sequence.
- [ ] No README, count, registry row, gate-list table, overview table, or `001X` final map is changed.

## Acceptance commands (PowerShell)

````powershell
node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed.' }
@'
const fs = require('node:fs');
const nodePath = require('node:path');
const crypto = require('node:crypto');
const phases = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
const mergeOrder = phases.map((phase) => `001V-${phase}`);
const executionWaves = [
  ["001V-A", "001V-B", "001V-E", "001V-F", "001V-G"],
  ["001V-C"],
  ["001V-D"],
];
const handoffs = ['001W', '001C', '001D', '001X'];
const taskRoot = 'docs/sprints/001-agent-db-canonical-implementation/tasks';
const evidenceRoot = 'docs/sprints/001-agent-db-canonical-implementation/evidence';
const normalize = (value) => value.replaceAll('\\', '/');
const sha256 = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const exactKeys = (value, expected) =>
  JSON.stringify(Object.keys(value)) === JSON.stringify(expected);
const compareKeys = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
const operationNames = ['keep', 'rewrite', 'move', 'remove', 'new'];
const operationFields = ['ticketId', 'operation', 'path', 'stageAssignment'];
const assignmentFields = ['policyVersion', 'stage', 'profile', 'gateId', 'rationale'];
const finalAssignmentFields = ['id', 'path', 'stage', 'profile', 'gateId'];
function readSummary(file) {
  const text = fs.readFileSync(file, 'utf8');
  const match = text.match(/```json\s*([\s\S]*?)```/);
  if (!match) throw new Error(`Missing evidence summary in ${file}`);
  return JSON.parse(match[1]);
}
const seed = JSON.parse(
  fs.readFileSync(`${taskRoot}/phase-0/evidence/001t-stage-policy-seed.json`, 'utf8'),
);
const { sha256: policySha256, ...policyPayload } = seed.policy ?? {};
if (!seed.policy?.version ||
    !/^[a-f0-9]{64}$/i.test(policySha256 ?? '') ||
    sha256(policyPayload) !== policySha256) {
  throw new Error('Invalid 001T policy identity or checksum');
}
const gateStages = new Map((seed.gates ?? []).map(({ id, stage }) => [id, stage]));
const seedGates = new Map((seed.gates ?? []).map((gate) => [gate.id, gate]));
if (
  seedGates.size !== 8 ||
  [...seedGates.values()].some(
    ({ path, contentSha256 }) =>
      !path || !/^[a-f0-9]{64}$/.test(contentSha256 ?? ""),
  )
) {
  throw new Error("001T gate identity/content checksums are incomplete");
}
const seenSeedGates = new Set();
function validateAssignment(assignment, label, policyVersion, finalRecord = false) {
  const fields = finalRecord ? finalAssignmentFields : assignmentFields;
  if (!assignment || !exactKeys(assignment, fields)) {
    throw new Error(`Invalid ${label} assignment fields`);
  }
  if (!Number.isInteger(assignment.stage) ||
      assignment.stage < 0 ||
      assignment.stage > 7 ||
      typeof assignment.profile !== 'string' ||
      !assignment.profile.trim() ||
      typeof assignment.gateId !== 'string' ||
      !assignment.gateId.trim() ||
      gateStages.get(assignment.gateId) !== assignment.stage) {
    throw new Error(`Invalid ${label} assignment`);
  }
  if (finalRecord) {
    if (typeof assignment.id !== 'string' ||
        !assignment.id ||
        typeof assignment.path !== 'string' ||
        assignment.path !== normalize(assignment.path)) {
      throw new Error(`Invalid ${label} final identity`);
    }
  } else if (assignment.policyVersion !== policyVersion ||
             typeof assignment.rationale !== 'string' ||
             !assignment.rationale.trim()) {
    throw new Error(`Invalid ${label} policy assignment`);
  }
}
function stagePayload(assignment) {
  return {
    stage: assignment.stage,
    profile: assignment.profile,
    gateId: assignment.gateId,
  };
}
function validateOperation(operation, label, policyVersion) {
  if (!operationNames.includes(operation?.operation) ||
      typeof operation.ticketId !== 'string' ||
      !operation.ticketId ||
      typeof operation.path !== 'string' ||
      operation.path !== normalize(operation.path)) {
    throw new Error(`Invalid ${label} operation identity`);
  }
  const fields = [...operationFields];
  if (operation.operation === 'move') {
    fields.push('sourcePath');
    if (typeof operation.sourcePath !== 'string' ||
        operation.sourcePath !== normalize(operation.sourcePath) ||
        operation.sourcePath === operation.path) {
      throw new Error(`Invalid ${label} move paths`);
    }
  } else if (operation.operation === 'remove') {
    const hasReplacement = typeof operation.replacementTicketId === 'string' &&
      operation.replacementTicketId.trim();
    const hasNoReplacement = typeof operation.noReplacementReason === 'string' &&
      operation.noReplacementReason.trim();
    if (Boolean(hasReplacement) === Boolean(hasNoReplacement)) {
      throw new Error(`${label} remove needs one replacement disposition`);
    }
    fields.push(hasReplacement ? 'replacementTicketId' : 'noReplacementReason');
  }
  if (!exactKeys(operation, fields)) throw new Error(`Invalid ${label} operation fields`);
  validateAssignment(operation.stageAssignment, `${label} operation`, policyVersion);
}
const childOperationLedgerSha256 = {};
const childStageAssignmentLedgerSha256 = {};
const perPhaseDispositionCounts = {};
const mergedOperations = [];
const operationById = new Map();
const activeOperationPathOwners = new Map();
const mergedAssignments = [];
const assignmentById = new Map();
const assignmentByPath = new Map();
const operationOccurrences = new Map();
let sourceTicketCount = 0;
let classifiedSourceTicketCount = 0;
let evidenceRowCount = 0;
for (const phase of phases) {
  const key = phase.toLowerCase();
  const localPrefix = `${taskRoot}/phase-${key}/`;
  const evidencePath = `${evidenceRoot}/001v-${key}-phase-${key}-reconciliation.md`;
  const summary = readSummary(evidencePath);
  if (summary.phase !== phase ||
      summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
      summary.policyVersion !== seed.policy.version ||
      summary.policySha256 !== policySha256 ||
      summary.evidenceRowCount !== summary.operationCount ||
      !Array.isArray(summary.operations) ||
      summary.operations.length !== summary.operationCount ||
      summary.unassignedOperationCount !== 0 ||
      summary.operationConflictCount !== 0 ||
      summary.operationLedgerSha256 !== sha256(summary.operations) ||
      summary.finalTicketCount !== summary.stageAssignmentCount ||
      !Array.isArray(summary.stageAssignments) ||
      summary.stageAssignments.length !== summary.stageAssignmentCount ||
      summary.unassignedStageAssignmentCount !== 0 ||
      summary.stageAssignmentConflictCount !== 0 ||
      summary.stageAssignmentLedgerSha256 !== sha256(summary.stageAssignments) ||
      summary.unassignedBlockingMismatchCount !== 0) {
    throw new Error(`Incomplete ${phase} evidence`);
  }
  const operationOrder = [...summary.operations].sort((left, right) =>
    compareKeys(
      [normalize(left.path), left.ticketId, left.operation].join('\0'),
      [normalize(right.path), right.ticketId, right.operation].join('\0'),
    ));
  const assignmentOrder = [...summary.stageAssignments].sort((left, right) =>
    compareKeys(
      [normalize(left.path), left.id].join('\0'),
      [normalize(right.path), right.id].join('\0'),
    ));
  if (JSON.stringify(operationOrder) !== JSON.stringify(summary.operations) ||
      JSON.stringify(assignmentOrder) !== JSON.stringify(summary.stageAssignments)) {
    throw new Error(`Phase ${phase} ledgers are not in deterministic order`);
  }
  if (!exactKeys(summary.dispositionCounts ?? {}, operationNames)) {
    throw new Error(`Invalid Phase ${phase} disposition schema`);
  }
  for (const name of operationNames) {
    const actual = summary.operations.filter(({ operation }) => operation === name).length;
    if (!Number.isInteger(summary.dispositionCounts?.[name]) ||
        summary.dispositionCounts[name] !== actual) {
      throw new Error(`Invalid ${phase} disposition count ${name}`);
    }
  }
  sourceTicketCount += summary.sourceTicketCount;
  classifiedSourceTicketCount += summary.classifiedSourceTicketCount;
  evidenceRowCount += summary.operationCount;
  childOperationLedgerSha256[`001V-${phase}`] = summary.operationLedgerSha256;
  childStageAssignmentLedgerSha256[`001V-${phase}`] =
    summary.stageAssignmentLedgerSha256;
  perPhaseDispositionCounts[phase] = summary.dispositionCounts;
  const childOperationIds = new Set();
  const childFinalById = new Map();
  for (const assignment of summary.stageAssignments) {
    validateAssignment(assignment, `Phase ${phase} final`, summary.policyVersion, true);
    if (!assignment.path.startsWith(localPrefix) ||
        childFinalById.has(assignment.id) ||
        assignmentById.has(assignment.id) ||
        assignmentByPath.has(assignment.path)) {
      throw new Error(`Conflicting Phase ${phase} final assignment ${assignment.id}`);
    }
    childFinalById.set(assignment.id, assignment);
    assignmentById.set(assignment.id, assignment);
    assignmentByPath.set(assignment.path, assignment.id);
    mergedAssignments.push(assignment);
  }
  for (const operation of summary.operations) {
    validateOperation(operation, `Phase ${phase} ${operation?.ticketId}`, summary.policyVersion);
    const seedGate = seedGates.get(operation.ticketId);
    if (seedGate) {
      const gatePath = normalize(seedGate.path);
      const currentContentSha256 = crypto
        .createHash("sha256")
        .update(fs.readFileSync(gatePath))
        .digest("hex");
      if (
        operation.operation !== "keep" ||
        normalize(operation.path) !== gatePath ||
        currentContentSha256 !== seedGate.contentSha256 ||
        seenSeedGates.has(operation.ticketId)
      ) {
        throw new Error(`001V modified T-owned gate ${operation.ticketId}`);
      }
      seenSeedGates.add(operation.ticketId);
    }
    if (childOperationIds.has(operation.ticketId)) {
      throw new Error(`Duplicate Phase ${phase} operation ${operation.ticketId}`);
    }
    childOperationIds.add(operation.ticketId);
    const occurrences = operationOccurrences.get(operation.ticketId) ?? [];
    occurrences.push(phase);
    operationOccurrences.set(operation.ticketId, occurrences);
    if (operation.operation === 'move') {
      if (!operation.sourcePath.startsWith(localPrefix) &&
          !operation.path.startsWith(localPrefix)) {
        throw new Error(`Phase ${phase} does not own move ${operation.ticketId}`);
      }
    } else if (!operation.path.startsWith(localPrefix)) {
      throw new Error(`Phase ${phase} does not own operation ${operation.ticketId}`);
    }
    const localFinal = childFinalById.get(operation.ticketId);
    if (operation.operation === 'remove') {
      if (localFinal) {
        throw new Error(`Removed Phase ${phase} ticket is still final: ${operation.ticketId}`);
      }
    } else if (operation.path.startsWith(localPrefix) &&
               (!localFinal ||
                localFinal.path !== operation.path ||
                JSON.stringify(stagePayload(localFinal)) !==
                  JSON.stringify(stagePayload(operation.stageAssignment)))) {
      throw new Error(`Phase ${phase} operation/final mismatch ${operation.ticketId}`);
    }
    const existing = operationById.get(operation.ticketId);
    if (existing) {
      if (operation.operation !== 'move' ||
          existing.operation !== 'move' ||
          JSON.stringify(existing) !== JSON.stringify(operation)) {
        throw new Error(`Conflicting child operation for ${operation.ticketId}`);
      }
    } else {
      operationById.set(operation.ticketId, operation);
      mergedOperations.push(operation);
    }
    if (operation.operation !== 'remove') {
      const owner = activeOperationPathOwners.get(operation.path);
      if (owner && owner !== operation.ticketId) {
        throw new Error(`Conflicting active operation path ${operation.path}`);
      }
      activeOperationPathOwners.set(operation.path, operation.ticketId);
    }
  }
  const classifiedOperationCount = summary.operations.filter(
    ({ operation, sourcePath }) =>
      operation !== "new" &&
      (operation !== "move" || sourcePath.startsWith(localPrefix)),
  ).length;
  if (classifiedOperationCount !== summary.classifiedSourceTicketCount) {
    throw new Error(`Phase ${phase} source operation coverage failed`);
  }
  const moveOutCount = summary.operations.filter(
    ({ operation, path, sourcePath }) =>
      operation === "move" &&
      sourcePath.startsWith(localPrefix) &&
      !path.startsWith(localPrefix),
  ).length;
  const moveInCount = summary.operations.filter(
    ({ operation, path, sourcePath }) =>
      operation === "move" &&
      !sourcePath.startsWith(localPrefix) &&
      path.startsWith(localPrefix),
  ).length;
  const expectedFinalCount =
    summary.sourceTicketCount -
    summary.dispositionCounts.remove -
    moveOutCount +
    summary.dispositionCounts.new +
    moveInCount;
  if (expectedFinalCount !== summary.finalTicketCount) {
    throw new Error(`Phase ${phase} operation/final-tree coverage failed`);
  }
  for (const [ticketId, assignment] of childFinalById) {
    const operation = summary.operations.find((candidate) =>
      candidate.ticketId === ticketId &&
      candidate.operation !== 'remove' &&
      candidate.path === assignment.path);
    if (!operation) throw new Error(`Final Phase ${phase} ticket lacks an operation: ${ticketId}`);
  }
}
if (seenSeedGates.size !== seedGates.size) {
  const missing = [...seedGates.keys()].filter((id) => !seenSeedGates.has(id));
  throw new Error(`001V gate keep coverage is incomplete: ${missing.join(", ")}`);
}
for (const operation of mergedOperations) {
  const occurrences = operationOccurrences.get(operation.ticketId) ?? [];
  if (operation.operation === 'move') {
    const sourceMatch = operation.sourcePath.match(/\/phase-([a-g])\//);
    const targetMatch = operation.path.match(/\/phase-([a-g])\//);
    if (!sourceMatch || !targetMatch) {
      throw new Error(`Move path lacks phase ownership ${operation.ticketId}`);
    }
    const owners = [...new Set([sourceMatch[1].toUpperCase(), targetMatch[1].toUpperCase()])];
    if (JSON.stringify([...occurrences].sort()) !== JSON.stringify([...owners].sort())) {
      throw new Error(`Move source/target evidence mismatch ${operation.ticketId}`);
    }
  } else if (occurrences.length !== 1) {
    throw new Error(`Operation has conflicting child owners ${operation.ticketId}`);
  }
}
for (const operation of mergedOperations) {
  const assignment = assignmentById.get(operation.ticketId);
  if (operation.operation === 'remove') {
    if (assignment) throw new Error(`Removed ticket has final assignment ${operation.ticketId}`);
    if (operation.replacementTicketId &&
        !assignmentById.has(operation.replacementTicketId)) {
      throw new Error(`Missing replacement assignment ${operation.replacementTicketId}`);
    }
    continue;
  }
  if (!assignment ||
      assignment.path !== operation.path ||
      JSON.stringify(stagePayload(assignment)) !==
        JSON.stringify(stagePayload(operation.stageAssignment))) {
    throw new Error(`Merged operation/final mismatch ${operation.ticketId}`);
  }
}
for (const [ticketId, assignment] of assignmentById) {
  const operation = operationById.get(ticketId);
  if (!operation ||
      operation.operation === 'remove' ||
      operation.path !== assignment.path) {
    throw new Error(`Final ticket lacks merged operation ${ticketId}`);
  }
}
const discoveredById = new Map();
const discoveredByPath = new Map();
function discover(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = nodePath.join(directory, entry.name);
    if (entry.isDirectory()) {
      discover(file);
      continue;
    }
    if (!entry.isFile() || entry.name === 'README.md' || !entry.name.endsWith('.md')) continue;
    const heading = fs.readFileSync(file, 'utf8').match(/^#\s+([A-G]-(?:[A-Z]+-)?\d{3}):/m);
    if (!heading) throw new Error(`Cannot read ticket ID from ${file}`);
    const ticketId = heading[1];
    const relativePath = normalize(nodePath.relative('.', file));
    if (discoveredById.has(ticketId) || discoveredByPath.has(relativePath)) {
      throw new Error(`Duplicate final ticket ${ticketId}`);
    }
    discoveredById.set(ticketId, relativePath);
    discoveredByPath.set(relativePath, ticketId);
  }
}
for (const phase of phases) discover(`${taskRoot}/phase-${phase.toLowerCase()}`);
if (discoveredById.size !== mergedAssignments.length) {
  throw new Error('Merged assignment count does not cover the discovered final tree');
}
for (const [ticketId, file] of discoveredById) {
  if (assignmentById.get(ticketId)?.path !== file) {
    throw new Error(`Missing or stale final assignment ${ticketId}`);
  }
}
for (const assignment of mergedAssignments) {
  if (discoveredByPath.get(assignment.path) !== assignment.id) {
    throw new Error(`Assignment points to a nonexistent final ticket ${assignment.id}`);
  }
}
const mergedDispositionCounts = Object.fromEntries(
  operationNames.map((name) => [
    name,
    mergedOperations.filter(({ operation }) => operation === name).length,
  ]),
);
if (
  sourceTicketCount -
    mergedDispositionCounts.remove +
    mergedDispositionCounts.new !==
  discoveredById.size
) {
  throw new Error("Merged operation/final-tree count coverage failed");
}
const aggregate = readSummary(
  `${evidenceRoot}/001v-implementation-ticket-reconciliation.md`,
);
if (JSON.stringify(aggregate.phases) !== JSON.stringify(phases) ||
    JSON.stringify(aggregate.executionWaves) !== JSON.stringify(executionWaves) ||
    JSON.stringify(aggregate.mergeOrder) !== JSON.stringify(mergeOrder) ||
    JSON.stringify(aggregate.handoffs) !== JSON.stringify(handoffs) ||
    aggregate.policyVersion !== seed.policy.version ||
    aggregate.policySha256 !== policySha256 ||
    aggregate.sourceTicketCount !== sourceTicketCount ||
    aggregate.classifiedSourceTicketCount !== classifiedSourceTicketCount ||
    aggregate.sourceTicketCount !== aggregate.classifiedSourceTicketCount ||
    aggregate.evidenceRowCount !== evidenceRowCount ||
    aggregate.operationCount !== mergedOperations.length ||
    aggregate.unassignedOperationCount !== 0 ||
    aggregate.operationConflictCount !== 0 ||
    aggregate.finalTicketCount !== discoveredById.size ||
    aggregate.stageAssignmentCount !== mergedAssignments.length ||
    aggregate.unassignedStageAssignmentCount !== 0 ||
    aggregate.stageAssignmentConflictCount !== 0 ||
    aggregate.unassignedBlockingMismatchCount !== 0 ||
    aggregate.completeCoverage !== true ||
    aggregate.completeOperationCoverage !== true ||
    aggregate.completeStageAssignmentCoverage !== true ||
    JSON.stringify(aggregate.childOperationLedgerSha256) !==
      JSON.stringify(childOperationLedgerSha256) ||
    JSON.stringify(aggregate.childStageAssignmentLedgerSha256) !==
      JSON.stringify(childStageAssignmentLedgerSha256) ||
    JSON.stringify(aggregate.perPhaseDispositionCounts) !==
      JSON.stringify(perPhaseDispositionCounts) ||
    JSON.stringify(aggregate.dispositionCounts) !==
      JSON.stringify(mergedDispositionCounts) ||
    JSON.stringify(aggregate.operations) !== JSON.stringify(mergedOperations) ||
    JSON.stringify(aggregate.stageAssignments) !== JSON.stringify(mergedAssignments)) {
  throw new Error('Aggregate 001V coverage failed');
}
if (!exactKeys(aggregate.dispositionCounts ?? {}, operationNames)) {
  throw new Error('Invalid aggregate disposition schema');
}
for (const name of operationNames) {
  const actual = mergedDispositionCounts[name];
  if (!Number.isInteger(aggregate.dispositionCounts?.[name]) ||
      aggregate.dispositionCounts[name] !== actual) {
    throw new Error(`Invalid aggregate disposition count ${name}`);
  }
}
if (aggregate.operationLedgerSha256 !== sha256(aggregate.operations) ||
    aggregate.stageAssignmentLedgerSha256 !== sha256(aggregate.stageAssignments)) {
  throw new Error('Aggregate ledger checksum failed');
}
const mergedLedgerPayload = {
  policyVersion: aggregate.policyVersion,
  policySha256: aggregate.policySha256,
  mergeOrder: aggregate.mergeOrder,
  executionWaves: aggregate.executionWaves,
  childOperationLedgerSha256: aggregate.childOperationLedgerSha256,
  childStageAssignmentLedgerSha256: aggregate.childStageAssignmentLedgerSha256,
  operations: aggregate.operations,
  stageAssignments: aggregate.stageAssignments,
  handoffs: aggregate.handoffs,
};
if (aggregate.mergedLedgerSha256 !== sha256(mergedLedgerPayload)) {
  throw new Error('Aggregate merged-ledger checksum failed');
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Aggregate 001V evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-{a,b,c,d,e,f,g}/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-*.md"
if ($LASTEXITCODE -ne 0) { throw 'Aggregate 001V Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks" "docs/sprints/001-agent-db-canonical-implementation/evidence"
if ($LASTEXITCODE -ne 0) { throw 'Aggregate 001V diff check failed.' }
````
