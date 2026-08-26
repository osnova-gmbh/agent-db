---
id: B-088
phase: B
stage: 2
executionPhase: B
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
  - B-085
  - B-086
  - B-087
  - B-097
  - B-106
  - B-API-009
  - B-CMD-038
  - B-DB-027
unlocks:
  - B-034
  - B-077
  - B-083
  - B-089
  - B-091
  - B-098
  - B-100
  - B-101
  - B-107
  - B-109
  - B-API-010
  - B-API-012
  - B-API-013
  - B-CMD-041
  - B-DB-028
  - B-DB-030
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-088: Integrate independent run and model-call reservation lifecycles

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md), [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.7, 12.3, 20.5-20.6, 21.2, 21.5, 23.3, 23.7, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Integrate all boundary-local artifacts for independent usage, occupancy, and model-call reservations without moving schema, command, HTTP, adapter, or focused-test ownership into this parent.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 5: Independent usage, occupancy, and model-call reservations.
- `usage_reservations`, `active_run_reservations`, and `model_call_budget_reservations` use separate ledgers and status lifecycles; releasing usage never releases occupancy and neither implies model budget release.
- Admission locks immutable entitlement/quota, usage-window, budget, and occupancy buckets in global stable order; concurrent API replicas cannot over-admit, exceed pinned limits, or make a bucket negative.
- Every provider dispatch has a prior immutable `model_call_intent` and sufficient current token/cost reservation pinned to provider/model/pricing/exchange-rate provenance. Settlement commits actual usage on failed/cancelled calls and releases only unused commitment.
- This family integrates reservation lifecycles and exposes dispatch-readiness state only. It does not complete provider-dispatch wiring: `B-034` and the downstream execution family own and test the pre-provider-dispatch integration that consumes the immutable intent and current sufficient budget reservation.

## Parent-owned integration artifact

- `tests/stage2/family-5.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/027_reservations_and_model_intents.sql`
- `core.usage_reservations`, `core.active_run_reservations`, `core.model_call_intents`, `core.model_call_budget_reservations`, and `core.usage_records`
- `tests/stage2/reservations.schema.test.ts`
- `packages/db-core/migrations/phase-b/038_reservation_commands.sql`
- `packages/application/src/commands/reservations.ts`
- `packages/database/src/api/reservations.ts`
- separately named reserve/commit/release/expire/reconcile commands for usage and occupancy plus independent model-intent/budget commands
- `tests/stage2/reservations.commands.test.ts`
- `packages/contracts/src/v1/reservations.ts`
- `packages/api/src/routes/v1/reservations.ts`
- `/v1/usage-reservations`, `/v1/active-run-reservations`, and `/v1/model-call-budget-reservations` projections
- `tests/stage2/reservations.api.test.ts`
- `packages/application/src/ports/pricing-and-metering.ts`
- `packages/test-support/src/fakes/pricing-and-metering.ts`
- `packages/database/src/adapters/accepted-snapshot-pricing-and-metering.ts`
- `tests/stage2/pricing-meter.adapter.test.ts`
- `tests/stage2/reservations.test.ts`
- `tests/stage2/fixtures/reservations.ts`
- `tests/stage2/support/reservation-race-harness.ts`
- failed/cancelled provider-usage and duplicate-intent fixtures

## Implementation requirements

1. Inspect every required leaf artifact; do not duplicate its migration, command, route, adapter, or focused test.
2. Wire only cross-boundary application orchestration through declared public ports and preserve the architecture dependency direction.
3. Run the aggregate family fixture and prove the composed transaction, authorization, fencing, and recovery behavior.
4. Reject completion until every required leaf command and generated-contract check passes with executable evidence.

## Required test cases

- [ ] Positive control: implement the smallest complete canonical fixture through the public command/query/adapter boundary.
- [ ] Independence: prove release, expiry, reconciliation, commit, and settlement in one typed ledger cannot change another ledger.
- [ ] Negative: reject missing, expired, insufficient, mismatched, caller-priced, wrong-ledger, or wrong-intent reservation operations and expose no false dispatch-readiness state.
- [ ] Concurrency: race replicas at exact quota/occupancy/token/cost limits and admit only the permitted count/amount without deadlock.
- [ ] Idempotency: one immutable model-call intent and commitment key can reserve once; retries reuse it, and changed bounds/pricing return conflict.
- [ ] Verify the family stops at independently durable reservation state and adapter conformance; actual pre-provider-dispatch refusal remains owned and tested by `B-034` and downstream execution.

## Acceptance criteria

- [ ] The parent integration artifact and every leaf-owned boundary artifact exist at the named boundary, and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Completion does not claim provider-dispatch wiring; the handoff names `B-034` and downstream execution as the remaining integration owners.
- [ ] Specification 1.1 remains the only semantic authority.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md)
- [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md)
- [`B-API-009`](b-api-009-implement-reservation-projection-resources.md)
- [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md)
- [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-5.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-088 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-088 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
