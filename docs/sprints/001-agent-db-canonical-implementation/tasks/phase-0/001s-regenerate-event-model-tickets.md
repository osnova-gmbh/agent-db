---
id: 001S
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
unlocks:
  - 001O
  - 001T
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

# 001S: Regenerate event model tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `completed`  
**Dependencies:** [`001Q`](001q-regenerate-publication-model-tickets.md)  
**Unlocks:** [`001T`](001t-map-sprint-phases-to-canonical-stages-0-7.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)  
**Canonical source:** `docs/normative/agent.db -- full spec.md`, version `1.1`, SHA-256 `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`  
**Readiness source:** `task-dispatch-readiness-assessment-2026-08-25.md`

## Objective

Regenerate the A–G event, append, stream, encoding, and integrity ticket model
from specification 1.1. Replace the old tenant-only, mutable-type,
per-stream-allocator assumptions with one scoped immutable event envelope,
immutable event-type versions, typed platform links, shared stream heads, and
the canonical multi-stream append algorithm.

Creating this Phase 0 ticket does not repair the backlog. Completion requires
material edits, additions, renames, or deletions in the owned Phase A, B, and D
task files. Phase B ID allocation is serialized after `001Q`: 001S must consume
Q's checksummed allocation map before adding any Phase B event/stream ticket.

## Canonical basis

Apply:

- §8.2 for stable type identities, immutable versions, and exact
  platform/tenant/module owner foreign keys;
- §§10.1–10.7 for scope, event types and versions, attribution,
  relationships, ordered streams, append, encoding, immutability, anchors, and
  ingestion;
- §§20.5, 21.2–21.3, and 23.5 for physical stream tables, global lock order,
  command atomicity, and typed event commands;
- §24.2 for the event HTTP resource;
- §33.4 for event/trace verification and §§33.9–33.10 where stream anchoring,
  run streams, or platform publication events are exercised;
- canonical Stage 0 and Stage 1 in §34.

The `agentdb-event-v1` byte contract in §10.5 is normative. Node, Python, and
PostgreSQL fixture tickets must produce byte-identical RFC 8785 commitment JSON,
record hashes, and stream hashes.

## Scope

### Exact Phase A assessment group

Regenerate:

- `A-069`–`A-076`;
- `A-DB-024`–`A-DB-029`;
- `A-CMD-022` and `A-CMD-023`;
- event API leaf `A-API-005`.

The regenerated group must add missing boundary-local tickets for:

- stable `event_types` plus immutable `event_type_versions`;
- required `scope_kind` and exact tenant-nullability constraints on `events`;
- `event_stream_heads` with separate null-safe tenant and platform uniqueness;
- `platform_audit_stream` and `run_event_stream`;
- typed platform link tables `event_publishers`,
  `event_agent_definitions`, `event_agent_versions`,
  `event_deployment_pools`, and `event_pool_workers`;
- the complete canonical append algorithm, including upload-lease fencing,
  deterministic attribution sorting, complete stream-set derivation, sorted
  head locking, rollback, idempotency conflict, and serialization retry;
- the exact cross-language `agentdb-event-v1` golden fixture corpus.

Every old ticket is rewritten in place or replaced through a recorded
old-to-new mapping. Adding the missing tables while leaving old contradictory
parents active is a failure.

### Phase B stream tickets

001S owns:

- `B-005` and `B-DB-007` for `case_event_stream`;
- the post-Q event-consumer dependency patch set: `B-036`, `B-DB-028`,
  `B-CMD-039`, `B-089`, `B-107`, `B-DB-031`, `B-CMD-042`, `B-API-008`,
  `B-105`, `B-110`, `B-092`, and `B-077`;
- `B-DB-008` for `execution_event_stream`;
- one new boundary-local schema leaf for `run_event_stream`.

`001Q` owns the initial regeneration and then transfers the exact paths for
that fixed patch set to 001S. Each post-Q edit is limited to adding or replacing
event/run-stream schema, append, encoding, query, test, and stream-head
dependencies or event-specific acceptance. It must not reopen Q-owned
publication, run, grant, reservation, execution, artifact, or HTTP semantics.

### Phase D stream and integrity tickets

Regenerate:

- `D-048`–`D-053`;
- `D-DB-001`.

In particular, `D-052` and `D-053` must depend on
`event_stream_heads`, `run_event_stream`, the unified append implementation,
canonical encoding fixtures, and external-anchor verification. Their QA leaves
are owned by `001U`; record the required leaf behavior without editing those
files.

### Required semantic outcomes

- Platform events have `tenant_id = NULL`, use typed platform links, and enter
  `platform_audit_stream`; they never fabricate a tenant or link a tenant
  object.
- Tenant events have a tenant and may atomically enter tenant audit plus zero or
  more case/run/execution streams.
- Every event pins a published immutable `event_type_version_id`.
- One shared `event_stream_heads` allocator owns all stream positions; case,
  run, and execution rows expose only constrained projections.
- Corrections append assertions/events and never mutate the original event,
  attribution, relationship, or stream position.
- Hash inputs and normalization rules exactly match §10.5; stream positions are
  excluded from `record_hash`.
- Production platform/tenant/case/run/execution roots require trusted external
  anchors. Local/test reduced assurance is explicit.

## Exclusive write set

001S may write only:

1. the exact Phase A, B, and D ticket IDs listed above, including the fixed
   post-Q event-consumer patch set;
2. new A/B schema, integration, command, or focused implementation-test ticket
   files whose sole subject is one of the missing event identities enumerated
   above;
3. `tasks/phase-0/evidence/001s-event-ticket-map.json`.

Before allocating a new Phase B ID, checksum and load
`001q-ticket-map.json`, copy its `phaseBAllocation` into S evidence, and start
from Q's `nextUnusedByKind` frontier. Fail if the current tree differs from Q's
occupied set or if any candidate collides. Allocate new Phase A IDs from a
fresh current-tree inventory. Freeze every allocation before creating its
file and record `phaseBAllocationResult` with `allocatedIdsByKind` plus the
advanced `nextUnusedByKind`. Both objects preserve Q's ordered kind keys;
untouched kinds use an empty allocation array and retain Q's frontier. Allocated
IDs are contiguous from Q's frontier. New QA, FR, NFR, DEC, or PRO IDs are not
permitted in this ticket.

001S must not edit:

- publication/run/query tickets owned by `001Q`, except the explicitly
  transferred post-Q event-consumer dependency patch set;
- tenant-agent compatibility files owned by `001R`;
- overview, architecture boundaries, READMEs, or gate tickets owned by `001T`;
- any FR/NFR/DEC/PRO/QA leaf owned by `001U`.

## Implementation steps

1. Verify `001Q` is complete, checksum `001q-ticket-map.json`, consume its
   `phaseBAllocation`, and inventory every S-owned existing ticket.
2. Allocate missing event schema/integration identities in
   `001s-event-ticket-map.json`; Phase B allocations must begin at Q's recorded
   next-unused frontier.
3. Rewrite `A-069`–`A-076` and their DB/command/API leaves against §§8.2 and
   10.1–10.7. Delete or rename obsolete leaves when their identity is wrong.
4. Add immutable type-version, stream-head, platform-stream, run-stream, typed
   platform-link, append, and encoding-fixture tickets.
5. Regenerate Phase B case/execution/run stream leaves so all consume one append
   contract and one head allocator. Apply every transferred event-consumer
   dependency correction directly and leave all Q-owned non-event semantics
   unchanged.
6. Regenerate `D-048`–`D-053` and `D-DB-001` for every production stream,
   trusted external anchoring, authorized gaps, and integrity verification.
7. Give `001U` the exact §33.4/§33.10 QA leaf requirements without editing its
   files.
8. Validate links, required semantic tokens, and formatting; record outputs.

## Non-goals

- Implementing SQL, code, fixtures, OpenAPI, or tests; this ticket regenerates
  executable implementation tickets.
- Creating publication, query, run, attempt, or execution semantics beyond the
  event/stream contract consumed by `001Q`.
- Editing requirement, decision, prohibition, or acceptance-test leaves.
- Treating an event table per stream as a valid alternative.
- Treating timestamps, queue order, case projections, telemetry, or an
  unanchored hash as canonical ordering/integrity.
- Declaring semantic completion from this Phase 0 file or an evidence inventory
  without actual A–G ticket-tree changes.

## Acceptance criteria

- [ ] Every exact owned existing ID has a material `edit`, `rename`, or
      `delete` disposition and no contradictory old replacement remains.
- [ ] New schema leaves exist for `event_type_versions`,
      `event_stream_heads`, `platform_audit_stream`, `run_event_stream`, and all
      five typed platform-link tables.
- [ ] Event tickets enforce `scope_kind`, exact tenant nullability, immutable
      type-version pinning, and platform/tenant/module owner exclusivity.
- [ ] Stream tickets require null-safe concurrent first-platform-head
      allocation and one complete sorted stream-head lock set per append.
- [ ] Append tickets cover upload before locks, fenced lease consumption,
      canonicalization, hash construction, attribution sorting, stream-set
      derivation, idempotent replay/conflict, rollback, and retry.
- [ ] `A-071` requires byte-identical Node/Python/PostgreSQL fixtures for every
      normative normalization boundary and both hash formulas.
- [ ] `D-052`/`D-053` depend on the unified append, run/platform/tenant/case/
      execution streams, encoding fixtures, and trusted anchor work.
- [ ] Every transferred Q event consumer has a recorded post-Q `edit` or
      `rename` operation and the exact canonical stream-schema, append,
      encoding, query/test, and stream-head dependencies it needs, without
      changing its non-event semantics.
- [ ] The owned event-ticket subgraph is acyclic, and every dependency edge
      whose two endpoints are owned by `001S` has one reciprocal `unlocks`
      declaration.
- [ ] S evidence consumes the exact checksummed Q allocation map and every new
      Phase B ID advances Q's recorded next-unused frontier without collision.
- [ ] No Q-owned file outside the fixed transferred patch set and no
      R/T/U-owned file was changed.
- [ ] Evidence records actual Phase A/B/D operations; a Phase-0-only change is
      insufficient.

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

const reportPath =
  "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001s-event-ticket-map.json";
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const qReportPath =
  "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001q-ticket-map.json";
const qBytes = fs.readFileSync(qReportPath);
const qReport = JSON.parse(qBytes.toString("utf8"));
const qSha256 = crypto.createHash("sha256").update(qBytes).digest("hex");
if (report.consumedQEvidenceSha256 !== qSha256) {
  throw new Error("001S did not consume the current 001Q evidence map.");
}
if (
  JSON.stringify(report.consumedQPhaseBAllocation) !==
  JSON.stringify(qReport.phaseBAllocation)
) {
  throw new Error("001S Phase B allocation seed differs from 001Q.");
}
const allocationResult = report.phaseBAllocationResult;
if (!allocationResult?.allocatedIdsByKind || !allocationResult?.nextUnusedByKind) {
  throw new Error("001S is missing its Phase B allocation result.");
}
const qKinds = Object.keys(qReport.phaseBAllocation.occupiedIdsByKind);
if (
  JSON.stringify(Object.keys(allocationResult.allocatedIdsByKind)) !==
    JSON.stringify(qKinds) ||
  JSON.stringify(Object.keys(allocationResult.nextUnusedByKind)) !==
    JSON.stringify(qKinds)
) {
  throw new Error("001S allocation result must preserve every ordered Q kind.");
}
const idPrefixByKind = {
  API: "B-API-",
  CMD: "B-CMD-",
  DB: "B-DB-",
  DEC: "B-DEC-",
  FR: "B-FR-",
  INT: "B-",
  PRO: "B-PRO-",
  QA: "B-QA-",
};
const ordinal = (id, kind) => {
  const prefix = idPrefixByKind[kind];
  if (!prefix || !id.startsWith(prefix)) {
    throw new Error(`001S has an invalid ${kind} identity: ${id}`);
  }
  const value = id.slice(prefix.length);
  if (!/^\d{3}$/.test(value)) {
    throw new Error(`001S has an invalid ${kind} ordinal: ${id}`);
  }
  return Number(value);
};
const expectedId = (kind, value) =>
  `${idPrefixByKind[kind]}${String(value).padStart(3, "0")}`;
for (const kind of qKinds) {
  const ids = allocationResult.allocatedIdsByKind[kind];
  const qOccupied = qReport.phaseBAllocation.occupiedIdsByKind[kind] ?? [];
  const qNext = qReport.phaseBAllocation.nextUnusedByKind[kind];
  if (
    !Array.isArray(ids) ||
    new Set(ids).size !== ids.length ||
    JSON.stringify(ids) !== JSON.stringify([...ids].sort())
  ) {
    throw new Error(`001S has duplicate or invalid Phase B IDs for ${kind}.`);
  }
  if (ids.some((id) => qOccupied.includes(id))) {
    throw new Error(`001S reused a Q-occupied Phase B ID for ${kind}.`);
  }
  const start = ordinal(qNext, kind);
  const expectedIds = Array.from({ length: ids.length }, (_, index) =>
    expectedId(kind, start + index),
  );
  if (JSON.stringify(ids) !== JSON.stringify(expectedIds)) {
    throw new Error(`001S allocation for ${kind} is not contiguous from ${qNext}.`);
  }
  const next = allocationResult.nextUnusedByKind[kind];
  if (next !== expectedId(kind, start + ids.length)) {
    throw new Error(`001S has an invalid advanced frontier for ${kind}: ${next}`);
  }
}
const allocatedPhaseBIds = new Set(
  Object.values(allocationResult.allocatedIdsByKind).flat(),
);
if (!Array.isArray(report.newTickets)) {
  throw new Error("001S is missing its new-ticket allocation inventory.");
}
const newPhaseBIds = new Set(
  report.newTickets
    .filter(({ path: file }) =>
      /\/phase-b\//i.test(file.replaceAll("\\", "/")),
    )
    .map(({ ticketId }) => ticketId),
);
if (
  JSON.stringify([...allocatedPhaseBIds].sort()) !==
  JSON.stringify([...newPhaseBIds].sort())
) {
  throw new Error("001S Phase B allocation result does not match new tickets.");
}
const phaseBDirectory =
  "docs/sprints/001-agent-db-canonical-implementation/tasks/phase-b";
const currentPhaseBIds = fs
  .readdirSync(phaseBDirectory, { withFileTypes: true })
  .filter(
    (entry) =>
      entry.isFile() && entry.name !== "README.md" && entry.name.endsWith(".md"),
  )
  .map((entry) => {
    const file = path.join(phaseBDirectory, entry.name);
    const id = fs
      .readFileSync(file, "utf8")
      .match(/^#\s+(B-(?:[A-Z]+-)?\d{3}):/m)?.[1];
    if (!id) throw new Error(`001S cannot read a Phase B ticket identity: ${file}`);
    return id;
  })
  .sort();
const expectedPhaseBIds = [
  ...Object.values(qReport.phaseBAllocation.occupiedIdsByKind).flat(),
  ...allocatedPhaseBIds,
].sort();
if (
  JSON.stringify(currentPhaseBIds) !== JSON.stringify(expectedPhaseBIds) ||
  new Set(currentPhaseBIds).size !== currentPhaseBIds.length
) {
  throw new Error("001S final Phase B identity inventory differs from Q plus S.");
}
const expected = [
  ...Array.from({ length: 8 }, (_, index) => `A-${String(index + 69).padStart(3, "0")}`),
  ...Array.from({ length: 6 }, (_, index) => `A-DB-${String(index + 24).padStart(3, "0")}`),
  "A-CMD-022",
  "A-CMD-023",
  "A-API-005",
  "B-005",
  "B-DB-007",
  "B-DB-008",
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
  ...Array.from({ length: 6 }, (_, index) => `D-${String(index + 48).padStart(3, "0")}`),
  "D-DB-001",
].sort();
if (JSON.stringify([...report.existingOwnedIds].sort()) !== JSON.stringify(expected)) {
  throw new Error("001S exact owned ID inventory is incomplete.");
}
const transferredQConsumers = [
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
const patchedQConsumers = report.operations
  .filter(
    ({ ticketId, operation }) =>
      transferredQConsumers.includes(ticketId) &&
      ["edit", "rename"].includes(operation),
  )
  .map(({ ticketId }) => ticketId)
  .sort();
if (
  JSON.stringify(patchedQConsumers) !== JSON.stringify(transferredQConsumers)
) {
  throw new Error("001S did not record every transferred Q event-consumer patch.");
}
const changed = report.operations
  .filter(({ operation }) => operation !== "delete")
  .map(({ path: file }) => file);
const body = changed
  .filter((file) => /\/phase-[abd]\//i.test(file.replaceAll("\\", "/")))
  .map((file) => fs.readFileSync(path.resolve(file), "utf8"))
  .join("\n");
const required = [
  "event_type_versions",
  "event_stream_heads",
  "platform_audit_stream",
  "run_event_stream",
  "scope_kind",
  "agentdb-event-v1",
  "RFC 8785",
  "Node",
  "Python",
  "PostgreSQL",
];
for (const token of required) {
  if (!body.includes(token)) {
    throw new Error(`001S outputs do not cover required token: ${token}`);
  }
}
const ownedTickets = new Map();
for (const file of changed) {
  const contents = fs.readFileSync(path.resolve(file), "utf8");
  const id = contents.match(/^#\s+([A-G](?:-[A-Z]+)?-\d{3}):/m)?.[1];
  if (!id || ownedTickets.has(id)) {
    throw new Error(`001S has a missing or duplicate ticket identity at ${file}.`);
  }
  const idsFrom = (label) => {
    const value =
      contents.match(new RegExp(`^\\*\\*${label}:\\*\\*\\s*(.*)$`, "m"))?.[1] ??
      "";
    return [...value.matchAll(/`([A-G](?:-[A-Z]+)?-\d{3})`/g)].map(
      (match) => match[1],
    );
  };
  ownedTickets.set(id, {
    dependencies: idsFrom("Dependencies"),
    unlocks: idsFrom("Unlocks"),
  });
}
for (const [id, ticket] of ownedTickets) {
  for (const dependency of ticket.dependencies.filter((value) =>
    ownedTickets.has(value),
  )) {
    if (!ownedTickets.get(dependency).unlocks.includes(id)) {
      throw new Error(`${dependency} does not declare its 001S dependent ${id}.`);
    }
  }
  for (const dependent of ticket.unlocks.filter((value) =>
    ownedTickets.has(value),
  )) {
    if (!ownedTickets.get(dependent).dependencies.includes(id)) {
      throw new Error(`${id} declares ${dependent} without a reciprocal dependency.`);
    }
  }
}
const visitState = new Map();
const stack = [];
const visit = (id) => {
  if (visitState.get(id) === "visiting") {
    throw new Error(
      `001S dependency cycle: ${[...stack.slice(stack.indexOf(id)), id].join(
        " -> ",
      )}`,
    );
  }
  if (visitState.get(id) === "visited") return;
  visitState.set(id, "visiting");
  stack.push(id);
  for (const dependency of ownedTickets
    .get(id)
    .dependencies.filter((value) => ownedTickets.has(value))) {
    visit(dependency);
  }
  stack.pop();
  visitState.set(id, "visited");
};
for (const id of ownedTickets.keys()) visit(id);
const ag = report.operations.filter(({ path: file }) =>
  /\/phase-[a-g]\//i.test(file.replaceAll("\\", "/")),
);
if (ag.length === 0) {
  throw new Error("001S recorded no A-G ticket-tree operations.");
}
console.log(`001S validated ${ag.length} A-G event-ticket operations.`);
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw '001S event-ticket validation failed.' }
```

```powershell
$report = Get-Content 'docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001s-event-ticket-map.json' -Raw | ConvertFrom-Json
$files = @($report.operations | Where-Object { $_.operation -ne 'delete' } | ForEach-Object { $_.path })
if ($files.Count -eq 0) { throw '001S did not record any files to format-check.' }
for ($offset = 0; $offset -lt $files.Count; $offset += 20) {
  $last = [Math]::Min($offset + 19, $files.Count - 1)
  $batch = @($files[$offset..$last])
  & pnpm exec prettier --check @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Prettier check failed for 001S output batch beginning at index $offset."
  }
  & git diff --check -- @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Whitespace validation failed for 001S output batch beginning at index $offset."
  }
}
```

## Handoff evidence

Leave
`tasks/phase-0/evidence/001s-event-ticket-map.json` with:

1. ticket ID, canonical version/checksum, and execution timestamp;
2. `consumedQEvidenceSha256`, an exact `consumedQPhaseBAllocation` copy, and
   `phaseBAllocationResult` with allocated IDs and advanced frontiers by kind;
3. `existingOwnedIds` containing the exact A/B/D groups above, including every
   transferred Q event consumer;
4. `newTickets` containing every new semantic identity, allocated ticket ID,
   kind, path, parent, and required leaves; its Phase B IDs exactly match
   `phaseBAllocationResult`;
5. all `add`, `edit`, `rename`, and `delete` operations with `ticketId`;
6. old-to-new mappings and resolved dependency links;
7. every post-Q event-consumer operation and its resolved canonical
   event/stream dependencies, plus QA/trace handoffs to `001U`;
8. a clause-to-ticket matrix for §§8.2, 10.1–10.7, 20.5, 21.2–21.3, 23.5,
   33.4, and the event portions of §33.10;
9. commands, exit codes, concise outputs, and remaining risks.

An inventory or fixture proposal without actual A/B/D ticket edits and additions
does not complete 001S.
