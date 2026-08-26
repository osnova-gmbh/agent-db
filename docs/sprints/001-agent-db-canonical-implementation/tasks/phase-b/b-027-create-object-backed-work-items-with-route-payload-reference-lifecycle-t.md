---
id: B-027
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
  - B-087
  - B-DB-029
unlocks:
  - B-028
  - B-029
  - B-062
  - B-077
  - B-078
  - B-080
  - B-083
  - B-090
  - B-API-004
  - B-CMD-014
  - B-CMD-021
  - B-CMD-022
  - B-CMD-023
  - B-DB-015
  - B-DB-016
  - B-DB-017
  - B-DB-021
  - B-DB-022
  - G-005
  - G-019
  - G-025
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-027: Integrate run-only, task-only, and run-plus-task work invariants

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6, 11.3, 21.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Make `work_items` support exact run-only, task-only, and run-plus-task parent shapes while preserving publication routing and distinct result ownership.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- At least one of task or run is required; case alone is invalid. Run-only work copies the run's optional case and full route; task-only work carries its task's case; combined work requires one common case and one constrained route.
- Cancellation or authorization denial on either attached parent blocks new work; settlement may update run/task projections but never closes a case; run results, task outputs, and execution evidence remain distinct.

## Concrete artifacts

- `tests/stage2/work-parent-routing.integration.test.ts` composing `core.work_items` and the B-DB-029 migration.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: missing parent, case-only work, mismatched task/run/case, mismatched definition/version/installation/deployment/pool, and fabricated case on a case-less run.
- [ ] Concurrency: serialize concurrent work creation/deduplication against one run without inconsistent current pointers.
- [ ] Idempotency: same work key returns the same work identity; changed parent, payload, capability, or route commitment conflicts.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/work-parent-routing.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-027 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-027 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
