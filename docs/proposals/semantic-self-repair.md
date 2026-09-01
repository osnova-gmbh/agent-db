# Proposal: bounded semantic self-repair

Status: proposal

Related: `docs/factory/semantic-self-repair-plan.md`,
[#188](https://github.com/osnova-gmbh/agent-db/issues/188)

## Problem

Factory already has two decisions:

1. Deterministic validation can repair generations 1 and 2.
2. Semantic evaluation can return `pass` or `needs-human`.

Only the first has a repair path. A `needs-human` result opens a draft pull
request, labels the issue `factory:pr-open`, and ends the run. Evaluator
findings stay as PR prose. They are not a machine-actionable repair input.

That is why recent drafts (#193, #194, #195, #203, #204) parked after
evaluation even when the findings were ordinary missing behavior or weak tests.

## Goal

When evaluation returns `needs-human` with only repairable findings, the same
Factory run should repair, revalidate, and re-evaluate the same issue and
reservation. Publish exactly one final pull request.

Ambiguous requirements, visual or external verification, governance, provenance
failures, and exhausted budgets still stop for a human.

## Current vs proposed

```text
today
  generate -> deterministic repair 0..2 -> evaluate once
    -> pass: ready PR and auto-merge
    -> needs-human: draft PR and stop

proposed
  generate -> deterministic repair 0..2 -> evaluate round N
    -> pass: finalize passing candidate
    -> needs-human + any human-only/unknown finding: draft handoff
    -> needs-human + only repairable findings and N < 2: semantic repair
    -> needs-human + only repairable findings and N == 2: exhausted draft
```

## Hard constraints

- Factory App must not receive `workflows` permission.
- Candidates must not modify trusted workflows, prompts, schemas, controllers,
  validation or publication policy, or CODEOWNERS.
- No candidate-controlled code after a write credential is minted.
- No admin bypass, force-push, squash, or rebase. Merge commits only.
- One reservation token maps to one durable issue and at most one active
  Factory PR.
- Evaluation stays read-only. Trusted controllers decide transitions.

## Evaluation contract

Keep the top-level verdict: `pass` | `needs-human`.

Add structured finding fields: `id`, `category`, `acceptanceCriterion`, `path`,
`defect`, `expectedCorrection`, `requiredEvidence`.

Repairable categories: `missing-behavior`, `incorrect-behavior`, `regression`,
`insufficient-test`, `scope-drift`, `unsafe-code-local-assumption`.

Human-only categories: `ambiguous-requirement`, `conflicting-requirement`,
`visual-verification`, `external-system-verification`,
`security-or-governance-judgment`, `non-code-acceptance`.

Controller disposition:

- `pass` only with zero findings
- `repair` when every finding is a known repairable category
- `human` for mixed, human-only, unknown, malformed, or over-budget findings

The model cannot classify itself into a more permissive transition.

## Budgets

- Up to two deterministic repairs before the first semantic evaluation
- Up to two semantic repairs and three semantic evaluations
- At most five findings per evaluation
- One Factory PR per issue
- Budgets persist across reruns; a rerun must not reset counts
- Repeated tree digests, omitted open findings, or a forked lineage fail closed

## Publication

No branch or PR before finalization.

- Final `pass`: one ready PR, required checks, existing merge-commit path
- Human-only or exhausted: one draft with the finding and repair history
- Existing matching PR: reuse after attestation check
- Duplicate or mismatched PRs: fail closed

## Out of scope

- Human slash-command retry. That is
  `docs/proposals/factory-fix-command.md`.
- Orchestration-controller recovery across runs. That remains
  `docs/factory/orchestration-controller.md`.

## Acceptance

The proposal is implemented only when the proofs in
`docs/factory/semantic-self-repair-plan.md` hold, including: first and second
semantic repair, human-only skip, exhaustion, finding omission cannot pass,
lineage fork fails closed, and Factory App workflow permission stays rejected.
