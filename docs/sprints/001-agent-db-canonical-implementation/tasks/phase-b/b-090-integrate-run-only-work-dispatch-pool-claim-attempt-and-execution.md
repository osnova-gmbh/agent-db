---
id: B-090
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
  - B-027
  - B-028
  - B-029
  - B-030
  - B-031
  - B-038
  - B-039
  - B-040
  - B-041
  - B-042
  - B-043
  - B-044
  - B-045
  - B-046
  - B-047
  - B-048
  - B-049
  - B-085
  - B-087
  - B-089
  - B-099
  - B-108
  - B-API-011
  - B-CMD-040
  - B-CMD-041
  - B-DB-029
unlocks:
  - B-067
  - B-077
  - B-083
  - B-091
  - B-092
  - B-100
  - B-101
  - B-107
  - B-109
  - B-API-012
  - B-API-013
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-090: Integrate run-only work, deterministic dispatch, pool claim, attempts, and executions

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md), [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-038`](b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md), [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-040`](b-040-apply-the-pinned-queue-migration-with-agentdb-queue-migrator-only.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md), [`B-042`](b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md), [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md), [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md), [`B-046`](b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md), [`B-047`](b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md), [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md), [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11, 12.1, 21.1-21.2, 23.6-23.7, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Integrate all boundary-local artifacts for run-only work, dispatch, pool claim, attempts, and executions without moving schema, command, HTTP, adapter, or focused-test ownership into this parent.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 7: Run-only work, dispatch, pool claim, attempts, and executions.
- `work_items` accepts exactly run-only, task-only, or run-plus-task parent shapes. A case-less query creates run-only work with no task/case; task implies its case; every attached run copies and constrains the pinned publication route.
- Semantic work, deterministic `queue_dispatches`, vendor jobs, `work_attempts`, and `executions` remain distinct. Transport holds opaque work/dispatch IDs only and never owns retry limits, business status, tenant context, or evidence.
- `B-CMD-040` owns `claim_work`, `claim_pool_work`, `begin_attempt_context`, `heartbeat_attempt`, `complete_attempt`, `fail_attempt`, and `cancel_work`; Stage 2 does not pull `park_attempt` into this baseline.
- `claim_pool_work` authenticates a platform worker with no tenant input, validates pool/version and canonical deployment route, derives one tenant/installation/deployment/effective principal, creates one fenced attempt, and returns a one-time token. The independent `B-CMD-041` dependency owns `start_execution`; it requires that current attempt and inherits every parent/route field.

## Parent-owned integration artifact

- `tests/stage2/family-7.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/029_run_work_routing.sql`
- route-preserving constraints across `core.work_items`, `core.queue_dispatches`, `core.work_attempts`, and `core.executions`
- `tests/stage2/run-work-routing.schema.test.ts`
- `packages/db-core/migrations/phase-b/040_dispatch_and_claim_commands.sql`
- `dispatch_work`, `claim_work`, `claim_pool_work`, `begin_pool_worker_claim`, `begin_attempt_context`, `heartbeat_attempt`, `complete_attempt`, `fail_attempt`, and `cancel_work`
- `tests/stage2/claim.commands.test.ts`
- `packages/db-core/migrations/phase-b/041_execution_evidence_commands.sql`
- `start_execution` as the required attempt-to-execution boundary
- `packages/contracts/src/v1/pool-claim.ts`
- `packages/api/src/routes/v1/deployment-pool-claim.ts` and attempt-context execution routes
- `/v1/deployment-pools/{poolId}/claim` with no tenant input
- `tests/stage2/pool-claim.api.test.ts`
- `packages/queue-pgboss/src/shared-pool.ts`
- `packages/runtime-adapters/src/stage2-worker.ts`
- deterministic queue fake and version-specific public-API conformance fixture
- `tests/stage2/shared-pool.adapter.test.ts`
- `tests/stage2/shared-pool-claim.test.ts`
- two-tenant one-pool race harness
- stale/mismatched token and no-execution-before-claim fixtures

## Implementation requirements

1. Inspect every required leaf artifact; do not duplicate its migration, command, route, adapter, or focused test.
2. Wire only cross-boundary application orchestration through declared public ports and preserve the architecture dependency direction.
3. Run the aggregate family fixture and prove the composed transaction, authorization, fencing, and recovery behavior.
4. Reject completion until every required leaf command and generated-contract check passes with executable evidence.

## Required test cases

- [ ] Positive control: run the complete Family 7 fixture through dispatch, ordinary/pool claim, heartbeat, `start_execution`, and semantic completion with the exact transport job settled afterward.
- [ ] Negative: reject missing parents, mismatched case/route, caller tenant/context, wrong worker/pool/version/deployment, stale or wrong token/generation, and execution before claim.
- [ ] Concurrency: concurrent claims produce one current attempt and one token recipient while a replacement fences every old-worker mutation.
- [ ] Idempotency: duplicate dispatch/send/claim redelivery converges on one semantic dispatch/current attempt and never creates duplicate execution; semantic complete/fail remains committed even when the later transport operation must be reconciled.
- [ ] Verify no caller-supplied tenant/publication route, queue-owned truth, hidden duplicate writer, token/secret leakage, or production execution before a current fenced attempt.

## Acceptance criteria

- [ ] The parent integration artifact and every leaf-owned boundary artifact exist at the named boundary, and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md)
- [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)
- [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)
- [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md)
- [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)
- [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-7.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-090 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-090 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
