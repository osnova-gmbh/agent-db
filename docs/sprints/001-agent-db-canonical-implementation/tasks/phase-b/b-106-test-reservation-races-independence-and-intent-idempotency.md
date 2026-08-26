---
id: B-106
phase: B
stage: 2
executionPhase: B
kind: implementation-test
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
  - B-097
  - B-API-009
  - B-CMD-038
  - B-DB-027
unlocks:
  - B-083
  - B-088
parent: B-088
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-106: Test reservation races, independence, and intent idempotency

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md), [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.7, 12.3, 20.5-20.6, 21.2, 21.5, 23.3, 23.7, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)

## Objective

Prove the positive, negative, concurrency, idempotency, authorization, fencing, and recovery behavior for independent usage, occupancy, and model-call reservations.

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

- `tests/stage2/reservations.test.ts`
- `tests/stage2/fixtures/reservations.ts`
- `tests/stage2/support/reservation-race-harness.ts`
- complete usage/occupancy/model-budget, failed/cancelled usage, and duplicate-intent fixtures

## Implementation requirements

1. Build the complete deterministic Family 5 fixture with explicit tenant, principal, publisher, definition, version, installation, deployment, pool, run, accepted snapshots, all three reservation ledgers, immutable model-call intents, and usage evidence.
2. Exercise the public API/command/adapter boundaries and assert both returned contracts and durable PostgreSQL/artifact state.
3. Inject exact-limit races, retries, expiry, reconciliation, failed/cancelled provider-usage reports, stale pricing, and duplicate intent keys; assert absence of cross-ledger rows, effects, or underflow.
4. Make the test mutation-sensitive by swapping ledger IDs and removing each typed-table predicate, lock, idempotency check, and independent transition guard one at a time.

## Required test cases

- [ ] Positive control: implement the smallest complete canonical fixture through the public command/query/adapter boundary.
- [ ] Independent release: releasing a usage-window reservation changes only usage; releasing an active-run reservation changes only occupancy; releasing model-call budget changes only that intent's budget.
- [ ] Independent expiry: expiring either usage-window or active-run reservations leaves the other ledger and every model-call budget untouched, with separate evidence and idempotent replay.
- [ ] Independent reconciliation: each reconciler claims and settles only its typed ledger; retry converges without changing a different reservation, bucket, intent, or usage record.
- [ ] Negative: reject missing, expired, insufficient, mismatched, caller-priced, wrong-ledger, wrong-run, or wrong-intent reservations before exposing dispatch-readiness state.
- [ ] Concurrency: race replicas at exact quota/occupancy/token/cost limits and admit only the permitted count/amount without deadlock.
- [ ] Idempotency: one immutable model-call intent and commitment key can reserve once; retries reuse it, and changed bounds/pricing return conflict.
- [ ] Failed and cancelled model calls settle actual provider-reported usage and release only unused token/cost commitment without changing usage-window or active-run occupancy.
- [ ] Mutation tests prove one ledger cannot settle or release another: swapping usage, occupancy, and model-budget IDs or deleting the typed-ledger guard must make the fixture fail before any durable cross-ledger effect.
- [ ] The pricing/metering fake and production adapter conform to the same pinned values, but this fixture does not claim provider-dispatch integration owned by `B-034` and downstream execution.

## Acceptance criteria

- [ ] The complete fixture, race harness, and implementation test exist at the named paths and exercise every declared Family 5 leaf.
- [ ] Durable state and public results agree for independent release, independent expiry, independent reconciliation, exact-limit races, duplicate intents, and failed/cancelled usage.
- [ ] Every cross-ledger ID-swap/guard-removal mutation fails and proves one ledger cannot settle, commit, release, expire, or reconcile another.
- [ ] Provider-dispatch denial itself remains a `B-034`/downstream execution test; this ticket verifies the reservation state and port output that boundary must consume.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/reservations.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-106 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-106 typecheck failed.' }
```

## Handoff

Record exact fixture/harness/test files, per-ledger release/expiry/reconciliation results, ID-swap mutations, race/idempotency and failed/cancelled usage evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
