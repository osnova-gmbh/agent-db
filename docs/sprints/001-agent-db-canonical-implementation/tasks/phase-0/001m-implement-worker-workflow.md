---
id: 001M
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
unlocks:
  - 001N
  - 001O
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources:
  - workflow:sprint-task-worker
migrationSlot: null
---

# 001M: Implement the synthetic-issue factory adapter

**Phase:** 0 — Pre-dispatch reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001L` completes
**Dependencies:** [`001L`](001l-implement-scheduler-workflow.md)  
**Unlocks:** [`001N`](001n-add-branch-protection-and-codeowners.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)

## Objective

Implement a thin, idempotent adapter between the Sprint scheduler and the repository’s existing
Codex Issue Factory. The adapter creates or recovers one bounded synthetic GitHub Issue for a
durably reserved task, then dispatches the existing `.github/workflows/codex-factory.yml` through
its `workflow_dispatch` input `issue_number`.

This ticket does not create a second implementation factory. The existing factory remains the
owner of triage, specification, generation, candidate isolation, evaluation, behavioral scenario,
validation, GitHub App branch/PR publication, and auto-merge behavior.

## Deliverables

- `.github/workflows/sprint-task-worker.yml` as a thin `workflow_dispatch` adapter
- focused adapter/controller tests under `scripts/sprint-dag/`
- an immutable dispatch-metadata artifact contract consumed by the scheduler reconciliation in
  `001L`

Do not add `workflow_call` to `codex-factory.yml`, call it with `uses:`, copy its jobs, or modify
its prompt/validation pipeline for this adapter.

## Adapter input contract

Accept only these scheduler-contract `workflow_dispatch` inputs:

- `task_id`
- repository-relative `task_file`
- scheduler `dispatch_token`
- canonical `manifest_digest`
- `expected_state_sha`, the merged default-branch commit containing the reservation

There is no adapter dry-run path. The scheduler must never invoke this workflow during a dry run.
Manual invocation is subject to the same live guards and durable-state checks as scheduler
invocation.

The workflow itself must serialize by the supplied token before any job starts:

```yaml
concurrency:
  group: sprint-001-dispatch-${{ inputs.dispatch_token }}
  cancel-in-progress: false
```

Do not add an alternate manual workflow, token-independent concurrency group, or bypass job.
Manual `workflow_dispatch` enters this same workflow, concurrency group, and guard sequence.

## Durable dispatch reservation

GitHub Actions concurrency prevents overlapping jobs but is not the durable idempotency authority.
Before minting a write token, creating/editing an issue, applying a label, or dispatching the
factory, load `state.json` from the expected immutable default-branch SHA and require exactly one
task record with:

- the input task ID/path and `status: dispatched`;
- a globally unique `dispatch_token` equal to the input;
- matching manifest digest, authority identity, selected profile, state-proposal base SHA, and held
  resources;
- a merged Scheduler App state-PR identity and immutable scheduler-attestation tuple from `001L`;
  and
- an adapter reservation state of `reserved` with no conflicting issue/factory association.

Zero matches, duplicate token use, a stale/unattested state reservation, an already-failed
reservation, or disagreement with any input fails before side effects. The adapter may advance the
reservation only through immutable adapter metadata consumed by a later Scheduler state PR; it
must not edit `state.json` directly.

## Trusted intake and default-branch guards

Before creating an issue or dispatching another workflow:

1. Require the adapter workflow source/ref and `expected_state_sha` to resolve to the repository’s
   current default branch. It is the merged commit containing the reservation, not the attested
   state proposal’s parent SHA.
2. Revalidate the triggering actor’s live repository permission and accept only
   `admin`, `maintain`, or `write`.
3. Load the manifest and `state.json` from that immutable default-branch commit.
4. Require the unique durable reservation above, including task ID/path agreement, matching
   manifest digest, `status: dispatched`, and an exact dispatch-token match.
5. Require the `001N` live-protection preflight to pass.
6. Reject path traversal, symlinks, stale state, changed authority, unknown tasks, and
   non-dispatchable Phase 0 records.

Use the configured factory GitHub App token for issue creation and downstream workflow dispatch so
the `codex-factory.yml` default-branch and write-actor guards continue to pass. Do not weaken or
bypass those guards.

## Synthetic issue contract

Use `dispatch_token` as the idempotency key. Search for an existing issue carrying an exact hidden
marker before creation:

```html
<!-- sprint-001-dispatch:<dispatch_token> -->
```

For a newly created issue, include this write-ahead intent marker in the same bounded body before
calling the factory:

```html
<!-- sprint-001-factory-dispatch-requested:<dispatch_token>:<adapter_run_id>:<attempt> -->
```

The second marker proves only that dispatch may have been attempted; it is not factory-run or
completion evidence. A retry from another adapter run must reconcile it using the rules below or
fail closed.

- Reuse exactly one matching issue, whether open or already associated with a factory run.
- Fail closed if multiple issues carry the marker.
- Never create a second issue for a retry of the same token.
- Require an open issue before dispatching a new factory run.
- Before redispatching a recovered issue, look for an existing factory dispatch/run, issue snapshot,
  factory-state label, or matching `codex/issue-*` PR. Reuse that association. If prior dispatch
  cannot be disproved, fail closed for scheduler reconciliation rather than starting a duplicate
  factory run.

The issue title must be at most 200 characters and the body at most 10,000 characters, matching the
factory intake bounds. Include only bounded, repository-grounded context:

- task ID/title and canonical task path;
- baseline commit, manifest digest, canonical authority version/checksum;
- Stage, profile, dependencies, required leaves, and resources;
- a bounded acceptance-criteria excerpt; and
- an instruction to read the canonical ticket and its cited sources from the immutable repository
  base.

Do not paste unbounded ticket bodies, comments, logs, secrets, or user-controlled referenced files.
Apply only scheduler/factory classification labels; never apply `factory:done`.

## Factory dispatch contract

Dispatch the committed default-branch workflow, not a reusable workflow:

```powershell
gh workflow run codex-factory.yml `
  --repo $env:GITHUB_REPOSITORY `
  --ref $DefaultBranch `
  -f issue_number=$IssueNumber
```

The implementation may use the equivalent REST endpoint, but it must send exactly the existing
`issue_number` input and default-branch ref. Preserve the current factory concurrency, actor
checks, bounded issue snapshot, factory App identity, branch form
`codex/issue-<issue>-<run>-<attempt>`, candidate attestation, isolated validation, and required
`validate` PR check.

At most one factory dispatch may be initiated for a dispatch token. Record a durable dispatch
request marker before the API call so a crash between the API response and artifact upload is
recoverable without guessing or redispatching.

## Metadata and state handoff

Emit an immutable, bounded JSON artifact containing:

- task ID and dispatch token;
- issue number/URL;
- adapter run ID, attempt, URL, actor, and base SHA;
- factory workflow path, dispatch timestamp, and downstream run ID/attempt/URL once resolved; and
- manifest digest and canonical authority identity.

Resolve the downstream run by trustworthy repository metadata (for example, the factory’s
immutable issue snapshot/attestation), not merely “latest workflow run.” If the run identity is not
yet observable, record the dispatch request and let the next serialized scheduler reconciliation
complete the association.

The adapter must not race-write `state.json`. `001L` consumes the immutable artifact/issue/PR
identity and records it in the next atomic scheduler state commit.

## Explicit ownership boundaries

The adapter must not:

- run Codex or duplicate `context`, `triage`, `spec`, `generate`, `validate`, `evaluate`,
  `scenario`, `scenario_test`, or `publish` factory jobs;
- create, name, commit, or push an implementation branch;
- create, update, merge, or close an implementation PR;
- run `pnpm check` (the repository has no such script) or add a duplicate validation job;
- replace the required `validate` check from `.github/workflows/pr-validation.yml`;
- mark a task `completed`, add `factory:done`, or infer completion from dispatch success; or
- automatically reset/retry a failed scheduler task.

The adapter may report a dispatch failure. Only the scheduler owns task-state transitions.
`factory:done` is hint-only; only the exact attested, validated, merged Factory App PR identity
chain defined by `001L` may authorize `completed`.

## Permissions

Keep the workflow’s default `GITHUB_TOKEN` read-only. Mint the configured factory GitHub App token
only after all guards pass, with the minimum repository permissions required to create/read issues
and dispatch/read Actions runs. Never expose the private key to issue content, logs, artifacts, or
candidate code.

## Acceptance criteria

- [ ] The adapter accepts the bounded scheduler inputs and rejects stale/default-branch,
      actor-permission, manifest/state, path, task, and dispatch-token mismatches before side
      effects.
- [ ] Workflow concurrency is keyed exactly by `dispatch_token` with `cancel-in-progress: false`;
      manual invocations use the same workflow/concurrency/guards.
- [ ] A unique merged and Scheduler-attested durable reservation exists before every side effect;
      missing, duplicate, stale, or conflicting reservations fail closed.
- [ ] A token creates at most one bounded synthetic issue; retries recover it.
- [ ] A token initiates at most one factory run; crash/retry fixtures recover or fail closed without
      redispatch.
- [ ] The adapter dispatches `codex-factory.yml` on the default branch with only
      `issue_number`.
- [ ] There is no `workflow_call`, copied factory job, Codex invocation, branch/PR publication,
      `pnpm check`, or duplicate validation in the adapter.
- [ ] Issue, adapter run, and factory dispatch/run metadata are recorded immutably and are
      sufficient for `001L` reconciliation.
- [ ] Dispatch success leaves the task `dispatched`/`in_progress`; the adapter never writes
      `completed` or `factory:done`.
- [ ] Existing factory and PR-validation contract tests remain unchanged and pass.
- [ ] Static tests prove the adapter cannot be invoked by the scheduler’s dry-run path.
- [ ] Concurrent/manual/retry fixtures launch two runs with one token and prove serialization,
      exactly one issue, and exactly one factory workflow dispatch/run association.

## Acceptance commands

```powershell
$ErrorActionPreference = 'Stop'

node --test scripts/sprint-dag/factory-adapter.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Factory-adapter tests failed.' }

node --test scripts/factory/factory-contract.test.mjs
if ($LASTEXITCODE -ne 0) { throw 'Factory contract tests failed.' }

actionlint .github/workflows/sprint-task-worker.yml
if ($LASTEXITCODE -ne 0) { throw 'Worker workflow lint failed.' }

actionlint .github/workflows/codex-factory.yml .github/workflows/pr-validation.yml
if ($LASTEXITCODE -ne 0) { throw 'Factory or PR-validation workflow lint failed.' }
```
