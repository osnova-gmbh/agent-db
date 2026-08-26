---
id: 001V-E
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
unlocks:
  - 001V
  - 001V-D
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001V-E: Reconcile Phase E tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` on `001U`  
**Dependencies:** `001U` (`001Q`, `001R`, `001S`, and `001T` transitively)  
**Unlocks:** [`001V-D`](001v-d-reconcile-phase-d-tickets.md), then aggregate `001V`
**Canonical source:** [AgentDb Canonical Specification 1.1](../../../../normative/agent.db%20--%20full%20spec.md)  
**Readiness source:** [Sprint 001 task-dispatch readiness assessment](../../task-dispatch-readiness-assessment-2026-08-25.md)

## Objective

Reconcile every Phase E implementation ticket into a mandatory baseline catalog/reference-data
slice and explicitly optional module, ingestion, analytics, and learning work. Split baseline
evaluation from optional module/learning administration without pre-empting `001W`, which finalizes
capability-profile flags and absence behavior.

## Required operation evidence

Create
`docs/sprints/001-agent-db-canonical-implementation/evidence/001v-e-phase-e-reconciliation.md`.
Inventory the Phase E directory before editing and give every source ticket exactly one primary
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
(`001Q`/`001R`/`001S`/`001U` when applicable), profile handoff to `001W` when applicable, and any
move target or replacement details. These columns are supporting evidence and must not flatten or
replace the operation schema. Record moved-in and new tickets too.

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
7. **Gate:** preserve the exact `E-051` gate identity, path, bytes, and seed
   semantics produced by `001T`. Record the required baseline absence and
   `capability_not_installed` members for `001W`/Phase 0 `001D`; W owns the
   profile-semantic edit and D owns final membership. Reopen T rather than
   changing its gate here.
8. **Profile prerequisites:** represent the missing signed capability-profile manifest,
   profile-acceptance workflow, and FR-065 verification as explicit handoffs. Do not duplicate the
   trace ticket owned by `001U` or finalize profile flags owned by `001W`.

## Stage-map handoff

- Consume `001T`'s canonical Stage 0–7 policy and checked-in seed map as inputs. The seed map is not
  the final map after `001U`, `001V`, and `001W` have rewritten, moved, removed, or added tickets.
- Record every operation, including `remove`, with the complete nested assignment required by
  `001T`. Give every ticket in the final Phase E tree exactly one final assignment; a final ID or
  path may not have two assignments, and removed tickets must have none.
- Matching operation records for a cross-phase move must use the same ticket ID, source/final paths,
  policy version, stage, profile, gate, and rationale. Only the target phase includes the ticket in
  its phase-local final `stageAssignments`.
- Assign the `001T` policy track now for every profile-sensitive ticket and mark the exact `001W`
  refinement handoff; profile details finalized by `001W` do not permit a blank or deferred stage,
  profile, or gate assignment here.
- Hand the checksummed operation ledger, final assignments, and every delta from the `001T` seed to
  aggregate `001V`. The aggregate validates and hands the merged ledger to `001W`, `001C`, `001D`,
  and `001X`; `001X` alone builds the final map and derived README/count/registry/gate-list views.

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
- Gate IDs/paths listed in `001T` evidence are immutable predecessor outputs
  during every `001V-*` child. Validate their content hashes and classify them
  as `keep`; do not edit, move, remove, or replace them.
- Coordinate FR-040's move with `001V-D`; Phase E records the source disposition and only the Phase
  D owner writes the target path.
- This child runs in the first reconciliation wave with `001V-A`, `001V-B`,
  `001V-F`, and `001V-G`. `001V-D` must wait for this child's checksummed
  `FR-040` move record before writing its Phase D target.
- This child does not unlock or implement `001W`; only aggregate `001V` may unlock it.

## Acceptance criteria

- [ ] Every source Phase E ticket has exactly one `keep`/`rewrite`/`move`/`remove` disposition,
      every missing ticket is represented as `new`, and all final tickets appear in the evidence.
- [ ] Baseline catalog/evaluation work is mandatory and has no dependency on optional physical
      contracts.
- [ ] Module, ingestion, analytics, learning, and administration work is separated with explicit
      `001W` handoffs; no profile flag is prematurely finalized.
- [ ] Every `001T` gate in Phase E is byte-identical to T's recorded checksum,
      has exactly one `keep` operation, and has its profile/member handoffs
      assigned to `001W` and Phase 0 `001D`.
- [ ] Canonical citations, dependencies, moves, and gate membership pass with no dangling, inverted,
      or optional-to-baseline blocking edge.
- [ ] Every evidence row is represented exactly once in `operations` with `001T`'s nested
      operation-assignment schema and matching policy version; operation coverage and conflict
      counts are zero.
- [ ] Every `remove` operation carries the removed assignment and exactly one replacement ID or
      explicit no-replacement reason, and no removed ticket appears in final `stageAssignments`.
- [ ] Every final Phase E ticket has exactly one valid `001T`-policy assignment; cross-phase move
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
const phase = 'E';
const key = phase.toLowerCase();
const taskRoot = 'docs/sprints/001-agent-db-canonical-implementation/tasks';
const phaseRoot = `${taskRoot}/phase-${key}`;
const evidencePath = `docs/sprints/001-agent-db-canonical-implementation/evidence/001v-${key}-phase-${key}-reconciliation.md`;
const seedPath = `${taskRoot}/phase-0/evidence/001t-stage-policy-seed.json`;
const text = fs.readFileSync(evidencePath, 'utf8');
const match = text.match(/```json\s*([\s\S]*?)```/);
if (!match) throw new Error('Missing Phase E evidence summary');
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
  throw new Error('Phase E reconciliation summary failed');
}
if (summary.operationLedgerSha256 !== sha256(summary.operations) ||
    summary.stageAssignmentLedgerSha256 !== sha256(summary.stageAssignments)) {
  throw new Error('Phase E ledger checksum failed');
}
if (!exactKeys(summary.dispositionCounts ?? {}, operationNames)) {
  throw new Error('Phase E disposition schema failed');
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
  throw new Error('Phase E ledgers are not in deterministic order');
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
      throw new Error(`Duplicate final Phase E ticket ${ticketId}`);
    }
    discoveredById.set(ticketId, relativePath);
    discoveredByPath.set(relativePath, ticketId);
  }
}
discover(phaseRoot);
if (summary.finalTicketCount !== discoveredById.size ||
    summary.finalTicketCount !== summary.stageAssignmentCount) {
  throw new Error('Phase E final-tree count mismatch');
}
const finalById = new Map();
for (const assignment of summary.stageAssignments) {
  validateAssignment(assignment, `final ${assignment.id}`, true);
  const normalizedPath = normalize(assignment.path);
  if (assignment.path !== normalizedPath ||
      discoveredById.get(assignment.id) !== normalizedPath ||
      discoveredByPath.get(normalizedPath) !== assignment.id ||
      finalById.has(assignment.id)) {
    throw new Error(`Invalid or duplicate final Phase E assignment: ${assignment.id}`);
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
    throw new Error(`Invalid or duplicate Phase E operation: ${operation.ticketId}`);
  }
  const expectedFields = [...operationFields];
  if (operation.operation === 'move') {
    expectedFields.push('sourcePath');
    if (typeof operation.sourcePath !== 'string' ||
        operation.sourcePath !== normalize(operation.sourcePath) ||
        operation.sourcePath === operation.path ||
        (!operation.sourcePath.startsWith(localPrefix) && !operation.path.startsWith(localPrefix))) {
      throw new Error(`Invalid Phase E move operation: ${operation.ticketId}`);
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
    throw new Error(`Invalid Phase E operation fields: ${operation.ticketId}`);
  }
  validateAssignment(operation.stageAssignment, `operation ${operation.ticketId}`);
  operationIds.add(operation.ticketId);
  const finalAssignment = finalById.get(operation.ticketId);
  if (operation.operation === 'remove') {
    if (finalAssignment ||
        discoveredById.has(operation.ticketId)) {
      throw new Error(`Removed ticket remains in Phase E final assignments: ${operation.ticketId}`);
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
  throw new Error("Phase E source operation coverage failed");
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
  throw new Error("Phase E operation/final-tree coverage failed");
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
    throw new Error(`Phase E modified T-owned gate ${gate.id}`);
  }
}
for (const [ticketId, assignment] of finalById) {
  const operation = summary.operations.find((candidate) =>
    candidate.ticketId === ticketId &&
    candidate.operation !== 'remove' &&
    candidate.path === assignment.path);
  if (!operation) throw new Error(`Final Phase E ticket lacks an operation: ${ticketId}`);
}
'@ | node
if ($LASTEXITCODE -ne 0) { throw 'Phase E evidence validation failed.' }
pnpm exec prettier --check "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e/**/*.md" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-e-phase-e-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase E Prettier check failed.' }
git diff --check -- "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-e" "docs/sprints/001-agent-db-canonical-implementation/evidence/001v-e-phase-e-reconciliation.md"
if ($LASTEXITCODE -ne 0) { throw 'Phase E diff check failed.' }
````
