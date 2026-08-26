---
id: B-DB-027
phase: B
stage: 2
executionPhase: B
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-001
  - B-085
  - B-086
  - B-087
unlocks:
  - B-034
  - B-083
  - B-088
  - B-097
  - B-106
  - B-CMD-038
parent: B-088
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-027: Implement independent reservations and immutable model-call intents

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.7, 12.3, 20.5-20.6, 21.2, 21.5, 23.3, 23.7, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)

## Objective

Implement the database schema boundary for independent usage, occupancy, and model-call reservations.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 5: Independent usage, occupancy, and model-call reservations.
- `usage_reservations`, `active_run_reservations`, and `model_call_budget_reservations` use separate ledgers and status lifecycles; releasing usage never releases occupancy and neither implies model budget release.
- Admission locks immutable entitlement/quota, usage-window, budget, and occupancy buckets in global stable order; concurrent API replicas cannot over-admit, exceed pinned limits, or make a bucket negative.
- Every provider dispatch has a prior immutable `model_call_intent` and sufficient current token/cost reservation pinned to provider/model/pricing/exchange-rate provenance. Settlement commits actual usage on failed/cancelled calls and releases only unused commitment.
- This leaf owns physical separation, immutable provenance, and least-privilege SQL constraints; lifecycle transitions remain command-owned and provider dispatch remains downstream.

## Owned artifacts

- `packages/db-core/migrations/phase-b/027_reservations_and_model_intents.sql`
- `core.usage_reservations`, `core.active_run_reservations`, `core.model_call_intents`, `core.model_call_budget_reservations`, and `core.usage_records`
- `tests/stage2/reservations.schema.test.ts`

## Implementation requirements

1. Create one forward-only checksummed migration containing only the five named tables, typed reservation constraints, indexes, forced RLS, ownership, and grants.
2. Give usage-window, active-run occupancy, and model-call budget reservations distinct foreign keys, meters, commitment keys, status rows, and settlement evidence so no identifier can be used across ledgers.
3. Enforce immutable model-call intent and provider/model/pricing/exchange-rate pins, one current occupancy commitment per run/scope, nonnegative bounded buckets, and append-only usage evidence.
4. Test the migration with direct SQL as the least-privileged database role; use owner-only setup helpers only for prerequisite snapshots/runs and deny base-table DML, ownership, `BYPASSRLS`, and cross-tenant inference.

## Required test cases

- [ ] Direct SQL seeds valid usage, occupancy, model-call intent/budget, and usage-record rows and proves their tenant/run/snapshot/provenance foreign keys.
- [ ] Cross-ledger reservation identifiers, meters, commitment keys, state references, or settlement evidence are rejected, and changing an immutable model-call intent or pricing/exchange-rate pin fails.
- [ ] Partial uniqueness permits at most one current active-run reservation per run/scope while usage and model-call commitments remain independently repeatable under their own keys.
- [ ] Concurrent direct-SQL bucket updates at exact limits cannot over-admit, underflow, or deadlock when acquired in the Section 21.2 order.
- [ ] The least-privileged role cannot mutate or select base tables directly, bypass RLS, infer another tenant's reservation, or alter append-only usage evidence.
- [ ] Catalog assertions prove all checks, foreign keys, partial indexes, forced-RLS settings, owners, and grants after fresh and repeated migration.

## Acceptance criteria

- [ ] The named migration owns only reservation, intent, and usage-evidence schema and preserves three physically distinct lifecycles.
- [ ] `reservations.schema.test.ts` executes direct least-privileged SQL and fails when any ledger/type boundary, immutable pin, uniqueness rule, bucket bound, RLS policy, ownership, or grant is removed.
- [ ] No lifecycle command, HTTP resource, pricing adapter behavior, or provider dispatch is implemented in this leaf.
- [ ] No production SQL is duplicated outside the migration owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/reservations.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-027 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-027 typecheck failed.' }
```

## Handoff

Record the exact migration checksum, table/index/constraint identities, least-privileged role, direct-SQL and race results, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
