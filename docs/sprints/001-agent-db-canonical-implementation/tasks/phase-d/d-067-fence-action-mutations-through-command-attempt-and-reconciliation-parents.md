---
id: D-067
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
  - D-023
  - D-024
  - D-025
  - D-026
  - D-027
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
  - D-CMD-003
  - D-CMD-006
  - D-CMD-007
  - D-CMD-008
  - D-CMD-009
  - D-CMD-010
  - D-CMD-011
  - D-CMD-012
unlocks:
  - D-064
  - D-CMD-004
  - D-CMD-005
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-067: Fence action mutations through command, attempt, and reconciliation parents

**Phase:** D — Safe effects, context, and evidence
**Track:** Safe external actions
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** [`D-023`](d-023-create-object-backed-actions-with-subject-scope-risk-intent-lifecycle-cu.md), [`D-024`](d-024-create-immutable-one-per-action-action-intents.md), [`D-025`](d-025-enforce-provider-account-operation-idempotency-effect-uniqueness-across.md), [`D-026`](d-026-create-one-action-provider-operations-row-per-action-with-stable-preallo.md), [`D-027`](d-027-create-fenced-action-attempts-for-dispatch-and-reconciliation.md), [`D-028`](d-028-implement-prepare-action-with-capability-risk-policy-state-input-intent.md), [`D-029`](d-029-implement-approval-rejection-with-separation-of-duty-and-expiry.md), [`D-030`](d-030-implement-begin-action-attempt-with-full-revalidation-fenced-token-curre.md), [`D-031`](d-031-implement-provider-dispatch-through-exact-tool-account-binding-and-artif.md), [`D-032`](d-032-implement-record-action-result-for-success-and-proved-failure.md), [`D-033`](d-033-implement-mark-action-unknown-after-possible-dispatch.md), [`D-034`](d-034-implement-begin-action-reconciliation-with-its-own-fenced-attempt.md), [`D-035`](d-035-implement-reconcile-action-for-applied-success-applied-failure-not-appli.md), [`D-036`](d-036-implement-retry-after-proved-not-applied-using-a-new-attempt-and-the-sam.md), [`D-037`](d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md), [`D-038`](d-038-implement-deterministic-callback-versus-reconciliation-precedence.md), [`D-039`](d-039-implement-cancel-action-for-pre-dispatch-states-only.md), [`D-040`](d-040-implement-prepare-compensation-as-a-separately-authorized-new-action.md), [`D-041`](d-041-implement-compensation-supersession-and-original-action-projection-trans.md), [`D-CMD-003`](d-cmd-003-implement-database-command-prepare-action.md), [`D-CMD-006`](d-cmd-006-implement-database-command-begin-action-attempt.md), [`D-CMD-007`](d-cmd-007-implement-database-command-record-action-result.md), [`D-CMD-008`](d-cmd-008-implement-database-command-mark-action-unknown.md), [`D-CMD-009`](d-cmd-009-implement-database-command-begin-action-reconciliation.md), [`D-CMD-010`](d-cmd-010-implement-database-command-reconcile-action.md), [`D-CMD-011`](d-cmd-011-implement-database-command-cancel-action.md), [`D-CMD-012`](d-cmd-012-implement-database-command-prepare-compensation.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-CMD-004`, `D-CMD-005`, `D-055`, `D-064`
**Canonical source:** AgentDb Canonical Specification 1.1, §§17, 23.7, 33.6–33.7, and 34 Stage 5

## Objective

Materialize the Phase C `C-041` action-mutation split in Stage 5. Route every action lifecycle
mutation through its public database command and preserve the current attempt, provider-operation,
approval, and reconciliation parents.

## Required behavior

- Approval and rejection use the `D-029` implementation and enforce capability, state, expiry, and
  separation of duty at mutation time.
- Dispatch/result/unknown mutations require the current fenced action attempt and stable provider
  operation; reconciliation mutations require the current separately fenced reconciliation attempt.
- Cancellation and compensation preserve their command parents and may not collapse unknown or
  possibly-dispatched effects into a false terminal result.
- All transitions append canonical evidence through the unified event path in canonical lock order.
- HTTP resources remain adapters over these command implementations and are never mutation parents.

## Acceptance criteria

- Direct table mutation and stale attempt/reconciliation tokens fail under every runtime role.
- `D-CMD-004` and `D-CMD-005` depend on the action approval/rejection implementation represented by
  `D-029` and this integration ticket, rather than only on an HTTP parent.
- Command, attempt, callback, and reconciliation race tests prove one legal transition and immutable
  evidence for every rejected contender.

## Predecessor handoff

This ticket is the required Phase D target for the action-mutation responsibility split recorded by
001V-C from `C-041`; `C-041` retains Stage 3 coordination semantics and this mandatory Stage 5 leaf
owns action-specific mutation integration.
