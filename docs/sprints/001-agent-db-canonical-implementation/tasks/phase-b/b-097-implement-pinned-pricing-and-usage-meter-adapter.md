---
id: B-097
phase: B
stage: 2
executionPhase: B
kind: adapter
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

# B-097: Implement pinned pricing and usage-meter adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.7, 12.3, 20.5-20.6, 21.2, 21.5, 23.3, 23.7, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)

## Objective

Implement the replaceable adapter boundary for independent usage, occupancy, and model-call reservations.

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

- `packages/application/src/ports/pricing-and-metering.ts`
- `packages/test-support/src/fakes/pricing-and-metering.ts`
- `packages/database/src/adapters/accepted-snapshot-pricing-and-metering.ts`
- `tests/stage2/pricing-meter.adapter.test.ts`

## Implementation requirements

1. Define a capability-oriented pricing/metering port that accepts canonical provider/model/meter inputs and returns one immutable accepted pricing/exchange-rate provenance tuple or a typed failure.
2. Implement the named deterministic fake from fixed snapshot fixtures and the named production adapter through trusted accepted-snapshot query boundaries only; neither may synchronously call billing/control-plane services.
3. Normalize missing, stale, ambiguous, mismatched, duplicate, unavailable, and out-of-range pricing/meter outcomes without choosing mutable defaults or fabricating canonical truth.
4. Run the same port-conformance suite against both source implementations and prove deterministic values, provenance, bounds, least privilege, redaction, and version drift behavior.
5. Do not reserve, settle, release, dispatch, or record provider calls in this adapter; typed commands own reservation state and `B-034`/downstream execution owns pre-provider-dispatch wiring.

## Required test cases

- [ ] For the same accepted snapshot fixture, the deterministic fake and production adapter return identical provider/model, currency, unit prices, pricing-catalog version, exchange-rate source/time/version, and bounded meter result.
- [ ] Missing, expired, stale, ambiguous, wrong-provider/model/meter, caller-priced, and out-of-range inputs return the same typed failures in both implementations.
- [ ] Repeated reads of one immutable snapshot are deterministic; a newer accepted revision is returned only when explicitly selected by canonical input, never by an unpinned current default.
- [ ] Production conformance proves no synchronous billing/control-plane network call, base-table mutation, provider dispatch, credential exposure, or cross-tenant snapshot inference occurs.
- [ ] Replacement-adapter and mutation fixtures fail if either implementation omits provenance, accepts caller pricing, silently falls back, or performs reservation lifecycle work.

## Acceptance criteria

- [ ] The named port, deterministic fake implementation, production adapter source, and conformance test all exist and compile independently at their declared boundaries.
- [ ] `pricing-meter.adapter.test.ts` runs unchanged against both implementations and proves deterministic accepted-snapshot provenance and normalized failure parity.
- [ ] The adapter performs no reservation transition or provider dispatch and contains no billing/provider credentials, HTTP routing, or canonical table ownership.
- [ ] No production SQL, generated contract, or provider table shape is duplicated here.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/pricing-meter.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-097 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-097 typecheck failed.' }
```

## Handoff

Record the exact port/fake/production/test files, accepted snapshot fixtures, conformance and mutation results, source revision/provenance assertions, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
