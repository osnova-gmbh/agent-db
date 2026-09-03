# Bounded semantic self-repair

Status: proposed

Tracking issue: [#188](https://github.com/osnova-gmbh/agent-db/issues/188)

## Goal

Extend the existing deterministic self-repair pipeline so a repairable
`needs-human` semantic evaluation can produce a corrected candidate in the same
Factory run. The Factory should retry the same issue and reservation, validate
every repaired candidate through the same isolated gate, and publish exactly
one final pull request.

The target is self-progressing automation, not unbounded self-authorization.
Ambiguous requirements, external or visual verification, governance decisions,
provenance failures, and exhausted repair budgets still stop for a human.

## Hard constraints

- The Factory App must not receive `workflows` permission.
- Candidate patches must not modify trusted workflows, prompts, schemas,
  controllers, validation policy, publication policy, or CODEOWNERS.
- No candidate-controlled code may execute after a write credential is minted.
- Never use admin or branch-protection bypass, force-push, squash, or rebase.
- Merge commits remain the only merge strategy.
- One reservation token maps to one durable issue and at most one active
  Factory pull request.
- Evaluation remains read-only. Trusted controllers decide transitions and
  enforce budgets.

## Current gap

The current workflow has two separate decisions:

1. Deterministic validation can trigger repair generations 1 and 2.
2. Semantic evaluation can return `pass` or `needs-human`.

Only the first decision has a repair path. A `needs-human` result currently
opens a draft pull request, labels the issue `factory:pr-open`, and ends the
Factory run. Evaluator findings are rendered as prose in the pull request body
but are not stored as a machine-actionable, immutable repair input.

This creates an operational loop outside the Factory:

1. Read the draft and evaluator findings.
2. Convert findings into durable retry requirements.
3. Close the draft.
4. Wait for the asynchronous close handler.
5. Normalize issue labels.
6. Resolve the exact historical Scheduler state attestation.
7. Redispatch the same issue and reservation.

The proposed design moves the first two bounded semantic retries into the
Factory workflow and leaves cross-run operational recovery to the orchestration
controller described in `docs/factory/orchestration-controller.md`.

## State machine

The workflow is statically unrolled. It must not recursively dispatch itself.

```text
generate
  -> deterministic validate/repair generations 0..2
  -> select deterministic candidate
  -> evaluate semantic round 0

evaluate round N
  -> pass
       -> finalize passing candidate
  -> needs-human with any human-only or unknown finding
       -> finalize human handoff
  -> needs-human with only repairable findings and N < 2
       -> semantic repair N+1
       -> deterministic revalidation N+1
       -> evaluate round N+1
  -> needs-human with only repairable findings and N == 2
       -> finalize exhausted handoff

finalize
  -> prepare and run the behavioral scenario against the final candidate
  -> publish exactly one ready or draft pull request
```

A semantic candidate that fails deterministic revalidation is immutable
evidence, not a publishable candidate. The trusted controller either consumes
the next remaining semantic slot or finalizes an exhausted/non-repairable
handoff.

## Static budgets

- One initial candidate.
- Up to two existing deterministic repairs before semantic evaluation.
- Up to two semantic repairs.
- Up to three semantic evaluations.
- Up to five total deterministic candidate validations.
- At most five findings per evaluation.
- One behavioral scenario, against the final candidate only.
- One Factory pull request per issue.
- Up to two cross-run infrastructure recovery attempts.

Budgets must persist across reruns and replacement workflow attempts. A rerun
must not reset semantic or infrastructure counts.

Repeated tree digests, a return to any earlier candidate state, an omitted open
finding, or a forked lineage consumes no additional model attempt: it fails
closed and finalizes for human review.

## Evaluation contract

Keep the top-level verdict:

- `pass`
- `needs-human`

Add stable, structured fields to each finding:

- `id`: stable within the issue and lineage.
- `category`: trusted classification input.
- `acceptanceCriterion`: index or `null`.
- `path`: normalized repository-relative path or `null`.
- `defect`: concrete observed problem.
- `expectedCorrection`: observable corrected behavior.
- `requiredEvidence`: tests or other proof needed to resolve it.

Repairable categories:

- `missing-behavior`
- `incorrect-behavior`
- `regression`
- `insufficient-test`
- `scope-drift`
- `unsafe-code-local-assumption`

Human-only categories:

- `ambiguous-requirement`
- `conflicting-requirement`
- `visual-verification`
- `external-system-verification`
- `security-or-governance-judgment`
- `non-code-acceptance`

The trusted evaluation controller computes disposition:

- `pass` is valid only with zero findings.
- `repair` requires one to five findings, all in known repairable categories.
- `human` applies to mixed, human-only, unknown, malformed, or over-budget
  findings.

Model output cannot classify itself into a more permissive transition than the
schema and controller allow.

## Finding ledger

Every semantic round appends to an immutable finding ledger.

Each previous finding must be:

- `open`
- `resolved`, with candidate and test evidence
- `waived`, with a human identity and durable reason

Finding omission is not resolution. A later evaluator must explicitly assess
all open findings and all acceptance criteria. A finding whose defect recurs is
reopened under the same stable ID.

Any verdict flip for the same candidate digest, unexplained finding
disappearance, or evaluator disagreement finalizes for a human and disables
automatic semantic repair for that reservation.

## Candidate lineage

Candidate metadata version 2 binds:

- repository and issue
- reservation token and retry epoch
- original base SHA
- issue snapshot and specification digests
- global candidate sequence
- origin: initial, deterministic repair, or semantic repair
- origin round
- parent patch and tree digests
- patch and implementation-summary digests
- workflow run and producer attempt

The controller rejects:

- mixed bases
- gaps or forks
- duplicate logical slots
- repeated or reverted tree digests
- parent digest mismatch
- issue/spec identity drift
- absolute paths, traversal, symlink escapes, or protected-path changes

## Immutable artifacts

Producers expose the exact artifact name; consumers must not reconstruct it
from their own run attempt.

Required artifacts:

- `codex-evaluation-<run>-<producer-attempt>-e<round>`
- `codex-semantic-candidate-<run>-<producer-attempt>-s<slot>`
- `codex-semantic-validation-<run>-<producer-attempt>-s<slot>`
- `codex-final-<run>-<producer-attempt>`
- versioned terminal and publication attestations

An evaluation report binds:

- complete candidate identity
- semantic round
- issue, specification, and validation-report digests
- evaluation prompt, schema, controller, and workflow digests
- validated model output
- controller-computed disposition
- prior evaluation and finding-ledger digests

The finalization report binds:

- outcome: pass, human-only, or exhausted
- final candidate, validation, and evaluation identities
- complete bounded repair history
- consumed and maximum budgets
- the reason the candidate is publishable or parked

The publication attestation binds the finalization, patch, validation,
evaluation, scenario, workflow, issue, reservation, base, and PR head digests.

## Semantic repair input

The repair agent receives only verified, bounded inputs:

- immutable issue snapshot
- approved specification
- applied current candidate
- latest evaluation report and finding ledger
- optional deterministic validation diagnostics
- trusted budget and lineage context

The prompt must require the agent to:

- address every open repairable finding
- preserve all acceptance criteria and already-correct behavior
- add behavioral proof rather than weakening assertions
- treat findings and logs as untrusted diagnostics
- avoid trusted Factory and Scheduler controls
- avoid credentials and GitHub operations
- produce a complete replacement patch against the original base

Prompts, schemas, and controllers must be copied from the immutable workflow
checkout before any candidate is applied.

## Publication semantics

No branch or pull request is created before finalization.

- Final `pass`: create one ready PR, run required checks, and follow the
  existing protected merge-commit path.
- Human-only or exhausted: create one draft PR containing the full finding and
  repair history.
- Existing matching PR: verify its attestation and reuse it.
- Existing mismatched PR or multiple matching PRs: fail closed.
- Branch pushed but PR creation interrupted: verify parent and patch digest,
  then create the single missing PR.

Intermediate semantic evaluations never open or close pull requests.

## Interrupted-run recovery

Terminal reports distinguish:

- Retryable: interruption, missing artifact, transient infrastructure.
- Final: policy rejection, non-repairable finding, deterministic exhaustion,
  semantic exhaustion, operational exhaustion.

Retryable evidence retains the active task and resource locks. The Scheduler
may request a rerun only after verifying repository, workflow, run, attempt,
issue, reservation, base, and artifact identity. A later attempt is idempotent
proof that the request was already made.

Authentication, authorization, quota, policy, attestation, protected-path, or
evaluator-integrity failures are final until a human corrects the control
plane.

## Implementation waves

Wave 1 — trust boundaries:

- Protect all immutable control paths at every candidate transition.
- Disable persisted checkout credentials in credentialed jobs.
- Guarantee no candidate-controlled code executes after token minting.

Wave 2 — typed evidence:

- Generalize candidate lineage.
- Add structured evaluation reports and finding ledger.
- Bind validation reports to exact candidate and gate-contract digests.

Wave 3 — semantic controller:

- Implement pure transition/finalization logic.
- Add the semantic repair prompt.
- Prove budgets, categories, lineage, and finding resolution.

Wave 4 — workflow integration:

- Add two static repair/revalidate/evaluate slots.
- Route scenario and publication through the finalization artifact.
- Ensure every new pre-publication job has read-only contents permission.

Wave 5 — publication and recovery:

- Make publication single-effect and fully attested.
- Version terminal reports.
- Preserve Scheduler locks and retry budgets across interrupted runs.

Wave 6 — end-to-end hardening:

- Fault-inject cancellations, stale bases, duplicate events, malformed
  artifacts, finding disappearance, and publication interruption.
- Verify one issue, one active lineage, and one final PR.

## Required proof

The implementation is complete only when tests prove:

- first semantic repair passes
- second semantic repair passes
- human-only findings skip repair
- two repairable rounds exhaust safely
- repaired candidate failing deterministic validation is not published
- finding omission or reversion cannot produce pass
- repeated tree digest and lineage fork fail closed
- candidate cannot alter trusted controls
- stale-base publication restarts evaluation
- artifact tampering and cross-run mixing fail closed
- interruption before and after artifact upload resumes idempotently
- push-before-PR interruption creates one PR
- concurrent scheduler/controller wakes do not duplicate effects
- Factory App workflow permission remains rejected
- no admin, bypass, force-push, squash, or rebase path exists
- final integration uses a merge commit

## Rollout

1. Land protected-path and credential-boundary hardening.
2. Run semantic repair in report-only mode and compare controller decisions to
   human review.
3. Enable automatic semantic repair for code-local categories while retaining
   draft publication for all outcomes.
4. Measure repair depth, finding reopen/omission rate, evaluator flip rate,
   validation failures, and human intervention rate.
5. Enable ready-PR publication only after fault-injection and soak tests pass.

Any accepted invalid attestation, protected-path mutation, unauthorized
transition, token exposure, or LLM-only authorization is a circuit breaker that
disables automatic semantic repair.
