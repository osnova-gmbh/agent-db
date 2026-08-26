---
id: D-055
phase: D
stage: 5
executionPhase: D
kind: coordination
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - D-028
  - D-029
  - D-030
  - D-031
  - D-032
  - D-033
  - D-034
  - D-035
  - D-036
  - D-037
  - D-038
  - D-039
  - D-040
  - D-041
  - D-042
  - D-043
unlocks:
  - D-064
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-055: Test every action safety scenario: intent-first, duplicate effect, approval, timeout, reconcile, stale token, callback race, cancellation, and compensation

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`D-028`](d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md), [`D-029`](d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md), [`D-030`](d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md), [`D-031`](d-031-implement-provider-dispatch-through-exact-tool-account-binding-and-artif.md), [`D-032`](d-032-implement-record-action-result-for-success-and-proved-failure.md), [`D-033`](d-033-implement-mark-action-unknown-after-possible-dispatch.md), [`D-034`](d-034-implement-begin-action-reconciliation-with-its-own-fenced-attempt.md), [`D-035`](d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md), [`D-036`](d-036-implement-retry-after-proved-not-applied-using-a-new-attempt-and-the-sam.md), [`D-037`](d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md), [`D-038`](d-038-implement-deterministic-callback-versus-reconciliation-precedence.md), [`D-039`](d-039-implement-cancel-action-for-pre-dispatch-states-only.md), [`D-040`](d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md), [`D-041`](d-041-implement-compensation-supersession-and-original-action-projection-trans.md), [`D-042`](d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md), [`D-043`](d-043-implement-opaque-credential-account-handles-and-secret-manager-integrati.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-064`](d-064-run-and-record-the-phase-d-gate.md)  
**Canonical source:** `§33.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Test every action safety scenario: intent-first, duplicate effect, approval, timeout, reconcile, stale token, callback race, cancellation, and compensation. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3539: ### 33.6 Action tests
> L3540:
> L3541: - No provider call occurs before committed intent.
> L3542: - Two principals cannot prepare the same provider/account/operation/idempotency
> L3543: effect twice.
> L3544: - Approval and separation of duty block dispatch.
> L3545: - Timeout after possible dispatch becomes `unknown`.
> L3546: - Non-idempotent retry is blocked until reconciliation.
> L3547: - A `not_applied` reconciliation may authorize one new fenced attempt that
> L3548: reuses the same action/provider-operation/idempotency identity.
> L3549: - A stale action-attempt token cannot record provider result or reconciliation.
> L3550: - Provider operation/intent/action and attempt/action mismatches are rejected by
> L3551: composite constraints.
> L3552: - Provider callbacks resolve exactly one uniquely constrained provider
> L3553: operation/action.
> L3554: - A delayed provider callback racing a current reconciliation attempt converges
> L3555: under the action/provider-operation lock without losing evidence or accepting
> L3556: two outcomes.
> L3557: - Case cancellation never labels a possibly dispatched effect `cancelled`.
> L3558: - Expired human approval never transitions an action/case as approved.
> L3559: - Compensation is a new authorized action with its own evidence.
> L3560: - At most one nonterminal compensation targets an original action, and linked
> L3561: dispatch/success/failure/ambiguity drives the documented original projection.
> L3562:

## Scope

### In scope

- Coordinate and verify: Test every action safety scenario: intent-first, duplicate effect, approval, timeout, reconcile, stale token, callback race, cancellation, and compensation.
- The focused validation needed to prove: Every bullet in §33.6 has a deterministic integration test.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§33.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Every bullet in §33.6 has a deterministic integration test.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-QA-010`](d-qa-010-verify-no-provider-call-occurs-before-committed-intent.md)
- [`D-QA-011`](d-qa-011-verify-two-principals-cannot-prepare-the-same-provider-account-operation.md)
- [`D-QA-012`](d-qa-012-verify-approval-and-separation-of-duty-block-dispatch.md)
- [`D-QA-013`](d-qa-013-verify-timeout-after-possible-dispatch-becomes-unknown.md)
- [`D-QA-014`](d-qa-014-verify-non-idempotent-retry-is-blocked-until-reconciliation.md)
- [`D-QA-015`](d-qa-015-verify-a-not-applied-reconciliation-may-authorize-one-new-fenced-attempt.md)
- [`D-QA-016`](d-qa-016-verify-a-stale-action-attempt-token-cannot-record-provider-result-or-rec.md)
- [`D-QA-017`](d-qa-017-verify-provider-operation-intent-action-and-attempt-action-mismatches-ar.md)
- [`D-QA-018`](d-qa-018-verify-provider-callbacks-resolve-exactly-one-uniquely-constrained-provi.md)
- [`D-QA-019`](d-qa-019-verify-a-delayed-provider-callback-racing-a-current-reconciliation-attem.md)
- [`D-QA-020`](d-qa-020-verify-case-cancellation-never-labels-a-possibly-dispatched-effect-cance.md)
- [`D-QA-021`](d-qa-021-verify-expired-human-approval-never-transitions-an-action-case-as-approv.md)
- [`D-QA-022`](d-qa-022-verify-compensation-is-a-new-authorized-action-with-its-own-evidence.md)
- [`D-QA-023`](d-qa-023-verify-at-most-one-nonterminal-compensation-targets-an-original-action-a.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
- Before editing, claim the smallest owning migration/module/route/test files in the coordination system.
- Do not run in parallel with another ticket editing the same migration, generated contract source, state-machine definition, or golden fixture.
- Prefer adding a new focused migration/test file over editing a broad shared file.

## Validation and handoff

The implementing agent must leave:

1. exact files changed;
2. migration or contract identifiers added;
3. focused test commands and results;
4. lint/type-check commands and results;
5. generated-artifact drift result when applicable;
6. security/concurrency/idempotency cases exercised;
7. any remaining risk or explicitly blocked dependent ticket.

A handoff without executable evidence is incomplete.
