---
id: 001T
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
  - 001R
  - 001S
unlocks:
  - 001D
  - 001O
  - 001U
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

# 001T: Define canonical Stage 0–7 policy and seed map

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `completed`
**Dependencies:** [`001R`](001r-remove-tenant-agents-model-and-add-compatibility-projection.md), [`001S`](001s-regenerate-event-model-tickets.md)  
**Unlocks:** [`001U`](001u-regenerate-requirements-decisions-prohibitions-acceptance-traces.md), [`001D`](001d-fix-phase-inversion-and-materialize-gate-membership.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)  
**Canonical source:** `docs/normative/agent.db -- full spec.md`, version `1.1`, SHA-256 `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`  
**Readiness source:** `task-dispatch-readiness-assessment-2026-08-25.md`

## Objective

Replace the obsolete assumption that Sprint phases A–G are canonical delivery
stages. Define one durable Stage 0–7 assignment policy, seed-map the A–G tree
stabilized by `001Q`, `001R`, and `001S`, and establish exactly eight distinct
gate identities with canonical exit semantics.

The seed is intentionally not the final map: `001U`, every `001V-A`–`001V-G`
child, `001W`, `001C`, and `001D` still add, rename, delete, split, move, or
change tickets. Every such downstream operation must record its
Stage/profile/gate assignment under T's policy. `001D` materializes final gate
membership against the post-C tree; `001X` then replays every operation,
validates that membership, and rebuilds the final complete stage map and all
READMEs.

This ticket must still make actual A–G gate edits, additions, renames, or
deletions. A policy or seed evidence file alone is not semantic remediation.

## Prerequisite identity freeze

Do not start until `001Q`, `001R`, and `001S` are complete and their evidence
maps agree on:

- all publication/run/query ticket IDs;
- all removed/replaced tenant-agent IDs and compatibility links;
- all event type/version, append, stream, and encoding ticket IDs;
- no overlapping file ownership or unresolved ID collision.

Stage policy or seed assignment before those identities stabilize would be
invalid. Conversely, the completed Q/R/S seed must not be mislabeled final
while U/V/W/C/D mutations remain outstanding.

## Canonical basis

Use §34 as the delivery authority:

| Stage | Canonical delivery                             |
| ----- | ---------------------------------------------- |
| 0     | Authority and bootstrap                        |
| 1     | Identity, objects, and generic events          |
| 2     | Executable publication/query vertical          |
| 3     | Coordination hardening                         |
| 4     | Cases and long-running coordination            |
| 5     | Actions, advanced context, and evidence        |
| 6     | Optional domain modules and governed evolution |
| 7     | Hosted migration and public product            |

Apply §30 and Stage 6 profile rules when assigning optional work. An existing
phase letter is a repository grouping, not a semantic stage and not a valid
shortcut for assignment.

## Scope

### Required policy and seed rules

- Give the policy an immutable version and checksum. Phase letters remain
  storage groupings; only the policy assigns Stage 0–7, profile, and gate.
- Every executable ticket present under `tasks/phase-a` through
  `tasks/phase-g` at T execution appears exactly once in `seedEntries`.
- Every seed entry records ticket ID, current path, canonical stage,
  track/profile, mandatory/optional state, gate ID, rationale/source section,
  and the Q/R/S evidence identity that stabilized it.
- Define exactly one gate for each Stage 0–7. Gate IDs and gate paths are both
  unique; no gate ID may represent two stages and no stage may have two gates.
- A gate may depend only on its own stage or an earlier completed stage.
  Optional physical contracts are absent from baseline gates and become
  positive gate members only after their signed profile is accepted.
- Define one downstream operation-assignment schema. Every operation recorded
  by `001U`, `001V-A`, `001V-B`, `001V-C`, `001V-D`, `001V-E`, `001V-F`,
  `001V-G`, `001W`, `001C`, or `001D` must carry ticket ID, operation, path, and a
  `stageAssignment` containing the T policy version, stage, profile, gate ID,
  and rationale. A delete records the removed assignment and replacement ID or
  an explicit no-replacement reason.
- `001D` alone materializes final `gateMemberships` and `requiredLeaves` from
  the T policy, the operation ledgers available through `001C`, and the
  rediscovered post-C tree. Directory location, `unlocks`, the T seed, and
  README rows are never final membership authority.
- `001X` must replay the seed and all downstream operation ledgers through
  `001D` in dependency order, rediscover the final tree, validate D's
  membership, and emit the final complete stage map before rebuilding overview
  tables and all READMEs.
- `001A` is not a Stage-assignment producer because it may change only the
  protected-schema spelling after `001W`; it must preserve IDs, paths, stages,
  profiles, gates, and immutable predecessor evidence. `001X` still consumes
  A's separate checksummed normalization ledger between W and C.

### Exact assessment placement constraints

Preserve these explicit readiness decisions:

- `A-001`–`A-011`, `A-021`–`A-030`, `A-031`–`A-049`,
  `A-057`–`A-068`, `A-077`–`A-081`, and `A-082`–`A-087` are reusable only
  after source refresh and must be assigned by their canonical Stage 0/1
  semantics, not collectively as “Phase A.”
- Split the old Phase A gate represented by `A-091`, `A-093`, and `A-106` into
  canonical Stage 0 and Stage 1 gates.
- Map the `001Q` publication/run/query slice, `B-027`–`B-057`,
  `B-073`–`B-075`, `B-077`, and `B-082` to Stage 2 where their regenerated
  semantics qualify. `B-083` becomes the Stage 2 gate.
- Map `B-058`–`B-065`, `B-075`, `B-076`, `B-080`, and `B-081` to Stage 3;
  when one ticket spans Stage 2 and 3, split it instead of assigning one file to
  two stages.
- Move `B-001`–`B-018` case work to Stage 4. Place task-aware work and
  `B-CMD-024`–`B-CMD-028`/`B-066` schedule/timer ownership with their actual
  Stage 4 prerequisites in Phase C.
- Map Phase C long-running case coordination to Stage 4, while Stage 3
  checkpoint/resume prerequisites remain behind the Stage 3 gate. `C-048`
  becomes the Stage 4 gate; its seed semantics identify all integration and QA
  prerequisites from the assessment for `001X`/`001D` to finalize.
- Map Phase D action/context/evidence work to Stage 5. `D-064` is the Stage 5
  gate; its seed semantics require `D-058`–`D-062` and all current Stage 5
  acceptance members in the final X/D-derived membership.
- Keep the mandatory baseline catalog outside optional profile gates. Map
  optional domain and governed-evolution work to Stage 6 only after profile
  acceptance.
- Map hosted synchronization, migration, cutover, public-product boundary,
  recovery, operational envelope, and SLO work to Stage 7. `G-072` is the Stage
  7/final release gate.

### Exact profile-gated groups

Represent these assessment groups explicitly in the seed and policy handoff.
`001X` must preserve their final assignments when it rebuilds the map and phase
registries:

- ingestion/analytics:
  `E-024`–`E-034`, `E-048`, `E-049`, `E-DB-004`–`E-DB-008`,
  `E-FR-038`, and `E-FR-039`;
- learning:
  `E-035`–`E-038`, `E-050`, `E-DB-001`, `E-CMD-001`–`E-CMD-011`,
  `E-API-002`, `E-FR-041`, `E-QA-001`, and `E-PRO-018`;
- reference modules: `E-016`, `E-017`, and `E-023`;
- module installation:
  `E-010`–`E-012` and `E-CMD-012`–`E-CMD-014`, split between migrator-owned
  baseline seed and accepted-profile installation;
- over-broad API hub: `E-039`, `E-API-001`, and `E-FR-040`, split between
  baseline eval behavior and optional administration;
- governance:
  `F-003`–`F-029`, `F-DB-001`–`F-DB-006`, `F-CMD-001`–`F-CMD-004`, and
  their related FR/DEC/PRO leaves.

`E-051` must prove baseline absence/`capability_not_installed` before optional
positive gates. `F-034` is the canonical Stage 6 positive gate after profile
acceptance and also references a mandatory baseline negative gate.

### Gate identity and seed semantics

Create exactly one named release-gate identity for each Stage 0–7. Existing
gate files may be rewritten/renamed, and new gate files may be added where no
correct identity exists. The eight gate IDs and paths must be pairwise
distinct. Every `gates` evidence record also stores the lowercase SHA-256 of
the exact resulting UTF-8 gate-file bytes so downstream `001V` children can
prove they did not overwrite T-owned gate semantics. Every seed gate must
contain:

- its one canonical stage and immutable gate ID;
- dependencies on the immediately required earlier gate(s);
- canonical §34 exit behavior;
- profile preconditions and baseline-negative behavior where applicable;
- concrete commands and required evidence; and
- a declaration that final member IDs are materialized by `001D` and reconciled
  by `001X`, not frozen from the pre-U/V/W/C/D seed.

T may include seed membership for review, but it must be explicitly
non-authoritative and must not populate final `gateMemberships` or
`requiredLeaves`. Failure to distinguish seed semantics from final membership
is a blocking error.

## Exclusive write set

001T may write only:

1. canonical stage-policy prose in
   `001-agent-db-canonical-implementation.md`, excluding derived registry,
   count, stage-map, and gate-list tables owned by `001X`;
2. `architecture-boundaries.md`;
3. gate files `A-091`, `A-093`, `A-106`, `B-083`, `C-048`, `D-064`,
   `E-051`, `F-034`, and `G-072`, plus newly allocated gate-only replacements
   required to produce one semantic gate per Stage 0–7, limited to gate
   identity, ordering, exit semantics, profile preconditions, and explicit
   deferral of final membership to `001D`;
4. `tasks/phase-0/evidence/001t-stage-policy-seed.json`.

No Q/R/S implementation ticket and no U-owned FR/NFR/DEC/PRO/QA leaf may be
edited. T must not edit any README. If the seed reveals a ticket whose body
needs semantic correction, record a blocking handoff to its owner rather than
expanding this write set.

## Implementation steps

1. Verify and merge the completed Q/R/S identity maps. Fail on duplicate IDs,
   paths, semantic keys, unresolved handoffs, or a missing serialized Q→S
   allocation lineage.
2. Enumerate the executable A–G seed tree dynamically; do not use the
   historical count of 908.
3. Define and checksum the canonical assignment policy. Assign each seed ID to
   one Stage 0–7, one profile track, and one unique gate in
   `001t-stage-policy-seed.json`. Split a multi-stage ticket through an owner
   handoff; never list one ticket in two stages.
4. Rewrite only canonical-policy prose in the sprint overview and architecture
   boundary document so phase letters are storage groupings and policy-assigned
   stages/gates are dispatch authority. Leave derived tables to `001X`.
5. Rewrite, rename, delete, or add gate tickets to produce exactly eight
   distinct Stage 0–7 gate identities and their seed semantics. Do not
   materialize final membership.
6. Freeze the operation-assignment schema and list every required downstream
   producer: `001U`, `001V-A`–`001V-G`, `001W`, `001C`, and `001D`.
7. Define the `001D` membership-materialization handoff and the subsequent
   `001X` replay/final-map handoff.
8. Validate seed coverage, stage monotonicity, baseline/profile separation,
   eight unique gates, and actual A–G gate operations.
9. Record all file operations, commands, and unresolved owner handoffs.

## Non-goals

- Editing schema, command, API, adapter, or implementation ticket semantics
  owned by Q/R/S.
- Regenerating FR/NFR/DEC/PRO/QA leaves owned by `001U`.
- Producing the final post-U/V/W/C/D stage map or editing any README; `001X` owns
  the final replay and all derived documentation.
- Materializing final `gateMemberships` or `requiredLeaves`; `001D` owns that
  work before `001X` performs final reconciliation.
- Adding YAML frontmatter or resource locks; revised `001E` and `001G` consume
  the final map and membership metadata.
- Making every phase correspond to one stage.
- Making optional analytics, learning, governance, or schema-evolution
  contracts part of the baseline.
- Claiming the pre-U/V/W/C/D seed is final or claiming completion without actual
  A–G gate operations.

## Acceptance criteria

- [ ] Every executable A–G ticket present in the Q/R/S-stabilized seed appears
      exactly once in `001t-stage-policy-seed.json`; there are no missing,
      duplicate, or nonexistent seed paths.
- [ ] Every seed entry has Stage 0–7, profile/track, optionality, one gate ID,
      canonical rationale, and Q/R/S provenance.
- [ ] Canonical-policy prose in the overview and architecture boundaries agrees
      with the checksummed policy; no README or derived table was edited.
- [ ] The exact assessment placement and profile groups above are represented
      without range omissions.
- [ ] Exactly eight gates exist: one for each Stage 0–7, with eight distinct
      gate IDs and paths, valid content SHA-256 values, and no duplicate stage
      assignment.
- [ ] Stage 0 and Stage 1 no longer share one ambiguous Phase A gate;
      `B-083`, `C-048`, `D-064`, `F-034`, and `G-072` express canonical Stage
      2, 4, 5, 6, and 7 exits respectively.
- [ ] Stage 3 has an explicit gate rather than being hidden inside Phase B/C.
- [ ] Baseline gates prove optional physical contracts absent; positive Stage 6
      gates require accepted profiles.
- [ ] The policy contract requires every `001U`, `001V-A`–`001V-G`, `001W`,
      `001C`, and `001D` operation to record Stage/profile/gate assignment data
      for `001X`.
- [ ] The evidence explicitly makes `001D` responsible for final gate
      membership and `001X` responsible for the subsequent final complete
      map/README reconciliation.
- [ ] The diff contains actual A–G gate edits/additions/deletions; a standalone
      policy/seed evidence file is insufficient.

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
import crypto from "node:crypto";

const taskRoot = "docs/sprints/001-agent-db-canonical-implementation/tasks";
const seedPath = `${taskRoot}/phase-0/evidence/001t-stage-policy-seed.json`;
const seed = JSON.parse(fs.readFileSync(seedPath, "utf8"));
const discovered = new Map();
for (const phase of "abcdefg") {
  const directory = path.join(taskRoot, `phase-${phase}`);
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name === "README.md" || !entry.name.endsWith(".md")) continue;
    const file = path.join(directory, entry.name);
    const heading = fs.readFileSync(file, "utf8").match(/^#\s+([A-G]-(?:[A-Z]+-)?\d{3}):/m);
    if (!heading) throw new Error(`Cannot read ticket ID from ${file}`);
    if (discovered.has(heading[1])) throw new Error(`Duplicate ticket ID ${heading[1]}`);
    discovered.set(heading[1], file.replaceAll("\\", "/"));
  }
}
if (!seed.policy?.version || !/^[a-f0-9]{64}$/i.test(seed.policy?.sha256 ?? "")) {
  throw new Error("001T policy version/checksum is missing or invalid.");
}
const { sha256: recordedPolicySha256, ...policyPayload } = seed.policy;
const computedPolicySha256 = crypto
  .createHash("sha256")
  .update(JSON.stringify(policyPayload))
  .digest("hex");
if (recordedPolicySha256 !== computedPolicySha256) {
  throw new Error("001T policy checksum does not match its payload.");
}
const mapped = new Map();
const mappedPaths = new Set();
for (const entry of seed.seedEntries) {
  if (mapped.has(entry.id)) throw new Error(`Duplicate seed entry ${entry.id}`);
  const normalizedPath = entry.path.replaceAll("\\", "/");
  if (mappedPaths.has(normalizedPath)) {
    throw new Error(`Duplicate seed path ${normalizedPath}`);
  }
  if (!Number.isInteger(entry.stage) || entry.stage < 0 || entry.stage > 7) {
    throw new Error(`Invalid stage for ${entry.id}: ${entry.stage}`);
  }
  if (
    !entry.profile ||
    typeof entry.optional !== "boolean" ||
    !entry.gateId ||
    !entry.rationale ||
    !entry.provenance
  ) {
    throw new Error(`Incomplete seed entry ${entry.id}`);
  }
  mapped.set(entry.id, normalizedPath);
  mappedPaths.add(normalizedPath);
}
for (const [id, file] of discovered) {
  if (mapped.get(id) !== file) throw new Error(`Missing or stale seed path for ${id}`);
}
for (const id of mapped.keys()) {
  if (!discovered.has(id)) throw new Error(`Seed contains nonexistent ticket ${id}`);
}
if (!Array.isArray(seed.gates) || seed.gates.length !== 8) {
  throw new Error(`Expected exactly eight gates; received ${seed.gates?.length ?? 0}`);
}
const gateStages = seed.gates.map(({ stage }) => stage).sort((a, b) => a - b);
const gateIds = seed.gates.map(({ id }) => id);
const gatePaths = seed.gates.map(({ path: gatePath }) =>
  gatePath.replaceAll("\\", "/"),
);
const gateContentHashes = seed.gates.map(({ contentSha256 }) => contentSha256);
if (JSON.stringify(gateStages) !== JSON.stringify([0, 1, 2, 3, 4, 5, 6, 7])) {
  throw new Error(`Expected one gate per Stage 0-7; received ${gateStages.join(", ")}`);
}
if (new Set(gateIds).size !== 8) {
  throw new Error(`Duplicate gate IDs: ${gateIds.join(", ")}`);
}
if (new Set(gatePaths).size !== 8) {
  throw new Error(`Duplicate gate paths: ${gatePaths.join(", ")}`);
}
for (let index = 0; index < seed.gates.length; index++) {
  if (discovered.get(gateIds[index]) !== gatePaths[index]) {
    throw new Error(`Gate ID/path mismatch: ${gateIds[index]} at ${gatePaths[index]}`);
  }
  const contentSha256 = crypto
    .createHash("sha256")
    .update(fs.readFileSync(gatePaths[index]))
    .digest("hex");
  if (
    !/^[a-f0-9]{64}$/.test(gateContentHashes[index] ?? "") ||
    gateContentHashes[index] !== contentSha256
  ) {
    throw new Error(`Gate content checksum mismatch: ${gateIds[index]}`);
  }
}
const gateIdSet = new Set(gateIds);
for (const entry of seed.seedEntries) {
  if (!gateIdSet.has(entry.gateId)) {
    throw new Error(`Unknown gate ${entry.gateId} on ${entry.id}`);
  }
}
const expectedProducers = [
  "001U",
  "001V-A",
  "001V-B",
  "001V-C",
  "001V-D",
  "001V-E",
  "001V-F",
  "001V-G",
  "001W",
  "001C",
  "001D",
];
if (
  JSON.stringify(seed.downstreamProducers) !== JSON.stringify(expectedProducers)
) {
  throw new Error("001T downstream assignment producers are incomplete.");
}
const requiredOperationFields = [
  "ticketId",
  "operation",
  "path",
  "stageAssignment",
];
const requiredAssignmentFields = [
  "policyVersion",
  "stage",
  "profile",
  "gateId",
  "rationale",
];
if (
  JSON.stringify(seed.policy.operationAssignmentFields) !==
  JSON.stringify(requiredOperationFields)
) {
  throw new Error("001T downstream operation-assignment schema is incomplete.");
}
if (
  JSON.stringify(seed.policy.stageAssignmentFields) !==
  JSON.stringify(requiredAssignmentFields)
) {
  throw new Error("001T stage-assignment schema is incomplete.");
}
if (
  seed.finalization?.stageMapOwner !== "001X" ||
  seed.finalization?.readmeOwner !== "001X" ||
  seed.finalization?.gateMembershipOwner !== "001D"
) {
  throw new Error("001T final-map, README, or gate-membership ownership is wrong.");
}
const agGateOperations = seed.operations.filter(
  ({ path: file }) => /\/phase-[a-g]\//i.test(file.replaceAll("\\", "/")),
);
if (agGateOperations.length === 0) throw new Error("001T has no A-G gate operation.");
console.log(
  `001T seed-mapped ${mapped.size} tickets under eight distinct Stage 0-7 gates.`,
);
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw '001T stage-policy seed validation failed.' }
```

```powershell
$seed = Get-Content 'docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001t-stage-policy-seed.json' -Raw | ConvertFrom-Json
$files = @($seed.operations | Where-Object { $_.operation -ne 'delete' } | ForEach-Object { $_.path })
if ($files.Count -eq 0) { throw '001T did not record any files to format-check.' }
for ($offset = 0; $offset -lt $files.Count; $offset += 20) {
  $last = [Math]::Min($offset + 19, $files.Count - 1)
  $batch = @($files[$offset..$last])
  & pnpm exec prettier --check @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Prettier check failed for 001T output batch beginning at index $offset."
  }
  & git diff --check -- @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Whitespace validation failed for 001T output batch beginning at index $offset."
  }
}
```

## Handoff evidence

Leave `tasks/phase-0/evidence/001t-stage-policy-seed.json` with:

1. ticket ID, canonical version/checksum, and checksums of the consumed Q/R/S
   evidence maps, including the serialized Q→S allocation lineage;
2. `policy` containing an immutable version/SHA-256, Stage 0–7 definitions,
   profile rules, monotonicity rules, and the exact downstream
   `operationAssignmentFields`/`stageAssignmentFields`;
3. one `seedEntries` record per Q/R/S-stabilized executable A–G ticket with ID,
   path, stage, profile, optionality, gate ID, rationale, and provenance;
4. exactly eight `gates` records with unique stage, ID, path, and exact
   `contentSha256` plus ordering, exit semantics, and profile
   preconditions—never final membership;
5. `downstreamProducers` containing exactly `001U`, `001V-A`–`001V-G`, `001W`,
   `001C`, and `001D`;
6. `finalization` naming `001D` as gate-membership owner and `001X` as the
   subsequent final stage-map and README owner;
7. all overview-policy, boundary, and A–G gate
   `add`/`edit`/`rename`/`delete` operations;
8. semantic-body corrections handed back to Q/R/S, trace corrections handed to
   U, exact commands/outputs, and unresolved risks.

The seed is complete only if it drives real A–G gate mutations and establishes
the downstream assignment ledger. It must never be presented as the final
post-U/V/W/C/D map or as final gate membership.
