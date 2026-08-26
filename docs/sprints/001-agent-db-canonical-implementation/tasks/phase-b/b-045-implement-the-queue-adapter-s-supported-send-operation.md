---
id: B-045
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
  - B-039
  - B-041
  - B-044
  - B-089
unlocks:
  - B-048
  - B-083
  - B-090
  - B-099
  - B-CMD-015
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-045: Implement the pinned queue send adapter for admitted work

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md), [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 11.4, 25.1-25.2, 25.3, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Send only a committed Stage 2 dispatch through the pinned public `pg-boss` API using its preassigned transport identity.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Adapter input contains provider route, transport UUID, work ID, dispatch ID, bounded routing metadata, and policy/version commitments - never business payload, tenant authority, or canonical state.
- Duplicate and uncertain send outcomes normalize to durable dispatch/outbox reconciliation; provider types never leak into contracts.

## Concrete artifacts

- port: `packages/application/src/ports/queue-dispatch-publisher.ts`.
- deterministic fake: `packages/application/src/testing/deterministic-queue-dispatch-publisher.ts`.
- production implementation: `packages/queue-pgboss/src/send.ts`.
- conformance test: `tests/stage2/queue-send.adapter.test.ts`.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Define the publisher port around a committed opaque dispatch ID, stored transport UUID, server-derived route token, and bounded metadata; exclude business payload, tenant authority, and provider types.
2. Implement the deterministic fake as a scripted source for accepted/existing/timeout/unavailable/ambiguous outcomes and the production adapter only through the pinned public `pg-boss` send API.
3. Keep the send outside database locks and return normalized transport evidence for the outbox/reconciliation owner without mutating semantic dispatch state.
4. Run identical conformance vectors against fake and production implementations, including deterministic duplicate sends and credential/route redaction.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Port positive: fake and production implementations accept one committed opaque dispatch and return the same normalized accepted/existing transport identity.
- [ ] Negative: uncommitted dispatch, mismatched ID/route, bulk payload, excess credential, unsupported API, or provider error mapped to false success.
- [ ] Concurrency: parallel duplicate sends converge on one deterministic vendor job.
- [ ] Idempotency: retry uses the stored transport UUID and returns existing/accepted transport identity without a second semantic dispatch.
- [ ] Conformance requires no HTTP router or complete run/claim fixture and proves neither adapter implementation owns canonical work, dispatch, attempt, execution, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/queue-send.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-045 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-045 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
