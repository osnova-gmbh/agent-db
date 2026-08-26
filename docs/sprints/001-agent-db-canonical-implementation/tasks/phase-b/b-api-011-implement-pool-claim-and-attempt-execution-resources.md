---
id: B-API-011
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
  - B-087
  - B-089
  - B-099
  - B-CMD-040
  - B-CMD-041
unlocks:
  - B-049
  - B-083
  - B-090
  - B-108
  - B-API-013
parent: B-090
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-011: Implement pool claim and attempt-bound execution resources

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11, 12.1, 21.1-21.2, 23.6-23.7, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)

## Objective

Implement the versioned API/contract boundary for run-only work, dispatch, pool claim, attempts, and executions.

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

- `packages/contracts/src/v1/pool-claim.ts`
- `packages/api/src/routes/v1/deployment-pool-claim.ts`
- `packages/api/src/routes/v1/attempt-lifecycle.ts` and attempt-bound execution route wiring
- `/v1/deployment-pools/{poolId}/claim` with no tenant input
- `tests/stage2/pool-claim.api.test.ts`
- `tests/stage2/attempt-lifecycle.api.test.ts`

## Implementation requirements

1. Define the camelCase request/response contract in the contracts owner and implement only the pool-claim, heartbeat, complete, fail, cancel, and attempt-bound `start_execution` HTTP mappings; generated composition remains with the Family 9 owner.
2. Authenticate an ordinary principal or platform pool worker, accept no tenant on pool claim, and invoke supplied `B-CMD-040`, `B-CMD-041`, and queue-transport seams without direct protected-table DML.
3. Map stale/wrong token, generation, route, claimant, and transport-reconciliation results to stable nonleaking HTTP statuses; expose the one-time claim token only in the successful claim response.
4. Test the router with deterministic lower command and transport seams supplied. This leaf does not create the database/queue/runtime family fixture or test command internals.

## Required test cases

- [ ] HTTP positive: with lower seams supplied, pool claim authenticates only the worker, omits tenant input, returns the typed claim-derived context/token once, and maps heartbeat, complete, fail, cancel, and `start_execution` responses without hidden writes.
- [ ] Contract negatives: reject tenant/publication fields on pool claim, missing authentication/idempotency/token headers, stale or wrong token/generation, wrong worker/pool/version/deployment, malformed exact-job identity, and execution before claim using stable nonleaking error bodies.
- [ ] Mapping isolation: command conflicts, semantic-terminal/transport-pending results, and transport unavailability map exactly and never cause the router to reinterpret core settlement.
- [ ] Schema/drift: request and response bodies are camelCase, bounded, token-redacted outside claim success, and match the contract source without hand-edited generated output.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/pool-claim.api.test.ts" "tests/stage2/attempt-lifecycle.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-011 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-011 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
