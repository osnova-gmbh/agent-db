---
id: B-041
phase: B
stage: 2
executionPhase: B
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-017
  - B-040
  - B-089
unlocks:
  - B-045
  - B-046
  - B-047
  - B-083
  - B-090
  - B-099
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-041: Grant least-privilege queue operations for Stage 2

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-040`](b-040-apply-the-pinned-queue-migration-with-agentdb-queue-migrator-only.md), [`A-017`](../phase-a/a-017-split-api-and-coordinator-core-queue-credentials-and-connection-pools.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md), [`B-046`](b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md), [`B-047`](b-047-implement-exact-job-touch-complete-fail-lookup-and-redrive-adapter-opera.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 22.2, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Grant only fetch/touch/complete/fail to queue API and send/supervision/reconciliation to queue coordinator for run-admitted dispatches.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Core, queue, API, and coordinator pools/credentials are separate; queue-library credentials cannot read `core`, and core credentials cannot access `pgboss`.
- Pool workers receive no queue credential and claim only through the AgentDb API; provider table shape remains private.

## Concrete artifacts

- queue grant migration, role-contract fixture, and `tests/stage2/queue-grants.test.ts`.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: cross-role operation, owner membership, vendor-table select/write, pool-worker credential, or privilege sufficient to infer a foreign tenant job.
- [ ] Concurrency: credential rotation/startup does not transiently grant both process capabilities or bypass pinned migration.
- [ ] Idempotency: repeat grant application converges to the same least-privilege ACL and drift verification fails on excess privilege.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/queue-grants.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-041 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-041 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
