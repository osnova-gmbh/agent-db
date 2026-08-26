---
id: 001R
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

# 001R: Remove tenant agents model and add compatibility projection

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `completed`
**Dependencies:** [`001Q`](001q-regenerate-publication-model-tickets.md)  
**Unlocks:** [`001T`](001t-map-sprint-phases-to-canonical-stages-0-7.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)  
**Canonical source:** `docs/normative/agent.db -- full spec.md`, version `1.1`, SHA-256 `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`  
**Readiness source:** `task-dispatch-readiness-assessment-2026-08-25.md`

## Objective

Remove the obsolete tenant-local `agents` model and its command/schema
assumptions from the executable backlog, after `001Q` has created the canonical
publisher/definition/version/installation replacements. Regenerate
`/v1/agents` as a compatibility projection whose legacy ID is the tenant
installation ID and whose writes invoke canonical installation/version
commands.

This Phase 0 ticket is only a work order. It is complete only after obsolete A–G
tickets are rewritten, renamed, or deleted and all affected downstream links
resolve to canonical replacements.

## Canonical basis

Apply:

- §§7.4–7.6 for principals, publishers, definitions, immutable versions,
  installations, deployments, and the prohibition on a parallel logical-agent
  row;
- §17.4 for `installation_tool_grants`;
- §§23.1–23.3 for principal, capability, publication, installation, and
  deployment commands;
- §§24.2–24.5 for required resources and the exact `/v1/agents` compatibility
  projection;
- FR-004, FR-046, FR-049–FR-050, FR-063, resolved decisions 5 and 12–13, and
  the matching design prohibitions.

The replacement tickets and IDs recorded by completed `001Q` are inputs. Removal
must never run first or leave dependency targets without a canonical
replacement.

## Scope

### Exact assessment group

Reconcile these existing tickets:

- parent/integration tickets `A-050`–`A-056`;
- schema leaves `A-DB-011`, `A-DB-012`, and `A-DB-018`;
- command leaves `A-CMD-010`–`A-CMD-013`;
- API leaf `A-API-006`.

`A-FR-004` is part of the same assessment group but is exclusively owned by
`001U`; record its replacement dependency in the handoff and do not edit it.

### Required disposition

- Remove `A-DB-011`; specification 1.1 has no writable tenant `agents` table.
- Remove the old Phase A `A-DB-012` global-version leaf after redirecting every
  dependency to the `001Q` definition/version replacement.
- Rewrite or rename `A-DB-018` to
  `installation_tool_grants`, preserving exact version, scope, validity, quota,
  policy, and revocation semantics.
- Remove `register_agent` as a canonical database command. Redirect publication
  and version lifecycle dependencies from `A-CMD-011` and `A-CMD-012` to the
  Stage 2 command leaves created by `001Q`.
- Keep `grant_capability`/`revoke_capability` only as canonical
  principal-or-installation capability commands. They must not target an
  obsolete logical-agent row.
- Preserve `tools` and immutable `tool_versions`, but remove their dependency
  on tenant `agents`.
- Rewrite `A-API-006` as the §24.5 compatibility projection over
  `agent_definitions`, selected immutable version, `agent_installations`, and
  the installation principal. The legacy `id` is
  `agent_installation_id`; responses also expose `definitionId`, `versionId`,
  `publisherKey`, and `stableKey`.
- Require compatibility writes to invoke canonical installation/version
  commands. The route owns no table, command lifecycle, ACL, or second writer.

### Downstream links

Before editing, scan all Phase A–G Markdown for links or dependencies on the
exact assessment IDs and freeze the result in
`tasks/phase-0/evidence/001r-agent-removal-map.json`.

001R owns corrections in the resulting downstream files except where another
semantic ticket has exclusive ownership:

- `001Q` owns references inside `B-027`–`B-049` and `B-077`;
- `001S` owns references inside its event/stream write set;
- `001T` owns canonical-policy overview, architecture, and gate semantics;
- `001X` owns phase READMEs and derived inventory/registry rows;
- `001U` owns FR/NFR/DEC/PRO/QA leaves.

Pass excluded references to the owning ticket in the evidence map. These are
deferred owner handoffs, not permission for 001R to cross its write set and not
a dependency cycle that prevents 001R from completing. The link validator may
defer only a broken target that is an exact deleted/renamed 001R disposition
and whose source path is listed in an owner handoff; every other broken link
fails. `001U` and `001X` must consume the handoffs before final reconciliation
or dispatch enablement. For the remaining files, replace links and dependencies
in the same change that removes the old target. Known consumers include
capability/policy/access, execution, tool-call, evaluation, action-intent, and
final inventory tickets across Phases B–G; do not limit the scan to Phase A.

## Exclusive write set

001R may write only:

1. the exact parent, schema, command, and API files listed in the assessment
   group above, including canonical rename replacements for those IDs;
2. Phase A–G ticket files that contained a direct pre-change reference to one of
   those IDs, as frozen in the evidence map, after excluding files owned by
   `001Q`, `001S`, `001T`, or `001U`;
3. `tasks/phase-0/evidence/001r-agent-removal-map.json`.

001R must not add publication/run/query tickets owned by `001Q`, event tickets
owned by `001S`, index/gate files owned by `001T`, or trace/QA files owned by
`001U`.

The frozen reference scan bounds the downstream write set. Unrelated cleanup or
a repository-wide prose rewrite is prohibited.

## Implementation steps

1. Verify `001Q` is complete and load its old-to-new ticket map.
2. Inventory the exact owned files and every direct A–G reference to their IDs.
   Record file, line, source ID, and canonical replacement ID before editing.
3. Delete or canonically rename the obsolete `agents`, old Phase A
   `agent_versions`, `agent_tool_grants`, and `register_agent` ticket files.
4. Rewrite `A-050`–`A-056` so retained capability/tool work uses principal or
   installation identity and duplicate publication work points to `001Q`.
5. Rewrite retained command leaves and the `/v1/agents` API leaf against
   specification 1.1. Add explicit no-second-table/no-second-writer negative
   acceptance.
6. Update every owned downstream dependency and Markdown link. For references
   in another Phase 0 owner's write set, record a required handoff instead of
   editing the file.
7. Search all A–G tickets for remaining active tenant-agent authority. Classify
   every remaining mention as compatibility-negative or migration history;
   active schema/command authority is a failure.
8. Run link, formatting, and evidence validation.

## Non-goals

- Recreating publication, run, query, or reservation tickets already owned by
  `001Q`.
- Removing the principal kind `agent`; installation principals remain the
  operational tenant identity.
- Removing global `agent_definitions` or immutable `agent_versions`.
- Removing `/v1/agents`; it remains a documented compatibility projection.
- Hand-authoring OpenAPI or SDK output. This task regenerates implementation
  backlog tickets, not production contracts.
- Editing requirement, decision, prohibition, or QA traces.
- Claiming success because old words disappeared from this Phase 0 file while
  executable A–G tickets remain unchanged.

## Acceptance criteria

- [ ] `001Q` replacement IDs exist before any old target is removed.
- [ ] All exact assessment tickets were materially edited, renamed, or deleted,
      with a one-to-one disposition in the evidence map.
- [ ] No active A–G ticket requires a tenant-local `agents` table,
      `register_agent`, or `agent_tool_grants`.
- [ ] No 001R-owned or unrecorded dependency/Markdown link points to a deleted
      file. A deferred broken link is accepted only for an exact owner-handoff
      source and exact deleted/renamed 001R target.
- [ ] Retained capability and tool tickets use principal/installation authority
      and `installation_tool_grants`.
- [ ] `/v1/agents` is explicitly a projection over definition, selected version,
      installation, and installation principal; its write path invokes
      canonical commands and owns no second state.
- [ ] Compatibility responses use installation ID as legacy `id` and expose
      definition/version and stable publisher/definition keys.
- [ ] Every downstream reference excluded for `001Q`, `001S`, `001T`, `001U`,
      or `001X` is recorded as an exact deferred handoff; U/X completion and
      the final global link gate must prove that all such handoffs were consumed.
- [ ] The diff includes actual Phase A–G ticket operations; a Phase-0-only
      evidence change is insufficient.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed.' }
```

```powershell
$root = 'docs/sprints/001-agent-db-canonical-implementation/tasks/phase-a'
$obsolete = @(
  'a-050-create-agents-with-one-immutable-same-tenant-agent-principal-binding.md',
  'a-051-create-immutable-agent-versions-with-semantic-version-digests-contract-m.md',
  'a-052-implement-register-agent-publish-agent-version-and-retire-agent-version.md',
  'a-056-create-agent-tool-grants-with-exact-tool-version-scope-validity-quota-po.md',
  'a-db-011-implement-canonical-schema-object-agents-stable-logical-agents.md',
  'a-db-012-implement-canonical-schema-object-agent-versions-immutable-executable-co.md',
  'a-db-018-implement-canonical-schema-object-agent-tool-grants-scoped-versioned-too.md',
  'a-cmd-010-implement-database-command-register-agent.md',
  'a-cmd-011-implement-database-command-publish-agent-version.md',
  'a-cmd-012-implement-database-command-retire-agent-version.md'
)
$remaining = @($obsolete | Where-Object { Test-Path (Join-Path $root $_) })
if ($remaining.Count -ne 0) {
  $remaining | ForEach-Object { Write-Error "Obsolete ticket path remains: $_" }
  throw 'Obsolete tenant-agent ticket paths remain.'
}
```

```powershell
@'
import fs from "node:fs";
import path from "node:path";

const root = "docs/sprints/001-agent-db-canonical-implementation/tasks";
const reportPath = `${root}/phase-0/evidence/001r-agent-removal-map.json`;
const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const exact = [
  ...Array.from({ length: 7 }, (_, index) => `A-${String(index + 50).padStart(3, "0")}`),
  "A-DB-011",
  "A-DB-012",
  "A-DB-018",
  "A-CMD-010",
  "A-CMD-011",
  "A-CMD-012",
  "A-CMD-013",
  "A-API-006",
];
if (JSON.stringify([...report.exactOwnedIds].sort()) !== JSON.stringify(exact.sort())) {
  throw new Error("001R exact owned ID inventory is incomplete.");
}
const agOperations = report.operations.filter(({ path: file }) =>
  /\/phase-[a-g]\//i.test(file.replaceAll("\\", "/")),
);
if (agOperations.length === 0) {
  throw new Error("001R recorded no A-G ticket-tree operations.");
}

const markdown = [];
for (const phase of "abcdefg") {
  const directory = path.join(root, `phase-${phase}`);
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".md")) {
      markdown.push(path.join(directory, entry.name));
    }
  }
}
const normalize = (file) => path.resolve(file).replaceAll("\\", "/");
const deferredSources = new Set(
  (report.ownerHandoffs ?? [])
    .flatMap(({ paths = [] }) => paths)
    .map(normalize),
);
const deferredTargets = new Set(
  (report.dispositions ?? [])
    .filter(({ disposition }) => ["delete", "rename"].includes(disposition))
    .map(({ oldPath }) => normalize(oldPath)),
);
let deferredBrokenLinkCount = 0;
for (const file of markdown) {
  const body = fs.readFileSync(file, "utf8");
  for (const match of body.matchAll(/\]\(([^)#]+\.md)(?:#[^)]+)?\)/g)) {
    const target = path.resolve(path.dirname(file), decodeURIComponent(match[1]));
    if (!fs.existsSync(target)) {
      if (deferredSources.has(normalize(file)) && deferredTargets.has(normalize(target))) {
        deferredBrokenLinkCount += 1;
        continue;
      }
      throw new Error(`Broken Markdown link in ${file}: ${match[1]}`);
    }
  }
}
console.log(
  `001R validated ${agOperations.length} A-G operations and ${markdown.length} files; ` +
    `deferred ${deferredBrokenLinkCount} exact owner-handoff links.`,
);
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0) { throw '001R removal/link validation failed.' }
```

```powershell
$report = Get-Content 'docs/sprints/001-agent-db-canonical-implementation/tasks/phase-0/evidence/001r-agent-removal-map.json' -Raw | ConvertFrom-Json
$files = @($report.operations | Where-Object { $_.operation -ne 'delete' } | ForEach-Object { $_.path })
if ($files.Count -eq 0) { throw '001R did not record any files to format-check.' }
for ($offset = 0; $offset -lt $files.Count; $offset += 20) {
  $last = [Math]::Min($offset + 19, $files.Count - 1)
  $batch = @($files[$offset..$last])
  & pnpm exec prettier --check @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Prettier check failed for 001R output batch beginning at index $offset."
  }
  & git diff --check -- @batch
  if ($LASTEXITCODE -ne 0) {
    throw "Whitespace validation failed for 001R output batch beginning at index $offset."
  }
}
```

## Handoff evidence

Leave
`tasks/phase-0/evidence/001r-agent-removal-map.json` with:

1. ticket ID, canonical version/checksum, and the consumed `001Q` evidence
   checksum;
2. `exactOwnedIds` containing the complete assessment group except the
   explicitly U-owned `A-FR-004`;
3. each old ID/path, disposition (`edit`, `rename`, or `delete`), replacement
   ID/path, and rationale;
4. the frozen downstream-reference inventory and each applied correction;
5. exact deferred owner handoffs for excluded Q/S/T/U/X files, including
   source paths and deleted/renamed targets;
6. all remaining legacy-term matches with line and allowed classification;
7. exact commands, exit codes, and concise outputs;
8. confirmation that `/v1/agents` has one canonical write path and no backing
   `agents` table.

Ticket creation, a search report, or deletion without working replacements and
link repair does not complete 001R.
