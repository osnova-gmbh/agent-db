---
id: B-DB-029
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
  - B-087
unlocks:
  - B-027
  - B-028
  - B-029
  - B-031
  - B-083
  - B-090
  - B-099
  - B-108
  - B-CMD-040
parent: B-090
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-029: Implement run-only work, dispatch, attempt, and execution routing invariants

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md), [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11, 12.1, 21.1-21.2, 23.6-23.7, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)

## Objective

Implement the database schema boundary for run-only work, dispatch, pool claim, attempts, and executions.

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

- `packages/db-core/migrations/phase-b/029_run_work_routing.sql`
- route-preserving constraints across `core.work_items`, `core.queue_dispatches`, `core.work_attempts`, and `core.executions`
- `tests/stage2/run-work-routing.schema.test.ts`
- `tests/stage2/fixtures/run-work-routing.sql` containing only prerequisite rows and direct SQL mutations for this schema boundary

## Implementation requirements

1. Create one forward-only checksummed migration containing only the named tables, constraints, indexes, RLS/security-barrier policies, ownership, and grants.
2. Use direct tenant keys, tenant-preserving composite foreign keys, immutable-version pins, status checks, and the global lock order where assigned.
3. Grant runtime roles only named command/query execution; deny base-table DML, ownership, `BYPASSRLS`, and cross-tenant inference.
4. Test this migration independently with direct SQL and catalog introspection through the least-privileged database role assigned to the operation; do not require an HTTP router, queue provider, runtime adapter, or complete Family 7 fixture.

## Required test cases

- [ ] Direct-SQL positive: under the least-privileged schema-test role, insert valid run-only, task-only, and run-plus-task rows, then valid dispatch, attempt, and production-execution rows whose tenant and publication tuple match their parents.
- [ ] Constraint negatives: reject case-only work, missing required case, cross-tenant parents, mismatched task/run/case, mismatched definition/version/installation/deployment/pool, dispatch/work disagreement, attempt/dispatch disagreement, and a production execution without its non-null attempt.
- [ ] Immutability and privilege: reject route-parent mutation after creation and prove runtime roles have no base-table DML, ownership, `BYPASSRLS`, or cross-tenant inference.
- [ ] Concurrency: direct transactions racing one work attempt/current pointer preserve the unique attempt number and constrained current-attempt reference without testing queue fetch behavior.
- [ ] Catalog assertions prove every composite foreign key, check, partial/unique index, RLS policy, owner, and grant installed by `029_run_work_routing.sql`.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/run-work-routing.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-029 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-029 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
