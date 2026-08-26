---
id: B-API-009
phase: B
stage: 2
executionPhase: B
kind: api-leaf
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
  - B-CMD-038
unlocks:
  - B-083
  - B-088
  - B-106
  - B-API-013
parent: B-088
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-009: Implement reservation projection resources

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.7, 12.3, 20.5-20.6, 21.2, 21.5, 23.3, 23.7, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)

## Objective

Implement the versioned API/contract boundary for independent usage, occupancy, and model-call reservations.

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

- `packages/contracts/src/v1/reservations.ts`
- `packages/api/src/routes/v1/reservations.ts`
- `/v1/usage-reservations`, `/v1/active-run-reservations`, and `/v1/model-call-budget-reservations` projections
- `tests/stage2/reservations.api.test.ts`

## Implementation requirements

1. Define camelCase DTOs for usage, occupancy, and model-call budget projection states in the contracts owner, generate OpenAPI/SDK shapes, and implement the bounded router without hand-editing generated output.
2. Authenticate and derive tenant/principal context, then invoke only the supplied reservation command/query UoW capabilities; never accept caller-selected tenant, entitlement amount, quota, pricing, exchange rate, provider usage, or ledger type.
3. Keep usage-window, active-run, and model-call budget resources distinct in route names, identifiers, DTO discriminants, pagination, and stable error mapping.
4. Test HTTP behavior by constructing the router with supplied fake authentication and command/query UoW seams; this leaf must run without production PostgreSQL, billing, metering, or provider dispatch.

## Required test cases

- [ ] Supplied lower seams drive successful get/list responses for reserved, committed, released, expired, and reconciling usage, active-run, and model-call budget projections.
- [ ] Route tests prove an identifier or response from one ledger cannot be submitted to or decoded as another ledger, and each DTO preserves its typed meter/provenance fields.
- [ ] Requests containing tenant, unverified entitlement/quota amounts, caller pricing/exchange-rate versions, provider-reported usage, or hidden canonical fields fail validation before a UoW call.
- [ ] Keyset cursors and row/byte/time limits are applied independently per collection, and stable not-found/permission/conflict errors reveal no foreign reservation.
- [ ] Reconciliation actions forward the exact typed command, idempotency key, and expected version once; the router performs no hidden write, retry, settlement, or cross-ledger transition.
- [ ] Generated contract drift, snake_case leakage, tokens/secrets, provider payloads, and any provider-dispatch claim fail the HTTP test.

## Acceptance criteria

- [ ] The contracts module, router, and HTTP test exist at the named paths and use only public typed command/query UoW capabilities.
- [ ] `reservations.api.test.ts` runs with lower seams supplied and fails when ledger separation, caller-input denial, pagination limits, or stable error mapping is removed.
- [ ] No direct protected-table DML, pricing/metering implementation, provider dispatch, hand-authored generated output, or executable process wiring is introduced.
- [ ] API acceptance is limited to HTTP validation/mapping and does not duplicate command concurrency or full reservation fixtures.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/reservations.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-009 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-009 typecheck failed.' }
```

## Handoff

Record exact contract/router files, generated checksums, supplied seam fixtures, ledger/input/error route cases, HTTP results, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
