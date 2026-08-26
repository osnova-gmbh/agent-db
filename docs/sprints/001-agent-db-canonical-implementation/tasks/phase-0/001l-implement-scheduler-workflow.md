---
id: 001L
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
  - 001I
  - 001J
  - 001K
unlocks:
  - 001M
  - 001O
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources:
  - state:scheduler
  - workflow:pr-validation
  - workflow:sprint-scheduler
migrationSlot: null
---

# 001L: Implement the fail-closed Sprint scheduler

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until the baseline, compiler, and validator are complete
**Dependencies:** [`001J`](001j-implement-task-manifest-compiler.md), [`001K`](001k-implement-dag-graph-validator.md), [`001I`](001i-commit-sprint-001-tree-to-repository.md)  
**Unlocks:** [`001M`](001m-implement-worker-workflow.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Implement a serialized GitHub Actions scheduler that validates the canonical manifest, reconciles
factory completion, computes the dependency/profile/resource-safe ready frontier, and dispatches a
bounded live batch of explicitly dispatchable Phase A–G `agent` leaves through the adapter defined
by `001M`.

Dry-run execution is observational only. Live execution must fail closed until the repository
protections and the separate Scheduler/Factory GitHub App configurations from `001N` are
verifiably active.

## Deliverables

- `.github/workflows/sprint-001-scheduler.yml`
- an extension to the existing `validate` job in `.github/workflows/pr-validation.yml` for
  attested Scheduler App state PRs
- scheduler controller code and tests under `scripts/sprint-dag/`
- `docs/sprints/001-agent-db-canonical-implementation/state.json`

Keep scheduling policy in testable controller code; the workflow should provide event context,
credentials, concurrency, and durable I/O rather than duplicate policy in shell fragments.

## Workflow triggers

The workflow must support all three entry paths:

```yaml
on:
  schedule:
    - cron: '*/10 * * * *'
  push:
    branches: [main]
  workflow_dispatch:
    inputs:
      dry_run:
        type: boolean
        required: false
        default: true
```

Scheduled and push runs are live candidates, but they still execute every protection and authority
preflight. Manual bootstrap before protections exist is supported only with `dry_run: true`.

Use concurrency group `sprint-001-scheduler` with `cancel-in-progress: false`. Concurrency is
necessary but not sufficient: state writes must also use optimistic commit/compare-and-swap
semantics against the default-branch SHA.

## State contract

Store state at
`docs/sprints/001-agent-db-canonical-implementation/state.json`. It must identify its schema
version, canonical manifest/source digest, selected profiles, a `dispatchEnabled` safety flag,
update/base commit, a `liveEnablement` record, and a task-state map. Initialize
`dispatchEnabled` to `false` and `liveEnablement` to `null`; changing it to
`true` requires a separate protected state PR after `001O` passes.
`liveEnablement` then records the fixed 001O evidence path/blob SHA-256,
dispatch-log SHA-256, tested commit, manifest/state/protection digests,
authorizing human login, and Scheduler run/attempt. Only records with
`dispatchable: true`, `controlPlane: false`, Phase A–G, and `executionMode: agent` belong in the
live task-state map. Phase 0 control-plane records, aggregates, and gates remain manifest/DAG
context and must never receive live task state.

The only valid task statuses are:

- `pending`
- `ready`
- `dispatched`
- `in_progress`
- `completed`
- `failed`
- `blocked`

Do not add `skipped` or treat an absent state as success. Supplemental state may record a stable
dispatch token, Scheduler state-PR/run/attestation identity, issue number/URL, adapter and factory
run IDs/attempts/URLs, PR number/URL, branch, timestamps, failure code, and held resources.

Every selected dispatchable agent leaf must first persist one `dispatchReservation` containing its
token, task ID/path, manifest digest, authority identity, state-proposal base SHA, selected profile,
exact held resources, and reservation status `reserved`. The token must occur exactly once across
the whole state document; duplicate or incomplete reservations invalidate state and prevent every
side effect.

### State transitions

1. Initialize a new dispatchable Phase A–G agent leaf as `pending`.
2. Move such a leaf from `pending` to `ready` only when every incoming prerequisite edge is
   satisfied. Ordinary dependencies may point from completed agent leaves or scheduler-derived
   aggregates/gates. `requiredLeaf`, `gateMembership`, and `aggregateParent` edges point outward
   from the leaf toward their aggregate/gate and never make the leaf wait for its own parent or
   release gate. The task’s Stage/profile must also be currently eligible, every explicitly
   declared prior-gate dependency must be satisfied, and no active lock may conflict.
3. A selected `ready` task becomes `dispatched` only after a unique dispatch intent/token and its
   resource reservation are durably recorded.
4. Move `dispatched` to `in_progress` when the recorded synthetic issue enters the factory or a
   matching factory PR opens.
5. Move `dispatched`/`in_progress` to `completed` only through the trusted reconciliation rules
   below.
6. Move a task to `failed` when its adapter/factory run fails terminally or its sole factory PR
   closes unmerged. Do not retry it automatically; a reviewed state change must return it to
   `pending`.
7. Use `blocked` for a presently unschedulable task whose prerequisite failed, profile is not
   selected, gate is unsatisfied, authority changed, or manifest/state identity is incompatible.
   Recompute this status when its cause changes.
8. `completed` is terminal unless a human-reviewed manifest migration explicitly invalidates it.

Aggregate and gate satisfaction is derived by the scheduler from `requiredLeaves` and the effective
graph, not from `parent` and not from a live task-state entry. An aggregate or gate is unsatisfied
until all applicable required leaves are complete; it never becomes a dispatch frontier member,
receives a reservation, or transitions to `ready`, `dispatched`, or `in_progress`.

## Completion reconciliation

Before computing readiness, reconcile every `dispatched` and `in_progress` dispatchable agent leaf
against GitHub.
The `factory:done` label is only a hint to perform reconciliation. It is never completion
authority, and its presence or absence cannot by itself change task status.

Move a task to `completed` only when all of these facts are proved as one identity chain:

1. The state’s unique dispatch token identifies exactly one synthetic issue and exactly one
   adapter dispatch reservation from `001M`.
2. Adapter metadata associates that issue with one factory run ID and attempt.
3. The associated PR is merged into the current default branch, comes from the same repository,
   and has exact branch form `codex/issue-<issue>-<run>-<attempt>`.
4. The PR author is the configured Factory App identity, not the Scheduler App,
   `github-actions[bot]`, or a similarly named user.
5. The immutable factory attestation is downloaded from the same repository and parsed
   run/attempt, and its current factory-contract fields match issue, factory run, attempt, workflow
   SHA, base SHA, and the PR’s exact head SHA.
6. The source-pinned `validate` check concluded `success` for that attested PR
   head/merge candidate; its check-run App ID equals `PR_VALIDATION_APP_ID` and
   its associated run uses `.github/workflows/pr-validation.yml` at the trusted
   default-branch workflow SHA.
7. The issue marker, adapter artifact, factory attestation, branch tuple, PR metadata, and state
   record all agree on issue/run/attempt/dispatch identity.

A `factory:done`-only issue, a similarly named branch, a closed-unmerged PR, a successful factory
run without a merged PR, a failed/missing `validate` check, or a task issue closed by a user is not
completion. Preserve the complete attestation/check/issue/run/PR evidence in state when
transitioning to `completed`.

## Readiness, resources, and batch selection

Compute the candidate set strictly from explicit manifest metadata:
`dispatchable: true`, `controlPlane: false`, Phase A–G, and `executionMode: agent`. The selected
profile must then admit the candidate. Phase 0 records, aggregates, and gates remain in the
unchanged effective DAG for dependency, cycle, and derived-completion evaluation, but they must
never enter the ready frontier or selected batch.

The validated manifest must contain no scheduling edge between Phase 0 and Phase A–G. Provenance
or reconciliation relationships across that boundary are evidence only. Abort if such an edge
survives validation rather than treating a control-plane record as implicitly completed.

1. Run the compiler in check mode and `validate-graph.mjs`; abort on any manifest/authority
   mismatch.
2. Reconcile completion and failure state for dispatchable agent leaves.
3. Derive aggregate/gate satisfaction from incoming member/required-leaf edges, then recompute
   `pending`, `ready`, and `blocked` only for candidate leaves from their incoming dependencies,
   selected profiles, explicit prior-gate dependencies, and locks. Never reverse a member-to-gate
   edge during readiness calculation.
4. Treat resources held by both `dispatched` and `in_progress` tasks as exclusive.
5. Select a deterministic ready batch only from candidate leaves, ordered by canonical Stage and
   task ID, up to a configured `maxConcurrent` value (default `5`) after subtracting active work.
6. Never select two tasks sharing a lock, including migration slots, even if both entered the
   initial ready frontier.

## Atomic live-state update and dispatch intent

For a live run:

1. Capture the current default-branch SHA and load manifest/state from that commit.
2. Compute the entire transition and selected batch in memory.
3. Write state through a temporary file and validate it before replacement.
4. Mint the dedicated Scheduler App token, create one state-only commit whose parent is the
   captured SHA on exact branch `sprint-001/state-<scheduler-run>-<attempt>`, and upload the
   immutable scheduler attestation defined below before opening one state-only PR.
5. If the default branch advances or another state PR is active, do not dispatch; close or
   supersede the stale proposal only through an explicit recomputation.
6. End the proposing run without external task dispatch. The state PR must pass the `001N`
   `validate` and code-owner review protections and merge normally.
7. On the push run for the merged state PR, recognize each newly durable `dispatched` intent by its
   unique idempotency token and invoke `001M`. A retry must recover the same synthetic issue rather
   than create another one.
8. Reconcile issue/run metadata into state through a later serialized, attested state-only PR;
   never infer completion in the dispatching pass.

Each state PR must contain exactly one coherent `state.json` transition and no other path. Do not
grant or use a protection bypass for source, workflows, manifests, state, migrations, contracts,
fixtures, or normative files.

## Attested Scheduler App state-PR path

`001L` must update `.github/workflows/pr-validation.yml`; a generic trusted-user PR path is not
sufficient for scheduler state. Keep its existing required job named `validate`, and extend that
job to recognize a state PR only when every condition below holds:

1. The head repository is the same repository and the branch matches exactly
   `^sprint-001/state-([1-9][0-9]*)-([1-9][0-9]*)$`.
2. The parsed values are the scheduler run ID and attempt, and the PR author is exactly
   `${SCHEDULER_APP_SLUG}[bot]` from repository configuration.
3. The PR head contains one regular-file change and no rename, submodule, symlink, mode-only, or
   additional path change:
   `docs/sprints/001-agent-db-canonical-implementation/state.json`.
4. The validator downloads immutable artifact
   `sprint-001-state-attestation-<run>-<attempt>` from that exact run/attempt and queries GitHub for
   the source run.
5. The source run is `.github/workflows/sprint-001-scheduler.yml` from the default branch, its
   attempt equals the branch/attestation attempt, and its trusted workflow SHA matches the
   attestation.
6. The attestation base/head SHAs equal the PR base/head SHAs, and its state before/after blob
   SHAs, manifest digest, transition digest, repository, and state path match independently
   recomputed values.
7. The normal candidate setup and existing `validate` job still run. Add state schema/transition
   validation inside that job; do not create a second required status context or skip repository
   validation.

Use this exact immutable JSON attestation contract:

```json
{
  "schemaVersion": 1,
  "repository": "<owner/repo>",
  "run": "<scheduler run id>",
  "attempt": "<scheduler run attempt>",
  "workflow": "<trusted scheduler workflow sha>",
  "base": "<captured default-branch sha>",
  "head": "<state-only commit sha>",
  "statePath": "docs/sprints/001-agent-db-canonical-implementation/state.json",
  "stateBefore": "<previous state blob sha256>",
  "stateAfter": "<proposed state blob sha256>",
  "manifestDigest": "<canonical manifest/source digest>",
  "transitionDigest": "<sha256(stateBefore + LF + stateAfter + LF + manifestDigest + LF)>"
}
```

`stateBefore` and `stateAfter` are lowercase SHA-256 digests of the exact UTF-8 file bytes.
`transitionDigest` is the lowercase SHA-256 of the ASCII sequence
`<stateBefore>\n<stateAfter>\n<manifestDigest>\n`. Full Git SHAs are required for `base`, `head`,
and `workflow`; mutable PR text or comments cannot substitute for any field.

Reject any Scheduler App-authored PR on another branch, any matching branch from another actor,
missing/expired/mismatched attestation, stale base, or extra diff. Keep the existing attested
Factory App `codex/issue-*` path separate. The two Apps and attestations are not interchangeable.

## Mandatory live-dispatch protection gate

Before any live state commit, issue creation, label mutation, adapter dispatch, or factory
invocation, query repository configuration and prove `001N` is active:

- default-branch protection/ruleset is enabled;
- required protection contains the exact `(validate, PR_VALIDATION_APP_ID)`
  check record rather than a context-only entry, and the observed successful
  check run is associated with `.github/workflows/pr-validation.yml` at the
  trusted workflow SHA;
- required approving/code-owner review policy is active;
- required CODEOWNERS coverage exists;
- the configured Scheduler App is installed with the state-branch/PR/Actions
  permissions, read-only Administration permission needed to inspect effective
  protection, no Administration write or bypass, and the exact variables/secret
  required by the attested path;
- the configured Factory App remains separately installed with its issue/factory/PR permissions;
  and
- both Apps’ required identity variables and private-key secret names exist.

Missing permissions, secrets, API visibility, CODEOWNERS coverage, or protection evidence is a
hard failure, not a warning or an automatic downgrade to dry-run.

Also require `dispatchEnabled: true` from a protected state commit that postdates a passing
`001O` dispatch log. Cron/push runs while it is false may validate and log, but cannot propose a
dispatch reservation, invoke the adapter, or mutate GitHub state.

## Manual live-enable transition

The only path from `dispatchEnabled: false` to `true` is a deliberate
`workflow_dispatch` enable mode run by an authorized human after the protected
`001O` evidence PR is merged. The Scheduler App, not the human actor, authors the
resulting state-only PR through the attested path above.

Before proposing that PR, the controller must:

1. load
   `docs/sprints/001-agent-db-canonical-implementation/evidence/001o-dry-run.json`
   and `dispatch-log-000.md` from the captured default-branch commit;
2. verify the evidence checksum, `PASS — DRY RUN ONLY` verdict, tested commit,
   scheduler run/attempt, manifest digest, state blob digest, exact frontier,
   no-side-effect proof, and dispatch-log checksum;
3. require the tested commit to be an ancestor of the captured commit and fail
   if the canonical authority, manifest digest, graph, selected profile, state
   blob, protection digest, or workflow SHA changed after the dry run;
4. require no open Scheduler state PR, active dispatch reservation, held
   resource, synthetic Sprint 001 issue, active adapter/factory run, or open
   Sprint 001 implementation PR;
5. produce a state transition that changes only `dispatchEnabled` from `false`
   to `true` and enablement audit metadata—no task state, reservation, resource,
   or completion field may change; and
6. pass the normal Scheduler attestation, source-pinned `validate` check,
   code-owner review, and protected merge path.

The PR validator independently detects a `false` → `true` transition and repeats
these checks from the PR base/head. A direct human state edit, generic state PR,
cron/push transition, stale dry-run artifact, or Scheduler-App PR with any
additional state mutation fails closed. Disabling live dispatch may use the same
protected state-only path without `001O`; re-enabling always requires fresh
evidence for the current authority/manifest/state/protection identities.

## Dry-run contract

With `dry_run: true`, run the same authority validation, state reconciliation simulation,
derived aggregate/gate evaluation, dispatchable-agent readiness calculation, resource filtering,
and deterministic batch selection entirely in memory. Output the frontier, selected batch, blocked
reasons, and simulated transitions as logs/artifacts.

A dry run must not:

- commit or otherwise modify `state.json`;
- reserve a dispatch token or resource in durable state;
- create/edit/label/close an issue or PR;
- dispatch `001M` or `codex-factory.yml`; or
- write any repository or GitHub state.

## Out of scope

- Reimplementing Codex generation, validation, branch, PR, or auto-merge jobs.
- Treating authored `unlocks`, phase roots, or a bare/informational `parent` as readiness
  authority.
- Automatic retry/skip semantics or a dashboard.
- Live dispatch before `001N`.

## Acceptance criteria

- [ ] The workflow supports cron, push-to-`main`, and manual `dry_run` triggers and passes
      `actionlint`.
- [ ] Controller tests cover every allowed status/transition and reject every other status.
- [ ] Manifest/authority failure prevents state mutation and dispatch.
- [ ] `factory:done` is hint-only. Completion requires the exact trusted merged `codex/issue-*` PR,
      immutable factory attestation, successful source-pinned `validate` check from the exact
      workflow path/SHA, configured Factory App, and complete issue/run/attempt/dispatch
      association.
- [ ] Resource locks, migration slots, profiles, gates, required leaves, and `maxConcurrent`
      constrain the deterministic ready batch.
- [ ] Controller fixtures prove that only explicit dispatchable Phase A–G `agent` leaves enter
      state/readiness/selection and that Phase 0, aggregates, and gates can never receive a
      reservation or dispatch.
- [ ] Readiness fixtures prove a member contributes to its own gate without depending on that gate,
      explicit dependencies on earlier derived gates still block correctly, and every
      Phase-0/A–G scheduling edge fails closed.
- [ ] Aggregate and gate satisfaction is scheduler-derived from the unchanged effective DAG and
      required leaves without creating live task-state entries.
- [ ] Concurrent/stale state updates fail compare-and-swap without dispatching.
- [ ] State PRs use only `sprint-001/state-<run>-<attempt>`, the configured Scheduler App, immutable
      scheduler attestation, and an exact state-only diff; all lookalikes fail inside the existing
      `validate` job.
- [ ] Live mode fails before side effects when any `001N` prerequisite is absent.
- [ ] Live mode cannot dispatch while `dispatchEnabled` is false, and enabling it requires a
      manual, protected, Scheduler-attested post-`001O` state PR whose only state changes are the
      false-to-true flag and complete `liveEnablement` evidence; stale or changed authority,
      manifest, graph, state, protection, or workflow identity requires a fresh dry run.
- [ ] Dry-run tests prove byte-identical `state.json`, no state commit, no issue/PR mutation, no
      adapter dispatch, and no factory workflow invocation.

## Acceptance commands

```powershell
$ErrorActionPreference = 'Stop'

node --test scripts/sprint-dag/scheduler.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Scheduler controller tests failed.' }

node --test scripts/sprint-dag/scheduler-state-pr.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Scheduler state-PR tests failed.' }

node scripts/sprint-dag/parse-tasks.mjs
if ($LASTEXITCODE -ne 0) { throw 'Manifest compilation failed.' }

node scripts/sprint-dag/validate-graph.mjs
if ($LASTEXITCODE -ne 0) { throw 'Graph validation failed.' }

node --test scripts/factory/factory-contract.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Factory contract tests failed.' }

actionlint .github/workflows/sprint-001-scheduler.yml .github/workflows/pr-validation.yml
if ($LASTEXITCODE -ne 0) { throw 'Scheduler or PR-validation workflow lint failed.' }
```
