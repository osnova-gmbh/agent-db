---
id: B-CMD-038
phase: B
stage: 2
executionPhase: B
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-085
  - B-086
  - B-087
  - B-DB-027
unlocks:
  - B-034
  - B-037
  - B-083
  - B-088
  - B-106
  - B-API-009
parent: B-088
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-CMD-038: Implement reservation and model-call budget commands

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.7, 12.3, 20.5-20.6, 21.2, 21.5, 23.3, 23.7, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)

## Objective

Implement the database command/query boundary for independent usage, occupancy, and model-call reservations.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 5: Independent usage, occupancy, and model-call reservations.
- `usage_reservations`, `active_run_reservations`, and `model_call_budget_reservations` use separate ledgers and status lifecycles; releasing usage never releases occupancy and neither implies model budget release.
- Admission locks immutable entitlement/quota, usage-window, budget, and occupancy buckets in global stable order; concurrent API replicas cannot over-admit, exceed pinned limits, or make a bucket negative.
- Every provider dispatch has a prior immutable `model_call_intent` and sufficient current token/cost reservation pinned to provider/model/pricing/exchange-rate provenance. Settlement commits actual usage on failed/cancelled calls and releases only unused commitment.

## Owned artifacts

- `packages/db-core/migrations/phase-b/038_reservation_commands.sql`
- `packages/application/src/commands/reservations.ts`
- `packages/database/src/api/reservations.ts`
- separate typed usage-window, active-run occupancy, and model-call intent/budget command surfaces
- `tests/stage2/reservations.commands.test.ts`

## Implementation requirements

1. Define separate versioned typed commands for the usage-window ledger: `reserve_usage_window`, `commit_usage_reservation`, `release_usage_reservation`, `expire_usage_reservation`, and `reconcile_usage_reservation`.
2. Define separate versioned typed commands for the active-run occupancy ledger: `reserve_active_run`, `commit_active_run_reservation`, `release_active_run_reservation`, `expire_active_run_reservation`, and `reconcile_active_run_reservation`.
3. Define the independent model-call intent/budget commands `create_model_call_intent`, `reserve_model_call_budget`, `settle_model_call_budget`, and `release_model_call_budget`; an intent is immutable and is the budget idempotency boundary.
4. Bind every typed command to trusted request/attempt context through the API request-unit-of-work adapter, lock only its typed reservation and bucket in Section 21.2 order, and emit its own evidence/events without transitioning another ledger.
5. Return stable typed conflicts for cross-ledger IDs, changed commitments, stale/expired states, mismatched run/intent/provenance, and insufficient limits. Never call a network provider while database locks are held.
6. Test every typed command and UoW method directly through the least-privileged command role without an HTTP router or provider dispatcher.

## Required test cases

- [ ] Invoke each of the five usage-window commands independently and assert only the usage reservation, usage bucket, evidence, and typed result change.
- [ ] Invoke each of the five active-run commands independently and assert only the occupancy reservation, occupancy bucket, evidence, and typed result change.
- [ ] Invoke `create_model_call_intent`, `reserve_model_call_budget`, `settle_model_call_budget`, and `release_model_call_budget` independently; retries reuse the immutable intent and changed token/cost/pricing commitments conflict.
- [ ] Passing a usage reservation ID to an occupancy/model command, an occupancy ID to a usage/model command, or a model-budget ID to a usage/occupancy command fails before any row, bucket, evidence, or event changes.
- [ ] Concurrent reserve/commit/release/expire/reconcile calls at exact quota, occupancy, token, and cost limits serialize without over-admission, underflow, cross-ledger settlement, or deadlock.
- [ ] Missing, expired, insufficient, mismatched, caller-priced, wrong-run, and wrong-intent inputs return stable errors, and failed/cancelled model-call settlement records actual usage while releasing only unused commitment.

## Acceptance criteria

- [ ] The named SQL, typed command module, database UoW adapter, and command test exist and expose all fourteen commands by the exact names above.
- [ ] `reservations.commands.test.ts` invokes every typed command/UoW method and fails when one ledger can commit, release, expire, reconcile, or settle another ledger.
- [ ] Each lifecycle remains independently idempotent and mutation-sensitive under concurrency and changed commitments.
- [ ] No HTTP routing, concrete pricing/provider adapter, provider dispatch, or provider table shape is owned here.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/reservations.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-038 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-038 typecheck failed.' }
```

## Handoff

Record exact SQL/typed-command/UoW files and signatures, per-command results, cross-ledger mutation cases, race/idempotency evidence, least-privileged role, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
