---
id: 001O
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
  - 001L
  - 001M
  - 001N
  - 001P
  - 001Q
  - 001R
  - 001S
  - 001T
  - 001U
  - 001V
  - 001W
  - 001X
unlocks: []
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001O: Prove the initial scheduler frontier in dry-run mode

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until all scheduler, protection, and semantic-closure dependencies complete
**Dependencies:** [`001L`](001l-implement-scheduler-workflow.md), [`001M`](001m-implement-worker-workflow.md), [`001N`](001n-add-branch-protection-and-codeowners.md), `001P`, `001Q`, `001R`, `001S`, `001T`, `001U`, `001V`, `001W`, `001X`
**Unlocks:** Explicit human enablement of canonical Stage 0 dispatch

## Objective

Prove the complete Phase 0 control plane without dispatching implementation work. Recompile and
validate the final semantic backlog, run the GitHub scheduler with `dry_run: true`, and require the
initial dependency-ready frontier to be exactly:

```text
{A-001}
```

Any larger, smaller, phase-derived, or “all zero-dependency Phase A tasks” frontier is a failure.

## Preconditions

1. `001P`–`001X` are complete and merged. Their handoffs prove canonical authority synchronization,
   publication/compatibility/event regeneration, Stage 0–7 reslicing, complete trace and
   implementation-ticket reconciliation, profile gating, and dynamic index/count reconciliation.
2. `001I` is the authoritative baseline, `001J`/`001K` pass on it, and `001L`/`001M` are merged.
3. `001N` protection, CODEOWNERS, distinct Scheduler/Factory Apps, variables, permissions,
   secret-name, state-PR attestation, and no-bypass preflight passes.
4. Scheduler state is initialized against the current manifest with live dispatch disabled and no
   pre-existing Sprint 001 synthetic issue, active adapter/factory run, open task PR, or held
   resource. Historical factory issues/runs/PRs are allowed and must be included in the snapshots
   below.
5. The tested default-branch SHA is immutable for the duration of evidence capture. If it changes,
   restart the dry run against the new SHA.

## Semantic closure gate

Do not treat a structurally valid DAG as semantically valid. Abort before the workflow dry run if
any `001P`–`001X` closure evidence is absent or if active A–G ticket metadata/prose still asserts
any of these stale contracts:

- the legacy protected-schema identifier instead of `core`;
- one combined `schema_versions` table instead of separate `schema_migrations` and
  `component_versions`;
- tenant `agents`/`agent_versions`, `register_agent`, or `agent_tool_grants` as canonical physical
  publication authority (the `/v1/agents` compatibility projection and
  `installation_tool_grants` remain valid);
- pre-1.1 or historical split/draft Proposal 012 text as current semantic authority;
- an event model without `scope_kind`, `event_type_versions`, `event_stream_heads`, required
  platform/tenant/run streams, typed platform links, unified append, and frozen
  `agentdb-event-v1` fixtures;
- phase-only ordering in place of canonical Stages 0–7;
- optional physical capability tables/commands/routes in the baseline, or absence behavior other
  than exact `capability_not_installed`; or
- incomplete current FR/NFR/decision/prohibition/acceptance-suite ownership.

Historical discussion that explicitly names a removed term is not itself an active contract.
Classify matches using the `001V`/`001X` disposition evidence and fail any unresolved active use.
Record stable failure codes in the log, including at least
`SEMANTIC_CLOSURE_INCOMPLETE`, `LEGACY_SCHEMA_AUTHORITY`,
`LEGACY_TENANT_AGENT_MODEL`, `EVENT_MODEL_INCOMPLETE`, `STAGE_MAP_INCOMPLETE`,
`PROFILE_GATING_INCOMPLETE`, and `TRACE_COVERAGE_INCOMPLETE`.

## Required execution

Run from a clean checkout of the tested default-branch SHA:

```powershell
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

node scripts/check-normative-spec.mjs
if ($LASTEXITCODE -ne 0) { throw 'Canonical specification check failed' }
node scripts/sprint-dag/parse-tasks.mjs
if ($LASTEXITCODE -ne 0) { throw 'Manifest compilation failed' }
node scripts/sprint-dag/parse-tasks.mjs --check
if ($LASTEXITCODE -ne 0) { throw 'Manifest check failed' }
node scripts/sprint-dag/validate-graph.mjs
if ($LASTEXITCODE -ne 0) { throw 'Graph validation failed' }
node --test scripts/sprint-dag/scheduler.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Scheduler tests failed' }
node --test scripts/sprint-dag/scheduler-state-pr.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Scheduler state-PR tests failed' }
node --test scripts/sprint-dag/factory-adapter.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Factory-adapter tests failed' }
node --test scripts/factory/factory-contract.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Factory contract tests failed' }
node scripts/sprint-dag/check-dispatch-protections.mjs
if ($LASTEXITCODE -ne 0) { throw 'Dispatch protection preflight failed' }

$Repo = gh repo view --json nameWithOwner --jq '.nameWithOwner'
if ($LASTEXITCODE -ne 0) { throw 'Repository lookup failed' }
$DefaultBranch = gh repo view --json defaultBranchRef --jq '.defaultBranchRef.name'
if ($LASTEXITCODE -ne 0) { throw 'Default-branch lookup failed' }
$DefaultShaBefore = gh api "repos/$Repo/commits/$DefaultBranch" --jq '.sha'
if ($LASTEXITCODE -ne 0) { throw 'Default-branch SHA lookup failed' }
$StatePath = 'docs/sprints/001-agent-db-canonical-implementation/state.json'
$StateShaBefore = gh api "repos/$Repo/contents/${StatePath}?ref=${DefaultBranch}" --jq '.sha'
if ($LASTEXITCODE -ne 0) { throw 'State blob lookup failed' }
$SchedulerBefore = @(gh run list --repo $Repo --workflow sprint-001-scheduler.yml --limit 100 --json databaseId --jq '.[].databaseId')
if ($LASTEXITCODE -ne 0) { throw 'Scheduler run snapshot failed' }
$AdapterBefore = @(gh run list --repo $Repo --workflow sprint-task-worker.yml --limit 100 --json databaseId --jq '.[].databaseId')
if ($LASTEXITCODE -ne 0) { throw 'Adapter run snapshot failed' }
$FactoryBefore = @(gh run list --repo $Repo --workflow codex-factory.yml --limit 100 --json databaseId --jq '.[].databaseId')
if ($LASTEXITCODE -ne 0) { throw 'Factory run snapshot failed' }
$SyntheticIssuesBefore = @(gh issue list --repo $Repo --state all --limit 1000 --search '"sprint-001-dispatch:" in:body' --json number --jq '.[].number')
if ($LASTEXITCODE -ne 0) { throw 'Synthetic issue snapshot failed' }
$StatePrsBefore = @(gh pr list --repo $Repo --state all --limit 1000 --json number,headRefName --jq '.[] | select(.headRefName | startswith("sprint-001/state-")) | "\(.number):\(.headRefName)"')
if ($LASTEXITCODE -ne 0) { throw 'Scheduler state-PR snapshot failed' }
$StateAttestationsBefore = @(gh api "repos/$Repo/actions/artifacts?per_page=100" --paginate --jq '.artifacts[] | select(.name | startswith("sprint-001-state-attestation-")) | .id')
if ($LASTEXITCODE -ne 0) { throw 'Scheduler state-attestation snapshot failed' }
$FactoryPrsBefore = @(gh pr list --repo $Repo --state all --limit 1000 --json number,headRefName --jq '.[] | select(.headRefName | startswith("codex/issue-")) | "\(.number):\(.headRefName)"')
if ($LASTEXITCODE -ne 0) { throw 'Factory PR snapshot failed' }

gh workflow run sprint-001-scheduler.yml --repo $Repo --ref $DefaultBranch -f dry_run=true
if ($LASTEXITCODE -ne 0) { throw 'Scheduler dry-run dispatch failed' }
```

Identify the one run absent from the pre-dispatch snapshot rather than assuming the newest run is
the requested run, then inspect it explicitly:

```powershell
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$SchedulerRunId = $null
for ($Attempt = 0; $Attempt -lt 30 -and -not $SchedulerRunId; $Attempt++) {
  Start-Sleep -Seconds 2
  $ObservedSchedulerRuns = @(
    gh run list --repo $Repo --workflow sprint-001-scheduler.yml --event workflow_dispatch `
      --branch $DefaultBranch --limit 100 --json databaseId --jq '.[].databaseId'
  )
  if ($LASTEXITCODE -ne 0) { throw 'Scheduler run polling failed' }
  $Candidates = @($ObservedSchedulerRuns | Where-Object { $SchedulerBefore -notcontains $_ })
  if ($Candidates.Count -gt 1) { throw 'Multiple new scheduler runs make the evidence ambiguous' }
  if ($Candidates.Count -eq 1) { $SchedulerRunId = $Candidates[0] }
}
if (-not $SchedulerRunId) { throw 'Scheduler dry-run ID not found' }
gh run watch $SchedulerRunId --repo $Repo --exit-status
if ($LASTEXITCODE -ne 0) { throw 'Scheduler dry run failed' }
gh run view $SchedulerRunId --repo $Repo --log
if ($LASTEXITCODE -ne 0) { throw 'Scheduler log retrieval failed' }
```

Before invoking the scheduler, record:

- the `state.json` blob SHA and working-tree hash;
- all existing synthetic task issues;
- all existing `sprint-001/state-*` PR identities;
- all existing `sprint-001-state-attestation-*` artifact IDs;
- recent `sprint-task-worker.yml` adapter run IDs;
- recent `codex-factory.yml` run IDs; and
- open/merged `codex/issue-*` PR identities.

Repeat those observations afterward. The before/after sets must be identical except for the
scheduler dry-run itself and its read-only log/artifact.

```powershell
Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true

$DefaultShaAfter = gh api "repos/$Repo/commits/$DefaultBranch" --jq '.sha'
if ($LASTEXITCODE -ne 0) { throw 'Post-run default-branch SHA lookup failed' }
$StateShaAfter = gh api "repos/$Repo/contents/${StatePath}?ref=${DefaultBranch}" --jq '.sha'
if ($LASTEXITCODE -ne 0) { throw 'Post-run state blob lookup failed' }
$AdapterAfter = @(gh run list --repo $Repo --workflow sprint-task-worker.yml --limit 100 --json databaseId --jq '.[].databaseId')
if ($LASTEXITCODE -ne 0) { throw 'Post-run adapter snapshot failed' }
$FactoryAfter = @(gh run list --repo $Repo --workflow codex-factory.yml --limit 100 --json databaseId --jq '.[].databaseId')
if ($LASTEXITCODE -ne 0) { throw 'Post-run factory snapshot failed' }
$SyntheticIssuesAfter = @(gh issue list --repo $Repo --state all --limit 1000 --search '"sprint-001-dispatch:" in:body' --json number --jq '.[].number')
if ($LASTEXITCODE -ne 0) { throw 'Post-run synthetic issue snapshot failed' }
$StatePrsAfter = @(gh pr list --repo $Repo --state all --limit 1000 --json number,headRefName --jq '.[] | select(.headRefName | startswith("sprint-001/state-")) | "\(.number):\(.headRefName)"')
if ($LASTEXITCODE -ne 0) { throw 'Post-run Scheduler state-PR snapshot failed' }
$StateAttestationsAfter = @(gh api "repos/$Repo/actions/artifacts?per_page=100" --paginate --jq '.artifacts[] | select(.name | startswith("sprint-001-state-attestation-")) | .id')
if ($LASTEXITCODE -ne 0) { throw 'Post-run Scheduler state-attestation snapshot failed' }
$FactoryPrsAfter = @(gh pr list --repo $Repo --state all --limit 1000 --json number,headRefName --jq '.[] | select(.headRefName | startswith("codex/issue-")) | "\(.number):\(.headRefName)"')
if ($LASTEXITCODE -ne 0) { throw 'Post-run factory PR snapshot failed' }

if ($DefaultShaAfter -ne $DefaultShaBefore) { throw 'Default branch changed; restart evidence capture' }
if ($StateShaAfter -ne $StateShaBefore) { throw 'Dry run changed scheduler state' }
if (@($AdapterAfter | Where-Object { $AdapterBefore -notcontains $_ }).Count -ne 0) {
  throw 'Dry run invoked the adapter'
}
if (@($FactoryAfter | Where-Object { $FactoryBefore -notcontains $_ }).Count -ne 0) {
  throw 'Dry run invoked the factory'
}
if (Compare-Object $SyntheticIssuesBefore $SyntheticIssuesAfter) {
  throw 'Dry run changed the synthetic issue set'
}
if (Compare-Object $StatePrsBefore $StatePrsAfter) {
  throw 'Dry run changed the Scheduler state-PR set'
}
if (Compare-Object $StateAttestationsBefore $StateAttestationsAfter) {
  throw 'Dry run changed the Scheduler state-attestation set'
}
if (Compare-Object $FactoryPrsBefore $FactoryPrsAfter) {
  throw 'Dry run changed the factory PR set'
}
```

## Frontier assertions

The dry-run output must distinguish the dependency-ready frontier from the resource-filtered batch
and blocked tasks. Assert all of the following:

1. Dependency-ready frontier equals exactly `{A-001}`.
2. Resource-filtered dry-run batch also equals `{A-001}`.
3. No Phase 0 control-plane ticket and no later-Stage/Phase task appears.
4. Every excluded task has a deterministic reason based on incomplete dependency, required leaf,
   Stage/profile gate, or held resource—not an authored `unlocks` list or a phase-wide heuristic.
5. Scheduler fixture tests prove two otherwise-ready tasks sharing a resource/migration slot
   cannot enter the same batch even though the real initial frontier contains only one task.

Any mismatch blocks dispatch and reopens the owning semantic, compiler, validator, scheduler, or
protection ticket. Do not edit state or force the expected set in scheduler code.

## Completion-authority regression proof

The scheduler fixture suite run above must separately prove that `factory:done` is only a
reconciliation hint:

1. A matching issue with `factory:done` but no merged factory PR remains non-complete.
2. A merged `codex/issue-*` lookalike with the wrong author, run/attempt, dispatch association,
   attestation, base/head SHA, or missing/failed `validate` result remains non-complete.
3. Only an exact merged default-branch PR with the configured Factory App identity, immutable
   factory attestation, successful trusted `validate` check, and matching
   issue/run/attempt/dispatch chain becomes `completed`.
4. The exact trusted PR may authorize completion even if `factory:done` is absent; the label only
   accelerates discovery.

Any false-positive completion blocks `001O`, even when the frontier itself equals `{A-001}`.

## Dry-run side-effect proof

The run must not:

- create a state commit or state PR;
- upload a scheduler state-transition attestation;
- modify the `state.json` blob;
- create/edit/label/close an issue or PR;
- invoke `sprint-task-worker.yml`;
- invoke `codex-factory.yml`;
- reserve resources or dispatch tokens; or
- enable live dispatch.

A successful dry-run scheduler conclusion is insufficient if any external side effect occurred.

## Dispatch log

Create
`docs/sprints/001-agent-db-canonical-implementation/dispatch-log-000.md` after the run. Include:

- tested commit SHA, UTC time, scheduler run ID/URL, and operator;
- canonical authority version/checksum, manifest source digest, and state blob SHA;
- dynamically measured task, edge, Stage, profile, and gate counts;
- explicit `001P`–`001X` semantic-closure evidence and legacy-term classification;
- every command and exit code;
- exact frontier `{A-001}`, exact selected batch, and blocked-reason summary;
- protection/CODEOWNERS/App preflight result;
- completion-authority fixture evidence proving `factory:done` alone cannot complete a task;
- before/after issue, adapter-run, factory-run, PR, state, and resource evidence proving no side
  effects; and
- final verdict `PASS — DRY RUN ONLY` or `FAIL — DISPATCH BLOCKED`.

Also create the machine-readable enablement input
`docs/sprints/001-agent-db-canonical-implementation/evidence/001o-dry-run.json`.
It must contain only non-secret, independently verifiable values:

- schema version, exact evidence/log paths, and lowercase SHA-256 of the exact
  UTF-8 dispatch-log bytes;
- tested default-branch commit, scheduler run ID/attempt/URL, completion time,
  and operator;
- canonical authority version/checksum, manifest source digest, state blob
  SHA-256, protection/preflight digest, and trusted scheduler/validation
  workflow SHAs;
- measured task/edge/Stage/profile/gate counts, `frontier: ["A-001"]`, and
  `selectedBatch: ["A-001"]`;
- before/after snapshot digests for state, issues, adapter/factory runs, PRs,
  reservations, and held resources;
- `noSideEffects: true`, `blockerCount: 0`, and exact verdict
  `PASS — DRY RUN ONLY`.

Generate the JSON and Markdown from the same captured result, validate their
cross-checks, and submit both in one normal protected evidence PR. A failed run
may record diagnostics in the Markdown but must not create a passing JSON
enablement input. Merging the evidence does not itself invoke the factory or
enable live dispatch.

## Out of scope

- Dispatching `A-001` or any other implementation task.
- Enabling live scheduler mode as part of this dry run.
- Repairing semantic, manifest, graph, scheduler, adapter, or protection failures inline.
- Replacing parser/validator results with manual counting or a hard-coded frontier.

## Acceptance criteria

- [ ] All explicit `001P`–`001X` semantic-closure prerequisites pass with no active stale contract.
- [ ] Parser, graph validator, scheduler/adapter tests, factory contract test, and protection
      preflight exit zero against the tested default-branch SHA.
- [ ] Completion fixtures prove `factory:done` is hint-only and that only the exact merged,
      Factory-App-authored PR with immutable factory attestation, successful trusted `validate`
      check, and matching issue/run/attempt/dispatch association authorizes `completed`.
- [ ] The GitHub scheduler dry run succeeds and reports exactly `{A-001}` as both initial frontier
      and selected batch.
- [ ] State blob/hash, Scheduler state PRs/attestations, issues, adapter runs, factory runs, factory
      PRs, dispatch tokens, and held resources are unchanged; no factory invocation occurred.
- [ ] `dispatch-log-000.md` and `evidence/001o-dry-run.json` contain matching required evidence,
      validate each other's exact byte checksum, and are merged together through protected review.
- [ ] The result remains explicitly dry-run-only; the first live dispatch requires a separate,
      deliberate enablement after this ticket passes.
