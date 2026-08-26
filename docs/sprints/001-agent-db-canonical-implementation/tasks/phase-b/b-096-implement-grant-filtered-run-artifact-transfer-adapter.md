---
id: B-096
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
  - B-084
  - B-085
  - B-DB-026
unlocks:
  - B-083
  - B-087
parent: B-087
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-096: Implement pre-authorized run artifact transfer adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md), [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 20.4, 22.4, 23.3, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)

## Objective

Implement the replaceable artifact-transfer boundary used after run authorization has completed.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 4: Object-backed runs and exclusive run grants.
- A run is an `objects` row of class `control` plus `runs`, distinct from case, task, work, dispatch, attempt, execution, and session; it may be case-less, case-linked, or task-linked and pins all admission/routing versions.
- `run_access_grants` is the exclusive physical run ACL for stable permissions `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`; generic object/capability/temporary grants cannot target runs.
- Status, event, result, and artifact reads require a current grant plus event-link/payload redaction or artifact classification/purpose checks. Authorization failures do not reveal run existence, and the gateway stores no duplicate ACL.
- This adapter receives only a pre-authorized opaque handle plus byte/range/time/hash/media transfer constraints and classification/purpose inputs already authorized upstream. It never interprets grants, grantors, principals, run IDs, or canonical ACL state.

## Owned artifacts

- `packages/application/src/ports/run-artifact-transfer.ts`
- `packages/test-support/src/fakes/run-artifact-transfer.ts`
- `packages/artifact-store/src/run-artifact-transfer.ts`
- `tests/stage2/run-artifact-transfer.adapter.test.ts`

## Implementation requirements

1. Define a capability-oriented transfer port whose request contains a pre-authorized opaque handle, authorized classification/purpose labels, expected hash/media metadata, and explicit byte/range/time limits.
2. Implement the named deterministic fake and production artifact-store adapter against the same port. Neither implementation may import run-grant rows, invoke grant queries, accept principal context, or make a business-authorization decision.
3. Enforce streaming, range, size, timeout, integrity, interruption, credential-redaction, and supported-provider behavior without fabricating canonical success.
4. Run the same port-conformance suite against the deterministic fake and production adapter; use provider fixtures only at this adapter seam.

## Required test cases

- [ ] The deterministic fake and production adapter stream the same bytes for one valid opaque handle while preserving authorized classification/purpose metadata and all transfer limits.
- [ ] Unknown, expired, or malformed handles; invalid ranges; size/time overruns; hash/media mismatches; provider timeout/unavailability; and interrupted streams return the normalized port outcomes.
- [ ] Retry after interruption never reports success before integrity verification and never exposes credentials, signed provider URLs, artifact bodies, or provider exception details in logs/errors.
- [ ] Compile-time and runtime conformance fixtures prove the port has no grant, grantor, principal, tenant, or run-authorization input and that neither adapter performs a canonical grant lookup.
- [ ] Replacement-adapter tests run unchanged against both implementations and prove classification/purpose are already-authorized transfer inputs, not grant filters.

## Acceptance criteria

- [ ] The named port, deterministic fake implementation, production implementation, and conformance test all exist and compile independently at their declared boundaries.
- [ ] The conformance suite passes for both implementations and fails when any transfer constraint, integrity check, redaction rule, or normalized failure mapping is removed.
- [ ] The artifact-store package never interprets grants or owns canonical authorization; only pre-authorized opaque handles cross this boundary.
- [ ] No SQL, HTTP routing, generated contract, canonical artifact ledger, or provider table shape is owned here.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/run-artifact-transfer.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-096 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-096 typecheck failed.' }
```

## Handoff

Record the exact port/fake/production/test files, provider fixture version, conformance outcomes, transfer-limit and interruption evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
