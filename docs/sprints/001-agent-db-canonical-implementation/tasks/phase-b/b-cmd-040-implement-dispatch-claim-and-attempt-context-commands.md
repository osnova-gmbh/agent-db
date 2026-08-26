---
id: B-CMD-040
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
  - B-087
  - B-089
  - B-DB-029
unlocks:
  - B-030
  - B-038
  - B-042
  - B-043
  - B-046
  - B-047
  - B-048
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

# B-CMD-040: Implement dispatch, claim, pool-claim, and attempt-context commands

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-038`](b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md), [`B-042`](b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md), [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md), [`B-046`](b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md), [`B-047`](b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md), [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md), [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11, 12.1, 21.1-21.2, 23.6-23.7, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)

## Objective

Implement the typed unit-of-work boundary for run-only dispatch, ordinary and pool claim, attempt context, heartbeat, semantic settlement, and cancellation.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 7: Run-only work, dispatch, pool claim, attempts, and executions.
- `work_items` accepts exactly run-only, task-only, or run-plus-task parent shapes. A case-less query creates run-only work with no task/case; task implies its case; every attached run copies and constrains the pinned publication route.
- Semantic work, deterministic `queue_dispatches`, vendor jobs, `work_attempts`, and `executions` remain distinct. Transport holds opaque work/dispatch IDs only and never owns retry limits, business status, tenant context, or evidence.
- This ticket literally owns `claim_work`, `claim_pool_work`, `begin_attempt_context`, `heartbeat_attempt`, `complete_attempt`, `fail_attempt`, and `cancel_work`, plus the supporting `dispatch_work` and `begin_pool_worker_claim` entries. `park_attempt` remains outside the Stage 2 baseline.
- `claim_pool_work` authenticates a platform worker with no tenant input, validates pool/version and canonical deployment route, derives one tenant/installation/deployment/effective principal, creates one fenced attempt, and returns a one-time token.
- `begin_attempt_context`, heartbeat, and terminal attempt commands reject a missing, stale, wrong, expired, or claimant-mismatched token and fencing generation before any semantic mutation.
- Heartbeat and settlement preserve independent transport/core semantics: transport touch occurs before locked core heartbeat revalidation; `complete_attempt` or `fail_attempt` commits semantic truth before the exact-job complete/fail call; either one-sided success is recorded for bounded reconciliation and never lets queue state authorize or reverse core state.

## Owned artifacts

- `packages/db-core/migrations/phase-b/040_dispatch_and_claim_commands.sql`
- typed command contracts for `dispatch_work`, `claim_work`, `claim_pool_work`, `begin_pool_worker_claim`, `begin_attempt_context`, `heartbeat_attempt`, `complete_attempt`, `fail_attempt`, and `cancel_work`
- `packages/application/src/work/attempt-unit-of-work.ts`
- `tests/stage2/claim.commands.test.ts`
- `tests/stage2/attempt-lifecycle.commands.test.ts`

## Implementation requirements

1. Define versioned typed command signatures and establish trusted principal or pool-worker context on the same transaction/connection.
2. Acquire locks in Section 21.2 order, perform idempotency lookup before mutable defaults, validate authorization/fencing, and commit projection/evidence/event/outbox effects atomically.
3. Keep the queue transport port outside the database transaction. Pass only the exact opaque dispatch/job identity between the typed unit of work and the supplied transport seam.
4. Return stable typed nonleaking errors and never call a network provider while database locks are held.
5. Execute command tests directly through the least-privileged command role and `attempt-unit-of-work.ts`, with deterministic scripted transport outcomes supplied; no HTTP router or complete family fixture is part of this leaf.

## Required test cases

- [ ] Typed-command positive: call `claim_work` and `claim_pool_work` through the unit of work, establish `begin_attempt_context`, then independently exercise `heartbeat_attempt`, `complete_attempt`, `fail_attempt`, and `cancel_work` with supplied exact-job transport results.
- [ ] Token/fence negatives: every attempt mutation rejects stale token, wrong token, wrong generation, wrong authenticated claimant, replaced current pointer, expired lease, and caller-supplied tenant/publication context without changing semantic state.
- [ ] Transport/core matrix: touch-success/core-heartbeat-failure leaves only bounded transport lease divergence; core-complete/transport-failure and core-fail/transport-failure retain terminal semantic truth and enqueue reconciliation; transport success alone never settles work.
- [ ] Concurrency: concurrent claims produce one current attempt and one token recipient while a replacement fences every old-worker command.
- [ ] Idempotency: repeated dispatch, claim redelivery, heartbeat, complete, fail, and cancel with the same accepted commitment return stable typed results; changed commitments conflict and terminal retry does not duplicate evidence.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/claim.commands.test.ts" "tests/stage2/attempt-lifecycle.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-040 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-040 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
