---
id: D-028
phase: D
stage: 5
executionPhase: D
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - C-032
  - D-023
  - D-024
  - D-025
  - D-026
  - D-027
unlocks:
  - D-029
  - D-039
  - D-040
  - D-042
  - D-055
  - D-064
  - D-067
  - D-API-003
  - D-CMD-011
  - D-CMD-012
  - D-QA-010
  - D-QA-011
  - D-QA-012
  - D-QA-013
  - D-QA-014
  - D-QA-015
  - D-QA-016
  - D-QA-017
  - D-QA-018
  - D-QA-019
  - D-QA-020
  - D-QA-021
  - D-QA-022
  - D-QA-023
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-028: Implement `prepare_action` with capability, risk, policy, state, input, intent, operation, and event atomicity

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.3 External action intent, dispatch, reconciliation, and compensation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-032`](../phase-c/c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md), [`D-023`](d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md), [`D-024`](d-024-create-immutable-one-per-action-action-intents.md), [`D-025`](d-025-enforce-provider-account-operation-idempotency-effect-uniqueness-across.md), [`D-026`](d-026-create-one-action-provider-operations-row-per-action-with-stable-preallo.md), [`D-027`](d-027-create-fenced-action-attempts-for-dispatch-and-reconciliation.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-029`](d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md), [`D-039`](d-039-implement-cancel-action-for-pre-dispatch-states-only.md), [`D-040`](d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md), [`D-042`](d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md), [`D-055`](d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md), [`D-API-003`](d-api-003-implement-http-resource-v1-actions.md), [`D-CMD-004`](d-cmd-004-implement-database-command-approve-action.md), [`D-CMD-005`](d-cmd-005-implement-database-command-reject-action.md), [`D-CMD-011`](d-cmd-011-implement-database-command-cancel-action.md), [`D-CMD-012`](d-cmd-012-implement-database-command-prepare-compensation.md), [`D-QA-010`](d-qa-010-verify-no-provider-call-occurs-before-committed-intent.md), [`D-QA-011`](d-qa-011-verify-two-principals-cannot-prepare-the-same-provider-account-operation.md), [`D-QA-012`](d-qa-012-verify-approval-and-separation-of-duty-block-dispatch.md), [`D-QA-013`](d-qa-013-verify-timeout-after-possible-dispatch-becomes-unknown.md), [`D-QA-014`](d-qa-014-verify-non-idempotent-retry-is-blocked-until-reconciliation.md), [`D-QA-015`](d-qa-015-verify-a-not-applied-reconciliation-may-authorize-one-new-fenced-attempt.md), [`D-QA-016`](d-qa-016-verify-a-stale-action-attempt-token-cannot-record-provider-result-or-rec.md), [`D-QA-017`](d-qa-017-verify-provider-operation-intent-action-and-attempt-action-mismatches-ar.md), [`D-QA-018`](d-qa-018-verify-provider-callbacks-resolve-exactly-one-uniquely-constrained-provi.md), [`D-QA-019`](d-qa-019-verify-a-delayed-provider-callback-racing-a-current-reconciliation-attem.md), [`D-QA-020`](d-qa-020-verify-case-cancellation-never-labels-a-possibly-dispatched-effect-cance.md), [`D-QA-021`](d-qa-021-verify-expired-human-approval-never-transitions-an-action-case-as-approv.md), [`D-QA-022`](d-qa-022-verify-compensation-is-a-new-authorized-action-with-its-own-evidence.md), [`D-QA-023`](d-qa-023-verify-at-most-one-nonterminal-compensation-targets-an-original-action-a.md)  
**Canonical source:** `§§17.3, 23.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement `prepare_action` with capability, risk, policy, state, input, intent, operation, and event atomicity. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1788: ### 17.3 Intent-before-effect protocol
> L1789:
> L1790: 1. Validate capability, risk, policy, state, and input.
> L1791: 2. Persist immutable action intent and idempotency key.
> L1792: 3. Obtain required approval.
> L1793: 4. Revalidate current capability, tool grant, credential/account binding,
> L1794: policy, approval, and subject state.
> L1795: 5. Create a fenced `action_attempt`, set the current-attempt pointer, and mark
> L1796: `dispatching`.
> L1797: 6. Commit before the provider call.
> L1798: 7. Perform the external call.
> L1799: 8. Record provider request/response evidence and result.
> L1800: 9. On timeout after possible dispatch, mark `unknown`.
> L1801: 10. Begin a separately fenced reconciliation attempt, transition to
> L1802: `reconciliation_required`, and inspect provider state.
> L1803: 11. Reconcile provider state before retrying a non-idempotent effect. Only a
> L1804: `not_applied` result plus current retry authorization returns the same action
> L1805: to `approved`; the next dispatch creates a new fenced attempt and reuses the
> L1806: same provider-operation/idempotency identity.
> L1807: 12. Compensate only through a separately authorized action.
> L1808:
> L1809: `action_attempts` records:
> L1810:
> L1811: - tenant, action, unique attempt number, kind (`dispatch` or `reconcile`);
> L1812: - claimant, origin work attempt/execution, hashed one-time action token, and
> L1813: fencing generation;
> L1814: - dispatch deadline and lease expiry;
> L1815: - `action_provider_operation_id`;
> L1816: - request/response artifact hashes, dispatch/response times, status, error, and
> L1817: reconciliation evidence;
> L1818: - for reconcile attempts, outcome: `applied_succeeded`, `applied_failed`,
> L1819: `not_applied`, or `still_ambiguous`.
> L1820:
> L1821: Unique: `(tenant_id, action_id, attempt_no)`.
> L1822: A composite foreign key on
> L1823: `(tenant_id, action_id, action_provider_operation_id)` requires every attempt's
> L1824: provider operation to belong to the same action.
> L1825:
> L1826: Every result, failure, `unknown`, and reconciliation command requires the current
> L1827: action-attempt token and rechecks the action's current-attempt pointer when the
> L1828: caller is a worker or reconciler.
> L1829:
> L1830: A signed provider callback enters through the inbox service and resolves exactly
> L1831: one `action_provider_operations` row. The handler deduplicates the callback,
> L1832: locks the provider operation and action, appends immutable evidence, and applies
> L1833: deterministic result precedence against whatever attempt is currently active.
> L1834: A delayed callback from the dispatch may settle an action while a reconciliation
> L1835: attempt is current; that attempt is atomically marked superseded/completed by
> L1836: external evidence. Matching callbacks after terminal settlement are recorded as
> L1837: duplicates; conflicting callbacks create attention and cannot silently rewrite
> L1838: the result. The callback uses its own service authority and does not fabricate
> L1839: an attempt token.
> L1840:
> L1841: `cancel_action` may cancel or expire only an action that has not begun provider
> L1842: dispatch. Case cancellation atomically cancels such actions. A `dispatching`
> L1843: action that receives cancellation cannot be declared cancelled: it becomes
> L1844: `unknown` unless provider evidence proves a terminal result, then follows
> L1845: reconciliation or an independently authorized provider-cancellation/
> L1846: compensation action.
> L1847:
> L1848: Compensation never mutates the original intent or reuses its provider operation.
> L1849: Only one nonterminal compensation action may target an original action; this is
> L1850: enforced by a partial unique constraint on `(tenant_id,
L1851: compensates_action_id)`. A terminal pre-dispatch compensation may be superseded
> L1852: by a new authorized compensation action with an explicit supersession link.
> L1853:
> L1854: Preparing or rejecting a compensation leaves the original `succeeded`.
> L1855: Beginning the linked compensation's provider dispatch atomically advances the
> L1856: original to `compensating`. Linked success advances it to `compensated`; a
> L1857: proved terminal dispatch failure advances it to `compensation_failed`; an
> L1858: ambiguous linked effect keeps it `compensating` and requires reconciliation.
> L1859: Cancellation/expiry before dispatch requires an explicit waiver decision or a
> L1860: superseding compensation and creates attention while the original remains
> L1861: `succeeded`. These projections advance only from accepted events about the
> L1862: linked compensation action.
> L1863:
> L1864: Neither PostgreSQL nor `pg-boss` makes arbitrary external effects exactly once.
> L1865: AgentDb provides durable intent, idempotency, ambiguity, reconciliation, and
> L1866: compensation.
> L1867:
> L2793: ### 23.7 Actions
> L2794:
> L2795: - `prepare_action`;
> L2796: - `approve_action`, `reject_action`;
> L2797: - `begin_action_attempt`;
> L2798: - `record_action_result`;
> L2799: - `mark_action_unknown`;
> L2800: - `begin_action_reconciliation`;
> L2801: - `reconcile_action`;
> L2802: - `cancel_action`;
> L2803: - `prepare_compensation`.
> L2804:
> L2805: `begin_action_reconciliation` is allowed only from `unknown` or an existing
> L2806: `reconciliation_required` state and returns its own action-attempt token.
> L2807: `reconcile_action` records the provider lookup outcome; it does not perform the
> L2808: lookup implicitly.
> L2809:

## Scope

### In scope

- Coordinate and verify: Implement `prepare_action` with capability, risk, policy, state, input, intent, operation, and event atomicity.
- The focused validation needed to prove: No provider call occurs and duplicate effect identity is rejected/deduplicated.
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

1. Read `§§17.3, 23.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Same-key replay and different-payload conflict.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] No provider call occurs and duplicate effect identity is rejected/deduplicated.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-CMD-003`](d-cmd-003-implement-database-command-prepare-action.md)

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
