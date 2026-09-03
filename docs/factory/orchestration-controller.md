# Factory orchestration and recovery controller

Status: proposed

Tracking issue: [#187](https://github.com/osnova-gmbh/agent-db/issues/187)

## Purpose

Model and automate the work required to keep the sprint Factory moving through:

```text
Scheduler
  -> state PR
  -> worker
  -> Factory
  -> candidate validation and evaluation
  -> Factory PR
  -> required checks and merge
  -> Scheduler reconciliation
```

The controller is evidence-driven and idempotent. It observes trusted state,
classifies the latest activity for every active reservation, and performs only
the next safe bounded action.

## Canonical truth

`state.json` is the canonical task state.

Evidence is ordered from strongest to weakest:

1. Sprint configuration and compiled manifest.
2. Merged, Scheduler-attested `state.json`.
3. Protected default-branch history.
4. Immutable Scheduler, worker, candidate, validation, evaluation, terminal,
   publication, and merge evidence.
5. GitHub workflow runs and pull requests.
6. Issue markers and idempotent machine comments.
7. Issue labels.

Issues, labels, comments, pull requests, runs, and model statements do not
complete a task. Completion exists only after trusted merge evidence produces a
Scheduler-authored `completed` transition in `state.json`.

Labels are derived presentation. They must never independently authorize
dispatch, completion, or merge.

## Actors and boundaries

### Scheduler workflow and App

- Reconcile completion and terminal evidence.
- Compute the dependency/resource frontier.
- Reserve eligible tasks through state-only pull requests.
- Dispatch workers from the exact merged reservation state.
- Approve a passing Factory PR only through the repository's defined protected
  flow.

### Worker

- Validate the immutable reservation and Scheduler attestation.
- Reconcile the one durable issue for the reservation token.
- Dispatch the Factory exactly once.

### Factory workflow and App

- Capture issue context, specify, generate, repair, validate, evaluate, and
  finalize a candidate.
- Publish one attested PR after finalization.
- Never modify workflows or bypass protected merge policy.

### Orchestration controller

- Inventory live state and trusted evidence.
- Detect stale or deadlocked work.
- Resolve the next safe recovery action.
- Persist retry epochs and idempotency.
- Never reinterpret model prose as authority.

### Human operator

Required for ambiguous provenance, policy/governance decisions, definitive
permission/quota denial, unrepairable semantic findings, exhausted budgets, or
control-plane changes that cannot safely self-host.

## Identity and idempotency

The orchestration ledger is keyed by:

- repository
- task ID
- reservation token and fencing epoch
- durable issue number
- Scheduler state run/attempt and merge SHA
- worker and Factory run/attempt
- original base SHA
- candidate and finalization digests

Existing stable markers remain projections of this ledger:

- one dispatch marker per reservation token
- one intent marker per worker run/attempt
- one state branch per Scheduler run/attempt
- one Factory branch per issue and Factory run/attempt

The controller requires:

- one task record per selected task
- one complete active reservation per active task
- globally unique reservation tokens
- at most one canonical issue per token
- at most one current Factory PR per issue
- one contiguous candidate lineage
- one final publication effect

Duplicate or ambiguous evidence stops mutation immediately.

## Task and execution states

Canonical task states remain:

```text
pending -> blocked -> ready -> dispatched -> in_progress -> completed
                                           \-> failed
failed -> pending only through an authorized bounded requeue
```

Factory execution is a sub-state of an active reservation:

```text
context
  -> triage
  -> specification
  -> generation and deterministic repair
  -> semantic evaluation and bounded semantic repair
  -> scenario
  -> publication
  -> required PR checks
  -> merge
  -> Scheduler reconciliation
```

Triage may park for missing information or policy. Validation/evaluation may
finalize for human review. These are terminal execution outcomes, not completed
sprint tasks.

## Recovery session modeled

The recovery of A-006, A-008, A-084, and B-DB-023 exposed these gaps:

- Four `in_progress` tasks held the entire frontier while their old activity
  was stale.
- The Scheduler returned success with "No tasks to dispatch."
- Three tasks had stale draft PRs; one had no live PR after worker failure.
- Closing old PRs asynchronously re-added `factory:wait` after a newer
  `factory:ready` projection.
- Worker redispatch required the exact historical Scheduler merge that
  introduced each reservation, not current `main`.
- Semantic evaluator findings had to be manually copied to the durable issue.
- Retries reused the same issue/token but required manual close, label
  normalization, attestation lookup, dispatch, and monitoring.

These are controller responsibilities, not normal operator chores.

## Controller cycle

Run on relevant GitHub events and on a 2–5 minute heartbeat.

Each cycle:

1. Load and validate config, manifest, and state.
2. Inventory Scheduler state PRs, workflow runs, issues, Factory PRs, checks,
   merges, and immutable artifacts.
3. Verify current branch protections and App permissions.
4. Handle an open Scheduler state PR before any other mutation.
5. Collect trusted completion and terminal evidence.
6. Reconcile state transitions if evidence exists.
7. Classify the latest trusted activity for every active reservation.
8. Recover only stale or terminal activities whose policy and budget permit it.
9. Recompute the frontier from the latest state.
10. Trigger reservation when capacity and dependencies permit.
11. Detect empty-frontier deadlock.
12. Emit a change-only cycle report.

## Decision rules

### Scheduler state PR

- Require Scheduler App authorship and same-repository source.
- Require exactly one modified regular file: `state.json`.
- Verify source run and immutable state attestation.
- Wait while valid checks are pending.
- On a repairable failure, close the stale state PR, delete only its Scheduler
  branch, and retry within budget.
- Never create a second state PR while a valid one is active.

### Active task with merged Factory PR

- Verify Factory authorship, same-repository branch, immutable attestation,
  merge commit shape, checks, and default-branch reachability.
- Trigger Scheduler reconciliation.
- Alert if state remains active after two Scheduler periods.

### Active task with open Factory PR

- Verify it is the one attested current PR.
- Wait while required checks or protected merge are active.
- If the base advanced and policy requires an up-to-date branch, close and
  restart from the current base. Never use GitHub's update-branch operation on
  an attested Factory PR.
- If semantic findings are repairable and the semantic budget permits, let the
  bounded semantic workflow repair before publication. For legacy drafts,
  append digest-bound feedback, close, quiesce the close event, and redispatch.

### Worker or Factory run

- Wait while a trusted run is queued or active within its stage timeout.
- Retry the same issue/reservation only for attested interruption or transient
  infrastructure failure.
- Authentication, authorization, quota, policy, attestation, or protected-path
  failures stop immediately.
- A worker success without a matching Factory run is not success; reconcile
  intent and dispatch evidence.

### Closed unmerged PR

- Treat it as failure evidence, never implementation evidence.
- Require no newer open PR or live run.
- Extract only attested evaluator/terminal findings.
- Apply the bounded retry policy to the same issue and reservation.
- Never create a second issue to redispatch the same task.

### No live activity

- Prove every prior dispatch intent ended through a closed PR or trusted
  terminal artifact.
- Resolve the exact reservation state merge.
- Normalize issue projection.
- Redispatch the same token within budget.

## Exact Scheduler state SHA

`expected_state_sha` is not necessarily current `main`, a reservation's
proposal base, or the newest Scheduler commit.

Resolution:

1. Enumerate merged same-repository PRs authored by the configured Scheduler
   App.
2. Require the configured state-branch naming pattern.
3. Download and verify the state attestation for each candidate PR.
4. Read `state.json` at each merge commit.
5. Select the unique merge containing the exact task ID, reservation token,
   task path, manifest digest, authority, and proposal base.
6. Require that merge commit to remain reachable from the default branch.
7. Use that merge commit as `expected_state_sha`.

Zero or multiple qualifying commits is an escalation. Never guess or substitute
the current default-branch SHA.

## Attempt-aware issue projection

Desired label projections:

- `factory:ready`: safe dispatch or retry is prepared.
- `factory:needs-info`: explicit information is missing.
- `factory:wait`: human-only, policy, or exhausted outcome.
- `factory:pr-open`: one current Factory PR exists.
- `factory:done`: trusted merged evidence exists.

All label writes go through one serialized reducer:

1. Observe all current issues, PRs, runs, intent markers, terminal artifacts,
   and reservation epoch.
2. Identify the latest trusted generation.
3. Ignore close or comment events from older generations.
4. Compute one normalized desired label set.
5. Apply changes.
6. Re-read and verify convergence before dispatch.

The pull-request close handler must not add `factory:wait` when a newer intent,
worker run, Factory run, or PR already exists.

## Liveness and staleness

Suggested stage thresholds:

- Reserved: worker must appear within 20 minutes.
- Worker: terminal failure must be handled within 5 minutes after its
  15-minute timeout.
- Factory: each job must stay within its declared timeout plus a 5-minute
  allowance.
- Factory PR: pending checks/review are live; an unchanged draft beyond its
  semantic TTL is stale.
- Merged PR: reconciliation is stale after two Scheduler periods.
- State PR: stale after its timeout plus 5 minutes.

Time alone never releases a lock. The controller first fences the old epoch and
proves the old worker can no longer publish.

Whole-DAG deadlock:

```text
unfinished tasks > 0
and computed frontier is empty
and no trusted live activity exists
```

This condition must fail the Scheduler cycle and alert. It must not end as a
successful "No tasks to dispatch" no-op.

## Retry budgets

- Worker infrastructure: initial attempt plus two retries.
- Factory infrastructure: initial attempt plus two retries.
- Semantic feedback: two repair cycles.
- Scheduler state PR: two retries.
- Base drift restarts: two.
- Stale PR automatic closure: once per Factory attempt.
- Same unchanged root cause: stop after three observed attempts.

Budgets persist in trusted state/ledger data and do not reset when workflows
rerun.

Never auto-retry:

- definitive authentication, authorization, quota, or entitlement denial
- branch protection or App permission drift
- attestation or digest mismatch
- duplicate issue, active run, or Factory PR
- protected control-path modification
- ambiguous Scheduler state merge
- human-only semantic classification

## Resource fencing

Each reservation has a retry epoch and lease heartbeat.

Before replacement:

1. Mark the current epoch terminal or fenced in an attested state transition.
2. Preserve resource locks.
3. Prove the old worker/Factory cannot publish under the new epoch.
4. Start the replacement using the same task and durable issue.

Publication verifies the epoch is still current. A stale worker may upload
evidence but cannot create or update the canonical PR.

## Observability

Each cycle records:

- state SHA and age
- manifest and workflow digests
- task counts by state
- frontier and available capacity
- active and stale-active counts
- held resources and hold ages
- open Scheduler state PR
- per active task: token, epoch, issue, worker/Factory run, current PR, latest
  trusted milestone, retry counts, liveness, and next action
- completion-reconciliation lag
- label projection divergence
- duplicate marker/run/PR violations
- attestation rejection reason

Alerts:

- unfinished work with empty frontier and no live activity
- active reservation without issue/run/PR evidence
- merged PR unreconciled for two Scheduler periods
- stale resource lock
- duplicate identity/effect
- missing or mismatched attestation
- close-hook projection conflict lasting more than five minutes
- more than 20 percent terminal failures in the latest 20 runs

Reports are change-only. An unchanged failure is not progress.

## Escalation

Stop mutation immediately for:

- duplicate canonical issues or active Factory PRs
- missing or ambiguous reservation state attestation
- author, repository, branch, digest, or workflow mismatch
- definitive permission, quota, or entitlement denial
- control-plane policy drift
- required workflow-file change by a Factory candidate

Escalate after budget exhaustion for repeated infrastructure failures, semantic
repairs, state PR failures, base drift, or an unchanged root cause.

The monitor stops only when:

- all selected dispatchable tasks are `completed`
- every remaining task has a definitive human-only blocker
- or the operator asks it to stop

## Controller pseudocode

```text
on relevant event or heartbeat:
    config, manifest, state = load_and_validate_control_plane()
    inventory = collect_runs_prs_issues_checks_artifacts()
    verify_live_protections_and_app_permissions()

    if open_scheduler_state_pr:
        validate_and_shepherd_state_pr()
        return

    evidence = collect_trusted_completion_and_terminal_evidence()
    if evidence_requires_state_transition:
        trigger_scheduler_reconciliation()
        return

    for task in active_reservations:
        reservation = require_complete_unique_reservation(task)
        issue = require_zero_or_one_issue_for_token(reservation.token)
        state_sha = resolve_unique_scheduler_reservation_merge(reservation)
        activity = classify_latest_trusted_activity(task, issue, inventory)

        if activity.merged_pr:
            trigger_scheduler_reconciliation()
        else if activity.open_attested_pr:
            shepherd_checks_semantics_and_merge(activity)
        else if activity.live_worker_or_factory:
            continue
        else if activity.retryable_terminal and budget_remaining:
            fence_old_epoch_if_required()
            normalize_issue_projection_after_event_quiescence()
            redispatch_same_issue_and_reservation(state_sha)
        else if activity.closed_unmerged_pr:
            process_attested_findings_within_semantic_budget()
        else if activity.no_live_attempt:
            require_all_prior_intents_terminated()
            normalize_and_redispatch(state_sha)
        else:
            park_and_escalate(activity)

    latest_state = reload_state()
    frontier = compute_frontier(latest_state, manifest)

    if frontier and capacity:
        trigger_scheduler_reservation()
    else if unfinished(latest_state) and no_trusted_live_activity():
        fail_cycle_and_alert_empty_frontier_deadlock()

    emit_change_only_cycle_report()
```

## Implementation order

1. Add empty-frontier deadlock detection.
2. Treat labels as projections and add one attempt-aware reducer.
3. Extract exact reservation-attestation resolution into a reusable controller.
4. Ingest and classify trusted worker/Factory terminal evidence.
5. Add persistent retry epochs, budgets, leases, and fencing.
6. Add idempotent same-issue worker/Factory recovery.
7. Integrate bounded semantic repair and finding artifacts.
8. Add state-age, reconciliation-lag, and resource-lock metrics.
9. Add event-driven wakes plus heartbeat.
10. Run a synthetic 1,000-task fault-injection soak test.

## Required proof

Fault tests must cover:

- stale worker and Factory run
- close/open/label race
- duplicate issue, intent, run, and PR
- wrong or missing Scheduler attestation
- stale base
- state PR interruption
- merge without reconciliation
- resource lock starvation and stale-worker publication
- semantic repair pass and exhaustion
- authentication denial and policy drift
- scheduler concurrency cancellation
- repeated controller events and process restarts

Every test must prove convergence to one canonical issue, one active lineage,
one final PR, and one trusted state transition without permission escalation or
merge-policy bypass.
