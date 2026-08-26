---
id: B-047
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
  - B-CMD-040
unlocks:
  - B-050
  - B-052
  - B-056
  - B-059
  - B-061
  - B-063
  - B-065
  - B-083
  - B-090
  - B-099
  - B-CMD-017
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-047: Implement exact-job queue lifecycle adapter operations

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 11.6, 25.1, 25.3, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement public-API touch, complete, fail, lookup, and bounded redrive against the exact stored transport job and semantic dispatch.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Every operation receives exact dispatch/job identity and process-specific credential; provider observations update reconciliation evidence but cannot settle semantic work independently.
- Touch occurs before locked core heartbeat revalidation; semantic settlement commits before complete/fail; lookup/redrive reconcile from canonical dispatch state.

## Concrete artifacts

- port: `packages/application/src/ports/queue-job-lifecycle.ts`.
- deterministic fake: `packages/application/src/testing/deterministic-queue-job-lifecycle.ts`.
- production implementation: `packages/queue-pgboss/src/job-lifecycle.ts`.
- conformance test: `tests/stage2/queue-job-lifecycle.adapter.test.ts`.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Define the lifecycle port around exact opaque dispatch/job identity and touch, complete, fail, lookup, and authorized-redrive outcomes; exclude semantic status, attempt tokens, tenant authority, and provider types.
2. Implement the deterministic fake as a scripted source for success, duplicate, missing, timeout, stale, unavailable, and interruption outcomes and the production adapter only through pinned public `pg-boss` APIs.
3. Keep all lifecycle calls outside core database locks. The port reports provider observation only: it cannot authorize heartbeat, settle work, or create a redrive dispatch.
4. Run identical conformance vectors against fake and production implementations, including transport/core one-sided success and least-privilege credentials.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Port positive: fake and production implementations return identical normalized observations for exact-job touch, complete, fail, lookup, and an already-authorized redrive request.
- [ ] Negative: wrong job/dispatch, stale attempt/coordinator claim, unsupported direct table access, foreign route, or provider outcome treated as business truth.
- [ ] Concurrency: touch/complete/fail races expose exact provider observations without reviving or deciding semantic authority.
- [ ] Idempotency: repeated lifecycle operations are safe for one exact job; redrive accepts an already-authorized replacement identity and never creates one.
- [ ] Transport/core matrix: transport success/core rejection and core settlement/transport failure remain explicit outcomes for reconciliation; neither fake nor production implementation owns canonical work/attempt status.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/queue-job-lifecycle.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-047 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-047 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
