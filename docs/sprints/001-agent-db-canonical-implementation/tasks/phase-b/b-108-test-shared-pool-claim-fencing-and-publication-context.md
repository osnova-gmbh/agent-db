---
id: B-108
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
  - B-087
  - B-089
  - B-099
  - B-API-011
  - B-CMD-040
  - B-CMD-041
  - B-DB-029
unlocks:
  - B-083
  - B-090
parent: B-090
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-108: Test shared-pool claim fencing and publication context

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11, 12.1, 21.1-21.2, 23.6-23.7, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)

## Objective

Prove the positive, negative, concurrency, idempotency, authorization, fencing, and recovery behavior for run-only work, dispatch, pool claim, attempts, and executions.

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

- `tests/stage2/shared-pool-claim.test.ts`
- two-tenant one-pool race harness
- stale/mismatched token and no-execution-before-claim fixtures

## Implementation requirements

1. Build one deterministic Stage 2 fixture with explicit tenant, principal, publisher, definition, version, installation, deployment, pool, worker, run, grant, reservations, work, dispatch, attempt, execution, and artifact identities as applicable.
2. Exercise the public API/command/adapter boundaries and assert both returned contracts and durable PostgreSQL/artifact state.
3. Inject the named race, retry, crash, revocation, stale-token, and provider/transport boundaries; assert absence of forbidden rows, effects, and disclosures.
4. Make the test mutation-sensitive by proving it fails when the relevant constraint, lock, idempotency lookup, grant filter, or fencing check is removed.

## Required test cases

- [ ] Positive control: execute the complete Family 7 fixture through `claim_pool_work`, `begin_attempt_context`, `heartbeat_attempt`, `start_execution`, and `complete_attempt`, then settle the exact transport job.
- [ ] Negative: reject missing parents, mismatched case/route, caller tenant/context, wrong worker/pool/version/deployment, stale or wrong token/generation, every old-worker mutation after replacement, and execution before claim.
- [ ] Concurrency: concurrent claims produce one current attempt and one token recipient while a replacement fences every old-worker mutation.
- [ ] Idempotency: duplicate dispatch/send/claim redelivery converges on one semantic dispatch/current attempt and `start_execution` key; core completion remains authoritative when exact-job completion is retried by reconciliation.
- [ ] Verify no caller-supplied tenant/publication route, queue-owned truth, hidden duplicate writer, token/secret leakage, or production execution before a current fenced attempt.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/shared-pool-claim.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-108 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-108 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
