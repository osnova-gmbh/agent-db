---
id: B-038
phase: B
stage: 2
executionPhase: B
kind: spike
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
  - B-085
  - B-089
  - B-CMD-040
unlocks:
  - B-039
  - B-077
  - B-083
  - B-090
  - B-099
  - B-107
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-038: Verify the pinned `pg-boss` public API against Stage 2 identities

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `spike`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-017`](../phase-a/a-017-split-api-and-coordinator-core-queue-credentials-and-connection-pools.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 11.4-11.6, 25.1, 33.10, 36.1, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Prove a candidate `pg-boss` release supports deterministic IDs, send/fetch/touch/complete/fail, lookup, dead-letter/redrive, migration, and least privilege for run-admitted claim-derived work.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- The probe uses opaque work/dispatch IDs from accepted run admission and exercises pool-claim-derived tenant/publication context; it never uses vendor rows as canonical truth.
- Selection is blocked unless all public-API, deterministic-ID, recovery, version-drift, and least-privilege requirements pass.

## Concrete artifacts

- `packages/queue-pgboss/test/public-api-spike.test.ts`, `docs/evidence/phase-b/pgboss-public-api-report.md`, and a versioned least-grant/migration fixture.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: unsupported public operation, direct undocumented vendor-table dependency, bulk business payload, tenant-selected shared route, or excess grant.
- [ ] Concurrency: manual fetch and deterministic send under contention preserve one transport identity per semantic dispatch.
- [ ] Idempotency: duplicate send/complete/fail/redrive operations converge or expose a documented blocking limitation.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/b-038.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-038 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-038 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
