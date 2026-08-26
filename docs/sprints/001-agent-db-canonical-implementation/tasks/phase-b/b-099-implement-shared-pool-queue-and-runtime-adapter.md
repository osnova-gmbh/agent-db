---
id: B-099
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
  - B-085
  - B-087
  - B-089
  - B-DB-029
unlocks:
  - B-049
  - B-083
  - B-090
  - B-108
  - B-API-011
parent: B-090
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-099: Implement shared-pool queue and runtime adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-038`](b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md), [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-040`](b-040-apply-the-pinned-queue-migration-with-agentdb-queue-migrator-only.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md), [`B-042`](b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md), [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md), [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md), [`B-046`](b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md), [`B-047`](b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11, 12.1, 21.1-21.2, 23.6-23.7, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)

## Objective

Implement the replaceable adapter boundary for run-only work, dispatch, pool claim, attempts, and executions.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 7: Run-only work, dispatch, pool claim, attempts, and executions.
- `work_items` accepts exactly run-only, task-only, or run-plus-task parent shapes. A case-less query creates run-only work with no task/case; task implies its case; every attached run copies and constrains the pinned publication route.
- Semantic work, deterministic `queue_dispatches`, vendor jobs, `work_attempts`, and `executions` remain distinct. Transport holds opaque work/dispatch IDs only and never owns retry limits, business status, tenant context, or evidence.
- `claim_pool_work` authenticates a platform worker with no tenant input, validates pool/version and canonical deployment route, derives one tenant/installation/deployment/effective principal, creates one fenced attempt, and returns a one-time token. `start_execution` requires that current attempt and inherits every parent/route field.

## Owned artifacts

- port: `packages/application/src/ports/stage2-work-transport.ts`
- deterministic fake: `packages/application/src/testing/deterministic-stage2-work-transport.ts`
- production queue implementation: `packages/queue-pgboss/src/shared-pool.ts`
- production runtime implementation: `packages/runtime-adapters/src/stage2-worker.ts`
- conformance test: `tests/stage2/shared-pool.adapter.test.ts`
- version-specific public-API fixture: `packages/queue-pgboss/test/fixtures/shared-pool-public-api.ts`

## Implementation requirements

1. Define `stage2-work-transport.ts` around opaque send, authorized fetch, touch, complete, fail, and lookup outcomes; keep `pg-boss` types, physical route names, credentials, tenant authority, and business state outside the port.
2. Make the deterministic fake script fetch/redelivery, exact-job lifecycle outcomes, interruption points, and observed lease expiry without mutating canonical work or attempts.
3. Implement the production adapter only with the pinned supported public `pg-boss` API and the runtime port; normalize duplicate, timeout, unavailable, stale, and ambiguous results without fabricating semantic success.
4. Run the same conformance vectors against fake and production implementations, including least privilege, redaction, retry/interruption, version drift, and transport/core divergence.

## Required test cases

- [ ] Port conformance: the deterministic fake and production implementation return the same normalized results for send, fetch, touch, complete, fail, lookup, duplicate, timeout, and unavailable vectors.
- [ ] Boundary negatives: reject business payloads, caller tenant/publication authority, physical-route enumeration, wrong exact-job identity, leaked credentials/provider types, and any attempt to infer semantic success from a transport result.
- [ ] Interruption/concurrency: duplicate send/fetch and touch/complete/fail races preserve one transport identity and expose divergence for command-layer reconciliation rather than creating work, attempts, or executions.
- [ ] Replacement: a second implementation can pass `shared-pool.adapter.test.ts` using only `stage2-work-transport.ts`; the conformance fixture requires no HTTP router or complete Stage 2 database fixture.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/shared-pool.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-099 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-099 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
