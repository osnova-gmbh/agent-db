---
id: 001V-D
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies:
  - 001Q
  - 001R
  - 001S
  - 001T
  - 001U
  - 001V-C
  - 001V-E
unlocks:
  - 001V
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001V-D: Reconcile Phase D tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively), [`001V-C`](001v-c-reconcile-phase-c-tickets.md), [`001V-E`](001v-e-reconcile-phase-e-tickets.md)
**Unlocks:** `001V` only  
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase D implementation ticket with Stage 5 actions, advanced context, artifacts,
and evidence. Preserve the correctly placed work while adding event-stream prerequisites, fenced
artifact upload leases, completion-registry dependencies, and complete release-gate membership.

## Required operation evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-d-phase-d-reconciliation.md`.
Inventory the Phase D directory before editing and give every source ticket exactly one primary
operation/disposition:

- `keep`: semantics, placement, and dependencies remain correct; citation-only refresh is allowed;
- `rewrite`: retain the identity but materially replace stale semantics;
- `move`: preserve the work under a different stage/phase, with old and new paths recorded;
- `remove`: delete obsolete or duplicated work and identify its replacement when one exists;
- `new`: add missing schema, command, API, integration, or QA work.

The evidence matrix and the summary `operations` array are two renderings of one authoritative
ledger, not separate disposition and assignment schemas. Every `keep`, `rewrite`, `move`, `remove`,
and `new` row must use `001T`'s operation-assignment schema:

- `ticketId`, `operation`, and `path`, in that order;
- nested `stageAssignment` containing exactly `policyVersion`, `stage`, `profile`, `gateId`, and
  `rationale`, in that order.

For `keep`, `rewrite`, and `new`, `path` is the final path. A `move` preserves `ticketId`, uses the
final target as `path`, and adds `sourcePath`; an identity change is a `remove` plus `new`, not a
move. Source and target children record the same cross-phase move operation, and aggregate `001V`
coalesces only byte-equivalent records. A `remove` is the `001V` spelling of `001T`'s delete
semantic: `path` is the removed path, `stageAssignment` is the assignment being removed, and the
row adds exactly one of `replacementTicketId` or a non-empty `noReplacementReason`. Removed
tickets are absent from final `stageAssignments`.

Serialize `stageAssignment` after the three core scalar fields and any operation-specific field
after `stageAssignment`, so equivalent cross-phase records and their checksums are deterministic.

The matrix must also include canonical sections, dependency/gate result, predecessor owner
(`001Q`/`001R`/`001S`/`001U` when applicable), and any move target or replacement details. These
columns are supporting evidence and must not flatten or replace the operation schema. Record
moved-in and new tickets too.

Start the file with one fenced JSON summary containing `phase`, `sourceTicketCount`,
`classifiedSourceTicketCount`, `evidenceRowCount`, `policyVersion`, `policySha256`,
`operationCount`, `dispositionCounts` (all five names above), `unassignedOperationCount`,
`operationConflictCount`, `operationLedgerSha256`, `finalTicketCount`, `stageAssignmentCount`,
`unassignedStageAssignmentCount`, `stageAssignmentConflictCount`,
`stageAssignmentLedgerSha256`, `unassignedBlockingMismatchCount`, `operations`, and
`stageAssignments`. Preserve the final-tree projection shape: every final `stageAssignments` entry
contains exactly `id`, final `path`, `stage`, `profile`, and `gateId`, and never contains a removed
ticket. Its matching non-remove operation supplies `policyVersion` and `rationale`. Sort both arrays
by normalized path, then ticket ID (and operation for `operations`). Compute each ledger SHA-256
over `JSON.stringify` of the corresponding array. `policyVersion` and `policySha256` must equal the
checked-in `001T` policy, and every nested operation assignment must carry that same policy version.

For count reconciliation, only the child owning a cross-phase move's `sourcePath` counts that move
as a classified source ticket. The target child's identical move remains an evidence/operation row
and contributes one moved-in final ticket.

## Required Phase D reconciliation

Apply every Phase D finding in the readiness assessment:

1. **Stream prerequisites:** block `D-052` stream tests on `event_stream_heads`,
   `run_event_stream`, and the unified append implementation delivered by `001S`.
2. **Completion registry:** add an explicit dependency from `D-057` to the `C-047`
   completion-registry integration.
3. **Projection/history release coverage:** retain the distinctions in `D-058`–`D-062`, but make
   all five required members of the Stage 4/5 release gate rather than optional side evidence.
4. **Gate completeness:** derive `D-058`–`D-062` and every mandatory Stage 5
   acceptance member for the T-owned gate, but do not edit `D-064` or its
   replacement. Hand the exact set to Phase 0 `001D` for final materialization;
   reopen `001T` if gate identity, bytes, or exit semantics differ from T
   evidence.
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
- Record every operation, including `remove`, with the complete nested assignment required by
  `001T`. Give every ticket in the final Phase D tree exactly one final assignment; a final ID or
  path may not have two assignments, and removed tickets must have none.
- Matching operation records for a cross-phase move must use the same ticket ID, source/final paths,
  policy version, stage, profile, gate, and rationale. Only the target phase includes the ticket in
  its phase-local final `stageAssignments`.
- If `001W` must refine profile details, assign the `001T` policy track now and mark the explicit
  `001W` handoff; do not leave stage, profile, or gate blank.
- Hand the checksummed operation ledger, final assignments, and every delta from the `001T` seed to
  aggregate `001V`. The aggregate validates and hands the merged ledger to `001W`, `001C`, `001D`,
  and `001X`; `001X` alone builds the final map and derived README/count/registry/gate-list views.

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
- Gate IDs/paths listed in `001T` evidence are immutable predecessor outputs
  during every `001V-*` child. Validate their content hashes and classify them
  as `keep`; do not edit, move, remove, or replace them.
- Coordinate moves from Phase C with `001V-C` and `FR-040` from Phase E with
  `001V-E`; each source child records the `move`, and only this target child
  writes the Phase D path.
- This child runs only after both `001V-C` and `001V-E` publish checksummed
  source/move ledgers. It is the sole writer of their Phase D targets and must
  reproduce each transferred move record byte-for-byte in its evidence.
- This child does not unlock `001W`; only aggregate `001V` may do so.

## Acceptance criteria

- [ ] Every source Phase D ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] Event streams, completion registry, approval parents, upload leases, lease races, run grants,
      lock ordering, and all Stage 5/release-gate members are assigned.
- [ ] Artifact upload coordination is fenced and cannot become a competing artifact truth source.
- [ ] Every `001T` gate in Phase D is byte-identical to T's recorded checksum,
      has exactly one `keep` operation, and has its final member set handed to
      Phase 0 `001D`.
- [ ] Canonical citations, dependencies, parents, moves, and gate membership pass with no dangling
      or inverted blocking edge.
- [ ] Every evidence row is represented exactly once in `operations` with `001T`'s nested
      operation-assignment schema and matching policy version; operation coverage and conflict
      counts are zero.
- [ ] Every `remove` operation carries the removed assignment and exactly one replacement ID or
      explicit no-replacement reason, and no removed ticket appears in final `stageAssignments`.
- [ ] Every final Phase D ticket has exactly one valid `001T`-policy assignment; cross-phase move
      operations agree, and the checksummed operation and assignment ledgers are handed to `001V`.
- [ ] The evidence JSON reports equal source/classified counts, equal final/stage-assignment counts,
      `unassignedOperationCount: 0`, `operationConflictCount: 0`,
      `unassignedStageAssignmentCount: 0`, `stageAssignmentConflictCount: 0`, and
      `unassignedBlockingMismatchCount: 0`, without relying on a historical ticket total.
- [ ] No README, count, registry row, gate-list table, or overview table is changed.

## Acceptance commands (PowerShell)

````powershell
node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed.' }
@'
const fs = require('node:fs');
const nodePath = require('node:path');
const crypto = require('node:crypto');
const phase = 'D';
const key = phase.toLowerCase();
const taskRoot = 'docs/sprints/001-agent-db-canonical-implementation/tasks';
const phaseRoot = `${taskRoot}/phase-${key}`;
const evidencePath = `docs/sprints/001-agent-db-canonical-implementation/evidence/001v-${key}-phase-${key}-reconciliation.md`;
const seedPath = `${taskRoot}/phase-0/evidence/001t-stage-policy-seed.json`;
const text = fs.readFileSync(evidencePath, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase D evidence summary');
const summary = JSON.parse(match[1]);
const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
const normalize = (value) => value.replaceAll('\\', '/');
const sha256 = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const exactKeys = (value, expected) =>
  JSON.stringify(Object.keys(value)) === JSON.stringify(expected);
const compareKeys = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
const operationNames = ['keep', 'rewrite', 'move', 'remove', 'new'];
const operationFields = ['ticketId', 'operation', 'path', 'stageAssignment'];
const assignmentFields = ['policyVersion', 'stage', 'profile', 'gateId', 'rationale'];
const finalAssignmentFields = ['id', 'path', 'stage', 'profile', 'gateId'];
const { sha256: recordedPolicySha256, ...policyPayload } = seed.policy ?? {};
if (!seed.policy?.version ||
    !/^[a-f0-9]{64}$/i.test(recordedPolicySha256 ?? '') ||
    sha256(policyPayload) !== recordedPolicySha256) {
  throw new Error('Invalid 001T policy identity or checksum');
}
if (summary.phase !== phase ||
    summary.sourceTicketCount !== summary.classifiedSourceTicketCount ||
    summary.policyVersion !== seed.policy.version ||
    summary.policySha256 !== recordedPolicySha256 ||
    summary.evidenceRowCount !== summary.operationCount ||
    !Array.isArray(summary.operations) ||
    summary.operations.length !== summary.operationCount ||
    summary.unassignedOperationCount !== 0 ||
    summary.operationConflictCount !== 0 ||
    summary.unassignedStageAssignmentCount !== 0 ||
    summary.stageAssignmentConflictCount !== 0 ||
    !Array.isArray(summary.stageAssignments) ||
    summary.stageAssignments.length !== summary.stageAssignmentCount ||
    summary.unassignedBlockingMismatchCount !== 0) {
  throw new Error('Phase D reconciliation summary failed');
}
if (summary.operationLedgerSha256 !== sha256(summary.operations) ||
    summary.stageAssignmentLedgerSha256 !== sha256(summary.stageAssignments)) {
  throw new Error('Phase D ledger checksum failed');
}
if (!exactKeys(summary.dispositionCounts ?? {}, operationNames)) {
  throw new Error('Phase D disposition schema failed');
}
for (const name of operationNames) {
  const actual = summary.operations.filter(({ operation }) => operation === name).length;
  if (!Number.isInteger(summary.dispositionCounts?.[name]) ||
      summary.dispositionCounts[name] !== actual) {
    throw new Error(`Invalid disposition count ${name}`);
  }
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
  throw new Error('Phase D ledgers are not in deterministic order');
}
const gateStages = new Map((seed.gates ?? []).map(({ id, stage }) => [id, stage]));
function validateAssignment(assignment, label, finalRecord = false) {
  if (!assignment || !exactKeys(
    assignment,
    finalRecord ? finalAssignmentFields : assignmentFields,
  )) {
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
        !assignment.path) {
      throw new Error(`Invalid ${label} final identity`);
    }
  } else if (assignment.policyVersion !== summary.policyVersion ||
             typeof assignment.rationale !== 'string' ||
             !assignment.rationale.trim()) {
    throw new Error(`Invalid ${label} policy assignment`);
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
      throw new Error(`Duplicate final Phase D ticket ${ticketId}`);
    }
    discoveredById.set(ticketId, relativePath);
    discoveredByPath.set(relativePath, ticketId);
  }
}
discover(phaseRoot);
if (summary.finalTicketCount !== discoveredById.size ||
    summary.finalTicketCount !== summary.stageAssignmentCount) {
  throw new Error('Phase D final-tree count mismatch');
}
const finalById = new Map();
for (const assignment of summary.stageAssignments) {
  validateAssignment(assignment, `final ${assignment.id}`, true);
  const normalizedPath = normalize(assignment.path);
  if (assignment.path !== normalizedPath ||
      discoveredById.get(assignment.id) !== normalizedPath ||
      discoveredByPath.get(normalizedPath) !== assignment.id ||
      finalById.has(assignment.id)) {
    throw new Error(`Invalid or duplicate final Phase D assignment: ${assignment.id}`);
  }
  finalById.set(assignment.id, assignment);
}
const operationIds = new Set();
const localPrefix = `${phaseRoot}/`;
for (const operation of summary.operations) {
  if (!operationNames.includes(operation.operation) ||
      typeof operation.ticketId !== 'string' ||
      !operation.ticketId ||
      typeof operation.path !== 'string' ||
      operation.path !== normalize(operation.path) ||
      operationIds.has(operation.ticketId)) {
    throw new Error(`Invalid or duplicate Phase D operation: ${operation.ticketId}`);
  }
  const expectedFields = [...operationFields];
  if (operation.operation === 'move') {
    expectedFields.push('sourcePath');
    if (typeof operation.sourcePath !== 'string' ||
        operation.sourcePath !== normalize(operation.sourcePath) ||
        operation.sourcePath === operation.path ||
        (!operation.sourcePath.startsWith(localPrefix) && !operation.path.startsWith(localPrefix))) {
      throw new Error(`Invalid Phase D move operation: ${operation.ticketId}`);
    }
  } else if (operation.operation === 'remove') {
    const hasReplacement = typeof operation.replacementTicketId === 'string' &&
      operation.replacementTicketId.trim();
    const hasNoReplacement = typeof operation.noReplacementReason === 'string' &&
      operation.noReplacementReason.trim();
    if (Boolean(hasReplacement) === Boolean(hasNoReplacement)) {
      throw new Error(`Remove ${operation.ticketId} needs one replacement disposition`);
    }
    expectedFields.push(hasReplacement ? 'replacementTicketId' : 'noReplacementReason');
  }
  if (!exactKeys(operation, expectedFields) ||
      (operation.operation !== 'move' && !operation.path.startsWith(localPrefix))) {
    throw new Error(`Invalid Phase D operation fields: ${operation.ticketId}`);
  }
  validateAssignment(operation.stageAssignment, `operation ${operation.ticketId}`);
  operationIds.add(operation.ticketId);
  const finalAssignment = finalById.get(operation.ticketId);
  if (operation.operation === 'remove') {
    if (finalAssignment ||
        discoveredById.has(operation.ticketId)) {
      throw new Error(`Removed ticket remains in Phase D final assignments: ${operation.ticketId}`);
    }
    continue;
  }
  if (operation.path.startsWith(localPrefix)) {
    if (!finalAssignment ||
        finalAssignment.stage !== operation.stageAssignment.stage ||
        finalAssignment.profile !== operation.stageAssignment.profile ||
        finalAssignment.gateId !== operation.stageAssignment.gateId ||
        finalAssignment.path !== operation.path) {
      throw new Error(`Operation/final assignment mismatch: ${operation.ticketId}`);
    }
  }
}
const classifiedOperationCount = summary.operations.filter(
  ({ operation, sourcePath }) =>
    operation !== "new" &&
    (operation !== "move" || sourcePath.startsWith(localPrefix)),
).length;
if (classifiedOperationCount !== summary.classifiedSourceTicketCount) {
  throw new Error("Phase D source operation coverage failed");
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
  throw new Error("Phase D operation/final-tree coverage failed");
}
for (const gate of (seed.gates ?? []).filter(({ path }) =>
  normalize(path).startsWith(localPrefix),
)) {
  const gatePath = normalize(gate.path);
  const gateOperations = summary.operations.filter(
    ({ ticketId }) => ticketId === gate.id,
  );
  const contentSha256 = crypto
    .createHash("sha256")
    .update(fs.readFileSync(gatePath))
    .digest("hex");
  if (
    gateOperations.length !== 1 ||
    gateOperations[0].operation !== "keep" ||
    normalize(gateOperations[0].path) !== gatePath ||
    !/^[a-f0-9]{64}$/.test(gate.contentSha256 ?? "") ||
    contentSha256 !== gate.contentSha256
  ) {
    throw new Error(`Phase D modified T-owned gate ${gate.id}`);
  }
}
for (const [ticketId, assignment] of finalById) {
  const operation = summary.operations.find((candidate) =>
    candidate.ticketId === ticketId &&
    candidate.operation !== 'remove' &&
    candidate.path === assignment.path);
  if (!operation) throw new Error(`Final Phase D ticket lacks an operation: ${ticketId}`);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase D evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-d-phase-d-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase D Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-d" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-d-phase-d-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase D diff check failed.' }
````
