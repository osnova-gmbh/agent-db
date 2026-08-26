---
id: 001U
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
  - 001T
unlocks:
  - 001O
  - 001V-A
  - 001V-B
  - 001V-C
  - 001V-D
  - 001V-E
  - 001V-F
  - 001V-G
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001U: Regenerate requirements, decisions, prohibitions, and acceptance traces

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked`  
**Dependencies:** [`001T`](001t-map-sprint-phases-to-canonical-stages-0-7.md)  
**Unlocks:** [`001V-A`](001v-a-reconcile-phase-a-tickets.md), [`001V-B`](001v-b-reconcile-phase-b-tickets.md), [`001V-C`](001v-c-reconcile-phase-c-tickets.md), [`001V-D`](001v-d-reconcile-phase-d-tickets.md), [`001V-E`](001v-e-reconcile-phase-e-tickets.md), [`001V-F`](001v-f-reconcile-phase-f-tickets.md), [`001V-G`](001v-g-reconcile-phase-g-tickets.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)  
**Canonical source:** `docs/normative/agent.db -- full spec.md`, version `1.1`, SHA-256 `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`  
**Readiness source:** `task-dispatch-readiness-assessment-2026-08-25.md`

## Objective

Regenerate the executable trace backlog against the stabilized Stage 0–7
ticket identities. Produce complete, non-duplicated leaf coverage for all 65
functional requirements, 17 nonfunctional requirements, 31 resolved decisions,
30 design prohibitions, and the bounded acceptance slice identified by the
readiness assessment: all sixteen §33.10 publication/run/admission tests, the
two missing §33.2 run-grant tests, the route-mismatch correction, and four
named final-verification traces.

Counts are necessary but not sufficient. Every trace leaf must cite the exact
canonical clause, depend on the implementation and gate tickets that can prove
it, name an automated or measured artifact, and include a concrete PowerShell/
Node acceptance command. This ticket is not complete until real A–G trace files
are edited, added, renamed, and obsolete duplicates deleted.

Every new or renamed trace/QA ticket must also carry `**Stage policy:**`,
`**Canonical stage:**`, `**Profile:**`, and `**Gate:**` metadata matching an
explicit `stageAssignment` in U's operation ledger. `001X` consumes those
assignments when it rebuilds the final complete map and READMEs; the pre-U T
seed must not be edited or presented as final.

## Canonical basis

Regenerate directly from:

- §31: FR-001–FR-065;
- §32: NFR-001–NFR-017;
- §33.10: all sixteen publication/run/admission bullets;
- §33.2: the principal/installation/route-mismatch bullet and the two distinct
  run-grant scope behaviors called out by the readiness assessment;
- §35: resolved decisions 1–31;
- §37: all 30 design prohibitions in their current order;
- §34 and the completed `001T` stage policy/seed for implementation
  dependencies and assignment rules. The seed is not the final map.

Do not copy 1.0-draft line excerpts or preserve old numbering merely to avoid
renaming files.

## Scope

### Functional requirements

- Rewrite the complete FR leaf set, not only newly added leaves.
- Expand `G-063` from 48 to 65 requirements and require exactly one active leaf
  for every FR-001–FR-065.
- Add FR-049–FR-065 with dependencies on the Q/R/S/T outputs.
- Rewrite `A-FR-004` to the current governed publisher/definition/version/tool/
  installation requirement and remove the old tenant-agent interpretation.
- Rename the phase-inverted `B-FR-019` file/identity to `C-FR-019`, because its
  complete proof depends on `C-041`. Update `C-041`'s reciprocal unlock and the
  `G-063` aggregate in the same operation; record the old/new paths and Stage 3
  assignment. No `001V-*` child owns or repeats this move.
- Ensure FR-049–FR-065 cover stable publisher keys, installations/deployments/
  pools, claim-derived worker context, runs, run grants, three reservation
  lifecycles, atomic query acceptance, parent/routing invariants,
  attempt-bound execution, scoped events/types, intake distinctions,
  control-plane snapshots, API compatibility, public gateway boundaries, and
  baseline capability behavior.

### Nonfunctional requirements

- Rewrite the complete NFR leaf set.
- Expand `G-064` from 12 to 17 and add NFR-013–NFR-017.
- Require measured or executable evidence for admission concurrency, event
  atomicity, production external anchoring, the published tenant-schema
  operational envelope, and release-blocking contract consistency.

### Resolved decisions

- Rewrite the complete DEC leaf set against current decisions 1–31.
- Expand `G-065` from 21 to 31 and add decisions 22–31.
- Rewrite `G-DEC-019` for current decision 19: independent usage-window,
  active-run occupancy, and model-call token/cost reservation lifecycles.
- Delete or rename leaves whose number now points to a different decision.
  Historical semantic text must not remain active under a reused ID.

### Design prohibitions

- Regenerate and renumber the complete PRO leaf set to exactly PRO-001–PRO-030
  in the current §37 order.
- Rewrite `G-067` to aggregate all 30 leaves.
- Add negative architecture/contract checks for the new prohibitions, including
  no duplicate event envelopes, no fabricated system tenant, no tenant-local
  logical agent, no free-text publication authority, no generic run ACL, no
  execution before attempt, no caller-supplied pool-worker tenant, no collapsed
  reservation counter, no synchronous control-plane dispatch read, and no
  baseline promise for unaccepted optional contracts.

### Acceptance and QA traces

- Create exactly sixteen independently executable QA leaves, `G-QA-030` through
  `G-QA-045`, for the sixteen bullets in §33.10. Fail before editing if any of
  those IDs already exists.
- Add two explicit run-grant scope tests from §33.2:
  1. `G-QA-046`: generic capability/temporary/object grants reject run scope;
  2. `G-QA-047`: an approved run-scoped access request can create only a
     bounded `run_access_grants` row.
- Rewrite `G-QA-015` to test principal, installation, definition/version,
  deployment, pool, worker, and attempt-route mismatch rejection.
- Update `G-057` to aggregate the run-scope grant negative tests.
- Add `G-QA-048` through `G-QA-051` for, in order, public
  gateway/no-duplicate-ledger verification, operational-envelope publication,
  a Proposal 013 process-modeler end-to-end query trace, and release-blocking
  specification/migration/OpenAPI/SDK/test consistency.
- Rewrite `G-070` so it aggregates every §33 suite, all canonical Stage 0–7
  gates, and the complete publication/run/admission suite.
- Inventory §§33.1–33.9 read-only and record stale or missing coverage as
  blocking `001V` handoffs. Except for `G-QA-015`, `G-QA-046`, and `G-QA-047`,
  their QA leaves are outside 001U's write set.

The obsolete `G-066` spike and implementation-ticket refreshes for `G-037`,
`G-061`, and `G-069` are handed to `001V`; their trace dependencies may be
recorded here, but those numeric implementation files are outside this write
set. `G-072` is owned by `001T`.

## Exclusive write set

001U may write only:

1. every existing A–G task file whose filename matches `*-fr-*.md`,
   `*-nfr-*.md`, `*-dec-*.md`, or `*-pro-*.md`, plus canonical rename
   replacements for those files;
2. new A–G FR/NFR/DEC/PRO leaf files needed for the exact target sequences;
3. existing `G-QA-015` and new `G-QA-030` through `G-QA-051`; no other QA
   file;
4. aggregate files `G-057`, `G-063`, `G-064`, `G-065`, `G-067`, and `G-070`;
5. `C-041` only for the reciprocal unlock replacement
   `B-FR-019` → `C-FR-019`;
6. `tasks/phase-0/evidence/001u-trace-map.json`.

001U must not edit Q/R/S implementation tickets; T-owned overview,
architecture, or gate files; X-owned READMEs or derived tables; any other
numeric integration ticket; production code; or canonical specification text.

New FR/NFR/DEC/PRO leaf IDs are allocated only after loading `001T` and
scanning all current trace IDs. The QA allocation above is fixed by the current
inventory and must fail on collision rather than silently move. Freeze every
old/new/delete mapping in the evidence map before editing. Every A–G operation
must include `stageAssignment` with `policyVersion`, `stage`, `profile`,
`gateId`, and canonical rationale. For a delete, this is the removed
assignment and the operation also names a replacement ID or an explicit
no-replacement reason.

## Implementation steps

1. Verify `001T` and load the Q/R/S/T evidence checksums, stabilized ticket
   identities, policy version, assignment schema, and eight gate IDs.
2. Parse §§31, 32, 33.2, 33.10, 35, and 37 into
   `tasks/phase-0/evidence/001u-trace-map.json`; preserve exact canonical text
   commitments and source order.
3. Inventory all current FR/NFR/DEC/PRO files and the exact U-owned QA IDs.
   Classify each owned file as retain, rewrite, rename, delete, or split.
   Inventory all other QA files read-only for the `001V` handoff.
4. Perform the frozen `B-FR-019` → `C-FR-019` rename, patch only `C-041`'s
   reciprocal unlock metadata, and bind the new trace to Stage 3 and its
   canonical gate.
5. Regenerate FR-001–065, NFR-001–017, DEC-001–031, and PRO-001–030. Every leaf
   must have implementation dependencies, T-policy Stage/profile/gate
   assignment, focused evidence, negative cases where applicable, and a
   runnable command.
6. Add one leaf per §33.10 bullet, the two §33.2 run-grant leaves, and the four
   additional final-verification leaves named above. Rewrite `G-QA-015`.
7. Rewrite the six numeric aggregate files in the write set so they depend on
   every required leaf rather than summarizing an old count.
8. Delete superseded duplicate trace files and repair links inside U-owned
   files. Record every resulting assignment for `001X`; hand final README/map
   changes to `001X` and gate-membership changes to `001D`.
9. Validate exact sequences, source-bullet coverage, link targets, formatting,
   and evidence.

## Required leaf content

Every regenerated FR/NFR/DEC/PRO leaf and every U-owned QA leaf must include:

- canonical version `1.1`, exact section and requirement/decision/prohibition/
  bullet identifier;
- the `001T` policy version plus explicit canonical stage, profile, and one of
  T's eight gate IDs;
- hard dependencies on the actual implementation tickets that provide proof;
- concrete expected artifacts and responsible package boundaries;
- happy, negative, concurrency, idempotency, recovery, or measurement cases
  appropriate to the clause;
- at least one exact PowerShell or Node command that executes or validates the
  evidence without Unix `find`, `wc`, `grep`, or shell-only syntax;
- required handoff evidence and a failure condition that catches missing or
  contradictory implementation.

A leaf that says only “verify FR-NNN” or points only to an aggregate parent is
not executable.

## Non-goals

- Implementing the traced production behavior.
- Changing canonical requirements, decisions, prohibitions, stages, or
  acceptance bullets.
- Editing overview, READMEs, gate membership, or implementation ticket prose
  outside the exact aggregate files.
- Editing the `001T` seed or treating it as final; U records assignment deltas
  for `001X`.
- Editing any QA leaf outside `G-QA-015` and `G-QA-030`–`G-QA-051`; record a
  blocking `001V` handoff instead.
- Satisfying coverage through one generic catch-all leaf, duplicated IDs, empty
  test placeholders, or manual sign-off without evidence.
- Claiming remediation from target counts alone; semantic text, dependencies,
  commands, and proof obligations must all match specification 1.1.

## Acceptance criteria

- [ ] Active leaves are exactly FR-001–FR-065, NFR-001–NFR-017,
      DEC-001–DEC-031, and PRO-001–PRO-030 with no gaps or duplicates.
- [ ] FR-019 exists only as `C-FR-019`, depends on `C-041`, carries its Stage 3
      assignment, and is reciprocally unlocked by `C-041`; `B-FR-019` and stale
      aggregate links are absent.
- [ ] `G-063`, `G-064`, `G-065`, and `G-067` aggregate exactly 65, 17, 31,
      and 30 corresponding leaves.
- [ ] Every trace leaf cites specification 1.1, has actual implementation/gate
      dependencies, names evidence, and contains a runnable PowerShell/Node
      command.
- [ ] Every U A–G operation has a `stageAssignment` carrying the exact T policy
      version, Stage 0–7, profile, valid gate ID, and rationale for `001X`;
      deletes include replacement/no-replacement disposition.
- [ ] Every new or renamed U-owned trace/QA ticket carries matching
      `**Stage policy:**`, `**Canonical stage:**`, `**Profile:**`, and
      `**Gate:**` metadata.
- [ ] All sixteen §33.10 bullets have distinct executable QA leaves
      `G-QA-030`–`G-QA-045`.
- [ ] The two §33.2 run-grant scope tests, route-mismatch test, public-gateway
      boundary, operational envelope, Proposal 013 flow, and cross-contract
      consistency checks exist.
- [ ] `G-070` depends on all §33 suites and Stage 0–7 gates.
- [ ] Renumbered DEC/PRO files have current semantics; obsolete meanings and
      duplicate leaves are deleted.
- [ ] No Q/R/S/T-owned file, including the T seed, was edited.
- [ ] Evidence contains real A–G additions, edits, and deletions; a generated
      count report or Phase-0-only diff fails.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed.' }
```

```powershell
@'
import fs from "node:fs";
import path from "node:path";

const taskRoot = "docs/sprints/001-agent-db-canonical-implementation/tasks";
const groups = new Map([
  ["FR", 65],
  ["NFR", 17],
  ["DEC", 31],
  ["PRO", 30],
]);
const found = new Map([...groups.keys()].map((group) => [group, new Map()]));
for (const phase of "abcdefg") {
  const directory = path.join(taskRoot, `phase-${phase}`);
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    const match = entry.name.match(/^[a-g]-(fr|nfr|dec|pro)-(\d{3})-/i);
    if (!match) continue;
    const group = match[1].toUpperCase();
    const number = Number(match[2]);
    if (found.get(group).has(number)) {
      throw new Error(`Duplicate ${group}-${match[2]}`);
    }
    found.get(group).set(number, path.join(directory, entry.name));
  }
}
for (const [group, maximum] of groups) {
  const actual = [...found.get(group).keys()].sort((a, b) => a - b);
  const expected = Array.from({ length: maximum }, (_, index) => index + 1);
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${group} sequence mismatch: ${actual.join(", ")}`);
  }
}
console.log("Validated exact FR/NFR/DEC/PRO sequences: 65/17/31/30.");
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw '001U trace sequence validation failed.' }
```

```powershell
@'
import fs from "node:fs";
import crypto from "node:crypto";

const reportPath =
  "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001u-trace-map.json";
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const tSeedPath =
  "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001t-stage-policy-seed.json";
const tSeedBytes = fs.readFileSync(tSeedPath);
const tSeed = JSON.parse(tSeedBytes.toString("utf8"));
const tSeedSha256 = crypto
  .createHash("sha256")
  .update(tSeedBytes)
  .digest("hex");
if (
  report.consumedTPolicySha256 !== tSeedSha256 ||
  report.tPolicyVersion !== tSeed.policy.version
) {
  throw new Error("001U did not consume the current 001T stage policy.");
}
const validGateIds = new Set(tSeed.gates.map(({ id }) => id));
const section3310 = report.acceptance.filter(({ section }) => section === "33.10");
const bullets = section3310.map(({ bullet }) => bullet).sort((a, b) => a - b);
const expected = Array.from({ length: 16 }, (_, index) => index + 1);
if (JSON.stringify(bullets) !== JSON.stringify(expected)) {
  throw new Error(`§33.10 coverage mismatch: ${bullets.join(", ")}`);
}
if (new Set(section3310.map(({ ticketId }) => ticketId)).size !== 16) {
  throw new Error("Each §33.10 bullet must have a distinct QA leaf.");
}
const agOperations = report.operations.filter(({ path }) =>
  /\/phase-[a-g]\//i.test(path.replaceAll("\\", "/")),
);
const kinds = new Set(agOperations.map(({ operation }) => operation));
for (const required of ["add", "edit", "delete"]) {
  if (!kinds.has(required)) throw new Error(`001U lacks an A-G ${required} operation.`);
}
let metadataChecks = 0;
for (const operation of agOperations) {
  const assignment = operation.stageAssignment;
  if (
    !operation.ticketId ||
    assignment?.policyVersion !== tSeed.policy.version ||
    !Number.isInteger(assignment.stage) ||
    assignment.stage < 0 ||
    assignment.stage > 7 ||
    !assignment.profile ||
    !validGateIds.has(assignment.gateId) ||
    !assignment.rationale
  ) {
    throw new Error(`Invalid T-policy assignment for ${operation.ticketId}.`);
  }
  if (operation.operation === "delete") {
    if (!operation.replacementId && !operation.noReplacementReason) {
      throw new Error(
        `Deleted ${operation.ticketId} lacks replacement disposition.`,
      );
    }
    continue;
  }
  if (!["add", "rename"].includes(operation.operation)) continue;
  const body = fs.readFileSync(operation.path, "utf8");
  const requiredMetadata = [
    `**Stage policy:** \`${assignment.policyVersion}\``,
    `**Canonical stage:** \`${assignment.stage}\``,
    `**Profile:** \`${assignment.profile}\``,
    `**Gate:** \`${assignment.gateId}\``,
  ];
  for (const metadata of requiredMetadata) {
    if (!body.includes(metadata)) {
      throw new Error(`${operation.ticketId} is missing metadata: ${metadata}`);
    }
  }
  metadataChecks++;
}
console.log(
  `Validated sixteen §33.10 leaves, ${agOperations.length} assignments, and ${metadataChecks} new/renamed metadata records.`,
);
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw '001U acceptance-map validation failed.' }
```

```powershell
$traceFiles = Get-ChildItem 'docs/sprints/001-agent-db-canonical-implementation/tasks' -Recurse -File -Filter '*.md' |
  Where-Object {
    $_.Name -match '^[a-g]-(fr|nfr|dec|pro)-' -or
    $_.Name -match '^g-qa-(015|03[0-9]|04[0-9]|050|051)-' -or
    $_.Name -match '^g-(057|063|064|065|067|070)-'
  }
$stale = @($traceFiles | Select-String -Pattern 'all 48 functional requirements|all 12 nonfunctional requirements|21 resolved decisions')
if ($stale.Count -ne 0) {
  $stale | ForEach-Object { Write-Error "$($_.Path):$($_.LineNumber): $($_.Line.Trim())" }
  throw 'Obsolete trace counts remain.'
}
$report = Get-Content 'docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001u-trace-map.json' -Raw | ConvertFrom-Json
$files = @($report.operations | Where-Object { $_.operation -ne 'delete' } | ForEach-Object { $_.path })
if ($files.Count -eq 0) { throw '001U did not record any files to format-check.' }
for ($offset = 0; $offset -lt $files.Count; $offset += 20) {
  $last = [Math]::Min($offset + 19, $files.Count - 1)
  $batch = @($files[$offset..$last])
  & pnpm exec prettier --check @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Prettier check failed for 001U output batch beginning at index $offset."
  }
  & git diff --check -- @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Whitespace validation failed for 001U output batch beginning at index $offset."
  }
}
```

## Handoff evidence

Leave `tasks/phase-0/evidence/001u-trace-map.json` with:

1. ticket ID, canonical version/checksum, and consumed Q/R/S/T evidence
   checksums, including `consumedTPolicySha256` and `tPolicyVersion`;
2. exact canonical text/source mapping for FR-001–065, NFR-001–017,
   DEC-001–031, and PRO-001–030;
3. every §33.10 bullet and the named §33.2/final-verification traces as section,
   one-based bullet or assessment key, QA ticket ID/path, and
   implementation/gate dependencies;
4. all old-to-new/rename/delete mappings and all A–G file operations; every
   operation includes a T-policy `stageAssignment`, every delete has a
   replacement/no-replacement disposition, and every `add`/`rename` assignment
   matches metadata in the resulting ticket; this includes the exact
   `B-FR-019` → `C-FR-019` rename and `C-041` reciprocal-link patch;
5. proof that each leaf has a real command and evidence target;
6. explicit records for the two run-grant tests, sixteen §33.10 leaves,
   route-mismatch, public-gateway, operational-envelope, Proposal 013, and
   release-consistency verification;
7. exact commands, exit codes, concise outputs, and unresolved risks;
8. the read-only §§33.1–33.9 QA inventory, assignments handed to `001X` for the
   final map/READMEs, membership handoffs to `001D`, and blocking `001V`
   handoffs for files outside this exclusive write set.

Counts without clause-level dependencies, commands, and actual trace-file
operations do not complete 001U.
