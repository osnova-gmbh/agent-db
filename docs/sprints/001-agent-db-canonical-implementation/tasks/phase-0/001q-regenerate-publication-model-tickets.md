---
id: 001Q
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
  - 001P
unlocks:
  - 001O
  - 001R
  - 001S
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

# 001Q: Regenerate publication model tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `completed`  
**Dependencies:** [`001P`](001p-synchronize-consolidated-agentdb-specification-v1-1.md)  
**Unlocks:** [`001R`](001r-remove-tenant-agents-model-and-add-compatibility-projection.md), [`001S`](001s-regenerate-event-model-tickets.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)  
**Canonical source:** `docs/normative/agent.db -- full spec.md`, version `1.1`, SHA-256 `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`  
**Readiness source:** `task-dispatch-readiness-assessment-2026-08-25.md`

## Objective

Regenerate the missing canonical Stage 2 publication, query, run, admission, and
execution ticket vertical. The result must be executable A–G backlog work, not a
description of work that a later ticket still has to decompose.

This ticket is not complete when this Phase 0 file exists. Completion requires
real additions, rewrites, renames, or deletions in the Phase B A–G task tree and
resolved dependency links for every owned ticket.

## Canonical basis

Read the complete specification before regenerating tickets. At minimum, apply:

- §§7.5–7.7 for publishers, definitions, immutable versions, installations,
  deployments, pools, workers, entitlements, and quota snapshots;
- §§8.6–8.7 for object-backed runs, exclusive run grants, and independent
  reservation lifecycles;
- §§11–12 and §§21.2–21.5 for work, attempts, executions, lock order, atomic
  query acceptance, and model-call admission;
- §§23.2–23.3, §§23.6–23.7, and §§24.2–24.3 for command and HTTP ownership;
- §§25–27 for transport, recovery, and migration boundaries;
- §33.10 and canonical Stage 2 in §34 for the vertical and exit gate.

The specification owns semantics. Old embedded 1.0-draft excerpts are
non-authoritative and must not be copied into regenerated tickets.

## Scope

### Required Stage 2 ticket inventory

Create or regenerate boundary-local integration, schema, command, API, adapter,
and focused implementation-test tickets for exactly these semantic families:

1. governed `publishers`, stable `agent_definitions`, and immutable global
   `agent_versions`;
2. tenant `agent_installations`, installation principals, selected versions,
   `agent_deployments`, platform `agent_deployment_pools`, and
   `pool_worker_identities`;
3. accepted `entitlement_snapshots` and `quota_policy_snapshots` used without a
   synchronous control-plane read;
4. object-backed `runs`, exclusive `run_access_grants`, and grant-filtered
   status/event/result/artifact access;
5. independent `usage_reservations`, `active_run_reservations`, immutable
   `model_call_intents`, and `model_call_budget_reservations`;
6. deterministic route selection and the atomic `accept_query` transaction,
   including idempotent replay before route/policy re-resolution;
7. run-only work, deterministic dispatch, shared-pool claim-derived tenant
   context, fenced attempts, and attempt-bound production executions;
8. result artifacts, the minimal Stage 2 context/evidence needed by an
   execution, model-call settlement, and restart reconstruction;
9. `/v1/publishers`, definitions/versions, installations, deployments, pools
   and workers, `/v1/queries`, `/v1/runs/*`, grants, artifacts, and reservation
   projections.

Each parent/integration ticket must name all required leaf tickets as hard
dependencies. Schema, command, API, adapter, and focused test work must remain
separate when they cross package boundaries.

Use one acyclic dependency shape for all nine families:

1. Families are ordered 1 through 9 as listed above.
2. A schema leaf may depend on completed earlier-family parents and foundation
   leaves; a command leaf may additionally depend on its schema leaf; an API
   leaf may depend on its command/query leaves and required adapters; the
   focused implementation test may depend on every leaf it exercises.
3. The family parent depends on every required leaf and any earlier-family
   parent whose integrated behavior it consumes.
4. No leaf may depend on its own parent, a later boundary in the same family,
   or a later-family parent. A later family consumes an earlier parent, never
   the reverse.
5. Shared leaves must remain below every parent that consumes them. Do not
   create parent → leaf → parent cycles to express cross-family reuse.

Boundary leaves must be executable independently at their named seam. A schema
leaf tests SQL through the least-privileged database role; a command leaf tests
the typed command and unit-of-work boundary; an adapter leaf owns a port,
deterministic fake, production implementation, and conformance test; an API
leaf tests HTTP with its lower boundaries supplied; the focused family test and
parent own the complete cross-boundary fixture. Do not copy parent-wide
acceptance into every leaf. `B-093` is the sole exception to the application-port
adapter template: it owns a pure `module-kit` bundle validator, deterministic
signed/tampered fixtures, production validation implementation, and conformance
test consumed by `database` through the permitted `database → module-kit` edge;
it must not import `application`.

Apply these family-specific ownership rules:

- Family 1 publication commands run only through ordinary trusted
  `begin_request` principal context and explicitly reject pool-worker
  authority. The signed-bundle validator may remain a pure `module-kit`
  validator consumed through permitted package edges; any adapter implementing
  an application port must live in an infrastructure package allowed to depend
  inward on `application`. Lifecycle tests cover publisher transitions and key
  rotation plus version publish/deprecate/retire authorization, expected
  version, concurrency, idempotency, and historical signer/key attribution.
- Family 3's schema leaf owns the baseline `migration_cutovers` table needed to
  prove one writer for accepted snapshot families; `001V-G` must remove or
  replace the obsolete later duplicate `G-013`/`G-DB-003`. Snapshot acceptance
  commands use ordinary trusted `begin_request` control-plane/service principal
  context and reject pool-worker authority. `B-104` proves the accepted-snapshot
  resolution seam remains available with the external control plane offline;
  it does not require downstream `accept_query` or queue dispatch. Actual
  offline query admission/dispatch is owned by `B-107` and the `B-077`
  end-to-end vertical after Family 6/7 dependencies exist.
- Family 4 grant commands/API/query boundaries authorize the grantor and enforce
  each of `run.read`, `run.events`, `run.result`, `run.artifacts`, and
  `run.cancel` independently. The artifact-store adapter receives only a
  pre-authorized opaque handle plus transfer constraints; it never interprets
  grants or performs canonical authorization.
- Family 5 defines separate typed reserve/commit/release/expire/reconcile
  commands and mutation-sensitive tests for usage-window and active-run
  occupancy ledgers. Model-call intent/budget commands remain a third
  independent lifecycle. Provider-dispatch integration remains owned by
  `B-034` and its downstream execution family; the Family 5 parent must not
  claim that later wiring as completed.
- Family 6 schema, command, parent, and test tickets hard-depend on the existing
  idempotency aggregate/leaf (`A-079`, `A-DB-037`) and receive their generic
  event/run-stream append dependencies through the explicit `001S` handoff.
- Family 7 task/work commands own `claim_work`, `claim_pool_work`,
  `begin_attempt_context`, `heartbeat_attempt`, `complete_attempt`,
  `fail_attempt`, and `cancel_work` for the Stage 2 path. Its execution command
  dependency owns `start_execution`, and the family cannot claim an
  attempt-bound production execution without that dependency.
- Family 8 schema and commands own the complete fenced artifact upload
  lifecycle: `artifact_upload_leases`, `allocate_artifact_upload`,
  `extend_artifact_upload`, `finalize_artifact_upload`, and
  `abort_artifact_upload`, including consume-once and orphan cleanup behavior.
- Family 9 HTTP/grant tests include wrong-permission and unauthorized-grantor
  cases for every run endpoint, not merely missing/revoked/expired grants.

### Existing Phase B tickets owned by 001Q

Regenerate every existing ticket in these exact groups:

- `B-027`–`B-031`: represent run-only, task-only, and run-plus-task work,
  attempts, and executions with exact case and publication-routing invariants;
- `B-032`–`B-037`: preserve only Stage 2-compatible session, execution-step,
  model/tool-call, execution-stream integration, and command work; `B-034` must
  add immutable model-call intent and budget reservation before dispatch;
- `B-038`–`B-047`: retain the queue spike/adapter slice in Stage 2, but make it
  depend on run admission, publication routing, deterministic dispatch, and
  claim-derived context;
- `B-048`–`B-049`: regenerate dispatch and claim around run admission,
  deployment/pool compatibility, and fenced attempt identity;
- `B-077`: replace the old case-first demonstration with
  query → run → grant → reservations → run-only work → dispatch → pool claim →
  attempt → execution → result artifact → restart.

For each owned existing ID, either rewrite it in place or delete/rename it and
record one canonical replacement. Leaving the old prose active beside a new
ticket is a failure.

### Assessment groups outside the write set

The readiness assessment also identifies these exact groups. Record their new
dependencies in the 001Q handoff, but do not edit them here:

- `B-050`–`B-057`, `B-073`–`B-075`, and `B-082`: later Stage 2
  claim/heartbeat/settlement hardening;
- `B-058`–`B-065`, `B-075`, `B-076`, `B-080`, and `B-081`: Stage 3 park,
  recovery, checkpoint, and coordination hardening;
- `B-CMD-024`–`B-CMD-028` and `B-066`: schedule/timer ownership requiring
  Phase C correction;
- `B-083`: the Stage 2 gate, owned by `001T`;
- `B-FR-019` and all FR/NFR/DEC/PRO/QA leaves: owned by `001U`.
- `G-013` and `G-DB-003`: obsolete duplicate `migration_cutovers` ownership
  after Family 3 moves the baseline table to Stage 2; hand removal/replacement
  to `001V-G`.

## Exclusive write set

001Q may write only:

1. existing Phase B ticket files whose IDs are `B-027` through `B-049` or
   `B-077`;
2. new Phase B integration, schema, command, API, adapter, or focused
   implementation-test ticket files whose sole semantic subject is one of the
   nine Stage 2 families above;
3. `tasks/phase-0/evidence/001q-ticket-map.json`.

Before editing, allocate every new ID from the next unused ID in its Phase B
kind, freeze the allocation in `001q-ticket-map.json`, and fail on a collision.
The map must also freeze a complete post-Q `phaseBAllocation` object containing
sorted `occupiedIdsByKind` and `nextUnusedByKind`. `001S` consumes that object
before allocating any Phase B event/stream ticket, so Q and S never race for an
ID.
The evidence map is scheduling metadata; it does not substitute for creating
the mapped A–G tickets.

001Q must not edit:

- `A-050`–`A-056`, old agent schema/command/API leaves, or `/v1/agents`
  compatibility work owned by `001R`;
- event schema/append/stream tickets owned by `001S`. Q must not define event
  schema or encoding and must transfer these exact post-Q paths for serialized
  event/run-stream dependency patches: `B-036`, `B-DB-028`, `B-CMD-039`,
  `B-089`, `B-107`, `B-DB-031`, `B-CMD-042`, `B-API-008`, `B-105`, `B-110`,
  `B-092`, and `B-077`;
- sprint overview, architecture boundaries, READMEs, or gate tickets owned by
  `001T`;
- any FR, NFR, DEC, PRO, or QA leaf owned by `001U`.

## Implementation steps

1. Load the canonical specification and the completed `001P` checksum evidence.
2. Inventory current Phase B IDs by kind and create
   `001q-ticket-map.json` with the schema documented under Handoff evidence.
3. Allocate the missing Stage 2 ticket identities without reusing an existing
   ID or a semantic key owned by `001R`, `001S`, `001T`, or `001U`. Record the
   complete post-Q occupied set and next-unused frontier by Phase B kind.
4. Add the missing boundary-local tickets. Every ticket must cite specification
   1.1 sections, name concrete artifacts, include negative/concurrency/
   idempotency cases, and provide executable acceptance commands.
5. Rewrite, rename, or delete every owned `B-027`–`B-049` and `B-077` file.
   Replace old `agent` identity assumptions with the exact
   definition/version/installation/deployment/pool tuple.
6. Make production execution impossible before a current fenced attempt. Make
   query acceptance create run/grant/reservations/work/dispatch/events/outbox
   and no execution.
7. Connect all new parents and leaves in both dependency directions without
   treating `unlocks` as scheduling authority.
8. Record out-of-scope downstream groups and the exact replacement IDs they
   must consume. Add explicit post-Q ownership handoffs for every exact
   event-consuming Q path listed above to `001S`.
9. Run the acceptance commands and store their outputs in the evidence map.

## Non-goals

- Implementing production SQL, TypeScript, OpenAPI, SDK, or queue code.
- Recreating a tenant-local `agents` table or deciding the compatibility
  projection; `001R` owns removal and projection.
- Defining canonical event encoding, event stream heads, or stream schemas;
  `001S` owns those identities.
- Editing stage indexes, phase placement, profile gates, or release gates;
  `001T` owns those files.
- Creating §33.10 QA leaves or requirement/decision/prohibition traces; `001U`
  owns those files.
- Treating new ticket count, metadata, or this Phase 0 ticket as proof that the
  semantic remediation is complete.

## Acceptance criteria

- [ ] At least one new Phase B A–G implementation ticket exists for every
      required Stage 2 semantic family, and every boundary-spanning parent has
      schema/command/API/adapter leaves as applicable.
- [ ] All 24 owned existing IDs (`B-027`–`B-049`, `B-077`) were materially
      rewritten or replaced; no old duplicate remains active.
- [ ] The owned tickets cite specification `1.1`, contain no authoritative
      1.0-draft excerpt, and describe the exact publication-routing tuple.
- [ ] `accept_query` tickets require one atomic run/grant/reservations/work/
      dispatch/events/outbox result, hard-depend on `A-079`/`A-DB-037`, receive
      their event/run-stream seams through `001S`, and explicitly prohibit
      execution creation.
- [ ] Claim and execution tickets derive tenant and publication context from a
      fenced pool claim, own the complete Stage 2 heartbeat/settlement command
      set, depend on `start_execution`, and reject caller-supplied or mismatched
      context.
- [ ] `B-034` requires immutable model-call intent plus a sufficient current
      token/cost reservation before provider dispatch.
- [ ] Publication/snapshot commands reject pool-worker authority; publication
      lifecycle tests cover transition/key/version operations; the signed
      bundle validator respects the package dependency graph.
- [ ] Family 3 owns baseline `migration_cutovers`, records the
      `G-013`/`G-DB-003` duplicate-removal handoff, and keeps `B-104`
      boundary-local while `B-107`/`B-077` own actual offline admission and
      dispatch proof.
- [ ] Run access tests prove exact endpoint-permission separation and
      unauthorized-grantor denial; artifact adapters transfer only
      pre-authorized opaque handles.
- [ ] Usage, occupancy, and model-call reservations have separately named
      command lifecycles and tests for independent release, expiry,
      reconciliation, and mutation-sensitive production-dispatch denial.
- [ ] Artifact/context tickets own the fenced upload lease and complete
      allocate/extend/finalize/abort protocol.
- [ ] Every boundary leaf names only boundary-local fixtures and acceptance,
      and every adapter leaf names both fake and production implementation
      artifacts.
- [ ] The regenerated `B-077` requires an end-to-end restart proof with
      immutable result artifacts and no queue-owned truth.
- [ ] The owned ticket subgraph is acyclic, and every dependency edge whose two
      endpoints are owned by `001Q` has one reciprocal `unlocks` declaration.
- [ ] `phaseBAllocation` records a collision-free post-Q occupied set and
      next-unused frontier by kind, and the handoff transfers every exact
      event-consuming Q path listed in the exclusive-write-set boundary to
      `001S`.
- [ ] No file owned by `001R`, `001S`, `001T`, or `001U` was changed.
- [ ] The evidence map records actual A–G `add`, `edit`, or `delete` operations;
      an evidence-only or Phase-0-only diff fails.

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

const reportPath =
  "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001q-ticket-map.json";
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const expected = [
  ...Array.from({ length: 23 }, (_, index) =>
    `B-${String(index + 27).padStart(3, "0")}`,
  ),
  "B-077",
];
const actual = [...report.existingOwnedIds].sort();
if (JSON.stringify(actual) !== JSON.stringify(expected.sort())) {
  throw new Error(`001Q existing ID set mismatch: ${actual.join(", ")}`);
}
if (report.canonicalVersion !== "1.1") {
  throw new Error("001Q was not generated from specification 1.1.");
}
const allocation = report.phaseBAllocation;
if (!allocation?.occupiedIdsByKind || !allocation?.nextUnusedByKind) {
  throw new Error("001Q is missing the serialized Phase B allocation frontier.");
}
for (const [kind, ids] of Object.entries(allocation.occupiedIdsByKind)) {
  if (
    !Array.isArray(ids) ||
    new Set(ids).size !== ids.length ||
    JSON.stringify(ids) !== JSON.stringify([...ids].sort())
  ) {
    throw new Error(`001Q has duplicate or invalid occupied IDs for ${kind}.`);
  }
  const next = allocation.nextUnusedByKind[kind];
  if (typeof next !== "string" || ids.includes(next)) {
    throw new Error(`001Q has an invalid next-unused ID for ${kind}: ${next}`);
  }
}
const expected001SHandoffs = [
  "B-036",
  "B-DB-028",
  "B-CMD-039",
  "B-089",
  "B-107",
  "B-DB-031",
  "B-CMD-042",
  "B-API-008",
  "B-105",
  "B-110",
  "B-092",
  "B-077",
].sort();
const actual001SHandoffs = (report.postQOwnershipHandoffs ?? [])
  .filter(({ owner }) => owner === "001S")
  .map(({ id, path: file }) => {
    if (!file) throw new Error(`001Q handoff ${id} has no exact path.`);
    return id;
  })
  .sort();
if (
  JSON.stringify(actual001SHandoffs) !==
  JSON.stringify(expected001SHandoffs)
) {
  throw new Error("001Q event-consumer handoffs to 001S are incomplete.");
}
const cutoverHandoff = (report.downstreamDependencyHandoffs ?? []).find(
  ({ owner }) => owner === "001V-G",
);
if (
  JSON.stringify([...(cutoverHandoff?.ticketIds ?? [])].sort()) !==
    JSON.stringify(["G-013", "G-DB-003"]) ||
  !Array.isArray(cutoverHandoff?.paths) ||
  cutoverHandoff.paths.length !== 2
) {
  throw new Error("001Q is missing the Stage 2 migration-cutover duplicate handoff.");
}
const requiredAcceptanceCommands = [
  "canonical-specification",
  "ticket-map-validation",
  "owned-prettier",
  "owned-diff-whitespace",
];
if (
  !Array.isArray(report.acceptanceCommands) ||
  JSON.stringify(report.acceptanceCommands.map(({ name }) => name)) !==
    JSON.stringify(requiredAcceptanceCommands) ||
  report.acceptanceCommands.some(
    ({ exitCode, output }) =>
      exitCode !== 0 || typeof output !== "string" || !output.trim(),
  )
) {
  throw new Error("001Q acceptance evidence is missing, failed, or out of order.");
}
if (
  !Array.isArray(report.unresolvedRisks) ||
  report.resultSummary?.blockerCount !== 0
) {
  throw new Error("001Q blocker accounting is incomplete.");
}
const ag = report.operations.filter(
  ({ path: file }) =>
    /\/tasks\/phase-[a-g]\//i.test(file.replaceAll("\\", "/")),
);
if (ag.length === 0 || !ag.some(({ operation }) => ["add", "edit", "delete"].includes(operation))) {
  throw new Error("001Q has no semantic A-G ticket-tree operation.");
}
for (const { operation, path: file } of report.operations) {
  if (operation !== "delete" && !fs.existsSync(path.resolve(file))) {
    throw new Error(`Recorded output does not exist: ${file}`);
  }
}
const ticketIdPattern = /`([A-Z]+(?:-[A-Z]+)?-\d{3})`/g;
const tickets = new Map();
for (const { operation, path: file } of report.operations) {
  if (operation === "delete") continue;
  const contents = fs.readFileSync(path.resolve(file), "utf8");
  const id = contents.match(/^#\s+([A-Z]+(?:-[A-Z]+)?-\d{3}):/m)?.[1];
  if (!id || tickets.has(id)) {
    throw new Error(`001Q has a missing or duplicate ticket identity at ${file}.`);
  }
  const idsFrom = (label) => {
    const value =
      contents.match(new RegExp(`^\\*\\*${label}:\\*\\*\\s*(.*)$`, "m"))?.[1] ??
      "";
    return [...value.matchAll(ticketIdPattern)].map((match) => match[1]);
  };
  tickets.set(id, {
    file,
    contents,
    kind: contents.match(/^\*\*Kind:\*\*\s*`?([^`\r\n]+)`?\s*$/m)?.[1]?.trim(),
    parent:
      contents.match(
        /^\*\*Parent verification:\*\*\s*\[[^\]]+\]\([^)]*\)|^\*\*Parent verification\/gate:\*\*\s*\[[^\]]+\]\([^)]*\)/m,
      )?.[0].match(ticketIdPattern)?.[0] ?? null,
    dependencies: idsFrom("Dependencies"),
    unlocks: idsFrom("Unlocks"),
  });
}
for (const [id, ticket] of tickets) {
  if (ticket.parent && ticket.dependencies.includes(ticket.parent)) {
    throw new Error(`${id} depends on its own parent ${ticket.parent}.`);
  }
  if (
    /(?:schema|command|api)-leaf|adapter/.test(ticket.kind ?? "") &&
    ticket.contents.includes(
      "smallest complete canonical fixture through the public command/query/adapter boundary",
    )
  ) {
    throw new Error(`${id} copied parent-wide acceptance into a boundary leaf.`);
  }
  for (const dependency of ticket.dependencies.filter((value) =>
    tickets.has(value),
  )) {
    if (!tickets.get(dependency).unlocks.includes(id)) {
      throw new Error(`${dependency} does not declare its 001Q dependent ${id}.`);
    }
  }
  for (const dependent of ticket.unlocks.filter((value) => tickets.has(value))) {
    if (!tickets.get(dependent).dependencies.includes(id)) {
      throw new Error(`${id} declares ${dependent} without a reciprocal dependency.`);
    }
  }
}
const requireDependencies = (id, required) => {
  const ticket = tickets.get(id);
  if (!ticket) throw new Error(`001Q is missing required ticket ${id}.`);
  for (const dependency of required) {
    if (!ticket.dependencies.includes(dependency)) {
      throw new Error(`${id} is missing hard dependency ${dependency}.`);
    }
  }
};
const requireTokens = (id, required) => {
  const ticket = tickets.get(id);
  if (!ticket) throw new Error(`001Q is missing required ticket ${id}.`);
  for (const token of required) {
    if (!ticket.contents.includes(token)) {
      throw new Error(`${id} is missing required semantic token ${token}.`);
    }
  }
};
requireDependencies("B-DB-028", ["A-079", "A-DB-037"]);
requireDependencies("B-CMD-039", ["A-079", "A-DB-037", "B-DB-028"]);
requireDependencies("B-090", ["B-CMD-040", "B-CMD-041"]);
if (tickets.get("B-CMD-041")?.dependencies.includes("B-090")) {
  throw new Error("B-CMD-041 may not depend on its consuming Family 7 parent B-090.");
}
requireTokens("B-CMD-040", [
  "claim_work",
  "claim_pool_work",
  "begin_attempt_context",
  "heartbeat_attempt",
  "complete_attempt",
  "fail_attempt",
  "cancel_work",
]);
requireTokens("B-CMD-034", ["begin_request", "reject pool-worker authority"]);
requireTokens("B-CMD-036", ["begin_request", "reject pool-worker authority"]);
requireTokens("B-DB-025", ["migration_cutovers"]);
requireTokens("B-093", [
  "pure `module-kit`",
  "must not import `application`",
]);
requireTokens("B-102", [
  "publisher transition",
  "key rotation",
  "deprecate",
  "retire",
  "historical signer",
]);
requireTokens("B-104", [
  "accepted-snapshot resolution seam",
  "downstream `accept_query` or queue dispatch",
]);
requireTokens("B-107", ["external control plane is unavailable"]);
requireTokens("B-077", ["accepted-snapshot", "plane is unavailable"]);
requireTokens("B-CMD-041", [
  "start_execution",
  "allocate_artifact_upload",
  "extend_artifact_upload",
  "finalize_artifact_upload",
  "abort_artifact_upload",
]);
requireTokens("B-DB-030", ["artifact_upload_leases"]);
requireTokens("B-096", [
  "pre-authorized opaque handle",
  "never interprets grants",
]);
requireTokens("B-105", ["wrong-permission", "unauthorized grantor"]);
requireTokens("B-110", ["wrong-permission", "unauthorized grantor"]);
requireTokens("B-CMD-038", [
  "reserve_usage_window",
  "commit_usage_reservation",
  "release_usage_reservation",
  "expire_usage_reservation",
  "reconcile_usage_reservation",
  "reserve_active_run",
  "commit_active_run_reservation",
  "release_active_run_reservation",
  "expire_active_run_reservation",
  "reconcile_active_run_reservation",
]);
requireTokens("B-106", [
  "independent release",
  "independent expiry",
  "independent reconciliation",
]);
requireTokens("B-097", [
  "deterministic fake",
  "production adapter",
]);
const visitState = new Map();
const stack = [];
const visit = (id) => {
  if (visitState.get(id) === "visiting") {
    throw new Error(
      `001Q dependency cycle: ${[...stack.slice(stack.indexOf(id)), id].join(
        " -> ",
      )}`,
    );
  }
  if (visitState.get(id) === "visited") return;
  visitState.set(id, "visiting");
  stack.push(id);
  for (const dependency of tickets
    .get(id)
    .dependencies.filter((value) => tickets.has(value))) {
    visit(dependency);
  }
  stack.pop();
  visitState.set(id, "visited");
};
for (const id of tickets.keys()) visit(id);
console.log(`001Q validated ${ag.length} A-G ticket operations.`);
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw '001Q ticket-map validation failed.' }
```

```powershell
$report = Get-Content 'docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001q-ticket-map.json' -Raw | ConvertFrom-Json
$files = @($report.operations | Where-Object { $_.operation -ne 'delete' } | ForEach-Object { $_.path })
if ($files.Count -eq 0) { throw '001Q did not record any files to format-check.' }
for ($offset = 0; $offset -lt $files.Count; $offset += 20) {
  $last = [Math]::Min($offset + 19, $files.Count - 1)
  $batch = @($files[$offset..$last])
  & pnpm exec prettier --check @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Prettier check failed for 001Q output batch beginning at index $offset."
  }
}
```

```powershell
$report = Get-Content 'docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001q-ticket-map.json' -Raw | ConvertFrom-Json
$files = @($report.operations | Where-Object { $_.operation -ne 'delete' } | ForEach-Object { $_.path })
if ($files.Count -eq 0) { throw '001Q did not record any files to whitespace-check.' }
for ($offset = 0; $offset -lt $files.Count; $offset += 20) {
  $last = [Math]::Min($offset + 19, $files.Count - 1)
  $batch = @($files[$offset..$last])
  & git diff --check -- @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Whitespace validation failed for 001Q output batch beginning at index $offset."
  }
}
```

## Handoff evidence

Leave
`tasks/phase-0/evidence/001q-ticket-map.json` with:

1. ticket ID `001Q`, canonical version/checksum, and execution timestamp;
2. `existingOwnedIds` containing exactly `B-027`–`B-049` and `B-077`;
3. every added semantic key and allocated ticket ID, kind, path, parent, and
   required leaves;
4. `phaseBAllocation` with the complete sorted post-Q `occupiedIdsByKind` and
   collision-free `nextUnusedByKind`;
5. `postQOwnershipHandoffs` containing every exact event-consumer ID/path
   transfer to `001S`;
6. every file operation as `add`, `edit`, or `delete`;
7. old-to-new ID mappings and proof that replaced files no longer remain;
8. downstream dependency handoffs for every assessment group outside the write
   set;
9. exact acceptance commands, exit codes, concise outputs, and unresolved
   risks.

A handoff that contains only this meta-ticket, a proposed inventory, or ticket
counts without actual Phase B file operations is incomplete.
