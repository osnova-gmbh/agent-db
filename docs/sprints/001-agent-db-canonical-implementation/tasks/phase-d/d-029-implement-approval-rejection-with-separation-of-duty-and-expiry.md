---
id: D-029
phase: D
stage: 5
executionPhase: D
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - C-019
  - D-028
unlocks:
  - D-030
  - D-042
  - D-055
  - D-064
  - D-067
  - D-API-003
  - D-CMD-004
  - D-CMD-005
  - D-CMD-006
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

# D-029: Implement approval/rejection with separation of duty and expiry

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.3 External action intent, dispatch, reconciliation, and compensation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-028`](d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md), [`C-019`](../phase-c/c-019-implement-record-decision-and-supersession.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-030`](d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md), [`D-042`](d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md), [`D-055`](d-055-test-every-action-safety-scenario-intent-first-duplicate-effect-approval.md), [`D-API-003`](d-api-003-implement-http-resource-v1-actions.md), [`D-CMD-004`](d-cmd-004-implement-database-command-approve-action.md), [`D-CMD-005`](d-cmd-005-implement-database-command-reject-action.md), [`D-CMD-006`](d-cmd-006-implement-database-command-begin-action-attempt.md), [`D-FR-031`](d-fr-031-trace-and-prove-fr-031-persist-external-action-intent-before-provider-di.md), [`D-QA-010`](d-qa-010-verify-no-provider-call-occurs-before-committed-intent.md), [`D-QA-011`](d-qa-011-verify-two-principals-cannot-prepare-the-same-provider-account-operation.md), [`D-QA-012`](d-qa-012-verify-approval-and-separation-of-duty-block-dispatch.md), [`D-QA-013`](d-qa-013-verify-timeout-after-possible-dispatch-becomes-unknown.md), [`D-QA-014`](d-qa-014-verify-non-idempotent-retry-is-blocked-until-reconciliation.md), [`D-QA-015`](d-qa-015-verify-a-not-applied-reconciliation-may-authorize-one-new-fenced-attempt.md), [`D-QA-016`](d-qa-016-verify-a-stale-action-attempt-token-cannot-record-provider-result-or-rec.md), [`D-QA-017`](d-qa-017-verify-provider-operation-intent-action-and-attempt-action-mismatches-ar.md), [`D-QA-018`](d-qa-018-verify-provider-callbacks-resolve-exactly-one-uniquely-constrained-provi.md), [`D-QA-019`](d-qa-019-verify-a-delayed-provider-callback-racing-a-current-reconciliation-attem.md), [`D-QA-020`](d-qa-020-verify-case-cancellation-never-labels-a-possibly-dispatched-effect-cance.md), [`D-QA-021`](d-qa-021-verify-expired-human-approval-never-transitions-an-action-case-as-approv.md), [`D-QA-022`](d-qa-022-verify-compensation-is-a-new-authorized-action-with-its-own-evidence.md), [`D-QA-023`](d-qa-023-verify-at-most-one-nonterminal-compensation-targets-an-original-action-a.md)  
**Canonical source:** `§§17.1–17.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement approval/rejection with separation of duty and expiry. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1707: ### 17.1 Action identity
> L1708:
> L1709: An action is a first-class control object representing one intended external
> L1710: effect. `actions` is the mutable lifecycle projection and contains:
> L1711:
> L1712: - ID, tenant, case, task, and subject objects;
> L1713: - namespaced action type and risk class;
> L1714: - immutable intent ID;
> L1715: - status and current action-attempt ID;
> L1716: - exact state-machine version;
> L1717: - optional `compensates_action_id` linking a separately authorized new action;
> L1718: - prepared-by principal/attempt/execution;
> L1719: - version and timestamps.
> L1720:
> L1721: `action_intents` is one immutable record per action and contains:
> L1722:
> L1723: - exact tool version, provider operation, credential/account binding, and action
> L1724: type;
> L1725: - schema-validated intent artifact and canonical hash;
> L1726: - preallocated provider/client request key and idempotency key;
> L1727: - required capability, policy, approval, and separation-of-duty references;
> L1728: - reconciliation, timeout, and compensation policy;
> L1729: - preparer attribution and creation event.
> L1730:
> L1731: Runtime roles cannot update action intent fields. Changing intent creates a new
> L1732: action.
> L1733:
> L1734: `(tenant_id, provider, credential_account_id, provider_operation,
L1735: idempotency_key)` is unique. This scope deduplicates the external effect across
> L1736: different principals and executions, not merely across API retries by one
> L1737: principal.
> L1738:
> L1739: `action_provider_operations` binds the external effect identity to the action,
> L1740: not to one transient attempt:
> L1741:
> L1742: - ID, tenant, action and immutable intent;
> L1743: - provider, credential/account binding, operation, and preallocated
> L1744: request/idempotency key;
> L1745: - nullable provider-issued operation ID, set at most once;
> L1746: - current observed provider state, version, and reconciliation timestamps.
> L1747:
> L1748: Exactly one provider operation exists per action; retries and reconciliation
> L1749: reuse it, while compensation is a new action. A tenant/action/intent-preserving
> L1750: composite foreign key requires the operation to reference that action's
> L1751: immutable intent. Provider, account, operation, request key, and idempotency key
> L1752: are covered by the same composite key, so duplicated columns cannot disagree
> L1753: with the intent.
> L1754:
> L1755: The preallocated identity tuple and every non-null provider-issued identity are
> L1756: unique in their provider/account scope. Dispatch, callback, and reconciliation
> L1757: attempts reference this operation many-to-one.
> L1758:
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

## Scope

### In scope

- Implement approval/rejection with separation of duty and expiry.
- The focused validation needed to prove: Preparer cannot self-approve when policy forbids it; expired approval never authorizes dispatch.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§17.1–17.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Preparer cannot self-approve when policy forbids it; expired approval never authorizes dispatch.
4. Implement only this behavior: Implement approval/rejection with separation of duty and expiry.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Preparer cannot self-approve when policy forbids it; expired approval never authorizes dispatch.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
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
