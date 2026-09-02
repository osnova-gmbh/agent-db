# Proposal: `/fix` command for active Factory pull requests

Status: implemented

Related: `/approve` in `.github/workflows/codex-factory.yml`,
`docs/proposals/semantic-self-repair.md`

Implementation: `.github/workflows/factory-fix-command.yml`,
`.factory-scripts/factory-fix-*.mjs`

## Problem

`/approve` continues a parked specification. After a Factory pull request exists,
there is no matching command to send the same issue back into Factory with the
evaluator findings and CI failures as repair input.

A human who agrees with the draft findings currently has to close the PR, wait
for the close handler, relabel the issue, and hope a fresh run notices the
same gaps.

## Goal

Add `/fix` as the repair counterpart of `/approve`.

A collaborator comments `/fix` on the Factory issue or its current PR.
Factory retries the same issue and reservation, using the published evaluation
findings as the repair brief, and publishes one replacement candidate.

## Command

Same shape as `/approve`:

- First line of the comment is `/fix` or `/fix ` plus an optional note.
- Optional following lines are extra human constraints. They cannot override
  factory policy, weaken validation, or change trusted controls.
- Requires write access, the current `factory:pr-open` issue, and exactly one
  current Factory pull request for that reservation.
- Does not create a second issue, token, or parallel PR.

## Behavior

1. Verify the comment author, issue, reservation token, and single current
   Factory pull request.
2. Close that pull request without GitHub "update branch". The attested head SHA must
   stay immutable.
3. Keep the same durable issue and reservation. Do not redispatch a new token.
4. Start a Factory repair from the last published evaluation findings. If
   semantic self-repair is not landed yet, treat `/fix` as a same-issue rerun
   whose specification/repair input includes those findings plus the optional
   note.
5. Deterministic validate, then evaluate again.
6. `pass` opens or replaces with one ready PR. `needs-human` or exhaustion
   leaves one draft.

The command records a Factory-App-authored authorization marker before closing
the source pull request. The replacement run revalidates the live collaborator,
canonical issue, active Scheduler reservation, historical Factory attestation,
and bounded source-finding IDs. Modern Factory runs bind the exact evaluation
artifact producer attempt in their attestation. Legacy drafts bind a bounded
snapshot of the published evaluation and source head at authorization time,
then undergo the same independent specification evaluation as modern repairs.
The old draft is repair-only quarantine evidence: PR validation and Scheduler
completion collection reject it after supersession. The repository's immutable
pull-request timeline also makes any closed-and-reopened Factory source
ineligible, so deleting a repair marker cannot restore merge authority.

Until semantic self-repair exists, `/fix` is the human trigger that starts the
repair. After it exists, in-run repair happens automatically and `/fix` remains
the cross-run trigger when a pull request already exists.

## Non-goals

- `/fix` does not approve, undraft, or merge.
- `/fix` does not complete a task. Completion still requires trusted merge
  evidence and a Scheduler `completed` transition.
- `/fix` does not run on red CI as a bypass. The repair candidate must pass
  the same isolated validation gate.
- Comments, labels, or `/approve` stay insufficient as completion evidence.

## Acceptance

- `/fix` on a current Factory pull request, including one with red CI, starts one same-issue
  Factory repair and does not open a second issue.
- `/fix` without write access, without `factory:pr-open`, or with two matching
  PRs is rejected and does not mutate state.
- A passing repair follows the existing ready-PR merge path.
- A second `needs-human` result stays a single draft.
