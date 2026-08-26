---
id: B-CMD-037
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

# B-CMD-037: Implement run, grant, and grant-filtered read commands

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md), [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 20.4, 22.4, 23.3, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)

## Objective

Implement the database command/query boundary for object-backed runs and exclusive run grants.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 4: Object-backed runs and exclusive run grants.
- A run is an `objects` row of class `control` plus `runs`, distinct from case, task, work, dispatch, attempt, execution, and session; it may be case-less, case-linked, or task-linked and pins all admission/routing versions.
- `run_access_grants` is the exclusive physical run ACL for stable permissions `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`; generic object/capability/temporary grants cannot target runs.
- Status, event, result, and artifact reads require a current grant plus event-link/payload redaction or artifact classification/purpose checks. Authorization failures do not reveal run existence, and the gateway stores no duplicate ACL.
- This command/query boundary owns canonical grantor authorization and maps each run operation to exactly one independently checked permission; possession of one run permission never implies another or authority to grant it.

## Owned artifacts

- `packages/db-core/migrations/phase-b/037_run_grant_commands.sql`
- `packages/application/src/commands/run-access.ts`
- `packages/database/src/api/run-access.ts`
- typed run lifecycle commands, `grant_run_access`, `revoke_run_access`, and grant-filtered status/event/result/artifact queries
- `tests/stage2/runs.commands.test.ts`

## Implementation requirements

1. Define versioned typed command/query signatures and an `ApiRequestUnitOfWorkPort` implementation that establishes the trusted principal on the same transaction/connection.
2. Require `run.read` for status, `run.events` for events, `run.result` for result, `run.artifacts` before issuing an authorized artifact-transfer handle, and `run.cancel` for cancellation. Evaluate every permission independently on every call.
3. Make `grant_run_access` and `revoke_run_access` verify current grantor authority from canonical policy and trusted principal context; no target permission, generic capability, or self-asserted role makes an unauthorized grantor valid.
4. Apply event link/payload projection and artifact classification/purpose authorization in the query/UoW boundary before returning data or a pre-authorized opaque transfer handle. Return stable nonleaking errors.
5. Test the typed commands and UoW directly through the least-privileged command role; do not require an HTTP router or concrete artifact-store adapter.

## Required test cases

- [ ] A minimal seeded run and grant exercise each typed command/query through the request UoW and return stable application results.
- [ ] A permission matrix proves `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel` each authorize only their named operation; every wrong-permission combination returns the same nonleaking denial as no grant.
- [ ] Grant create and revoke reject an unauthorized grantor for every target permission, including a principal that holds that target permission but lacks grant-management authority.
- [ ] Revoked, expired, foreign-tenant, generic-object-grant, hidden-link, wrong-purpose, and wrong-classification cases fail closed without exposing run identity or protected fields.
- [ ] Concurrent grant/revoke and cancel/version races serialize to one current result; identical retries do not duplicate grants or effects, while changed commitments conflict.
- [ ] Artifact authorization returns only a pre-authorized opaque handle plus authorized classification/purpose and transfer constraints; no grant record or principal context crosses the port.

## Acceptance criteria

- [ ] The named SQL, typed command module, database UoW adapter, and command test exist and expose no HTTP or storage-provider types.
- [ ] `runs.commands.test.ts` invokes the typed command/UoW boundary and fails when any one permission predicate or grantor-authorization check is removed or substituted.
- [ ] All authorization failures are stable and nonleaking, and cancellation, disclosure, and grant mutation remain distinct capabilities.
- [ ] No HTTP routing, event encoding, artifact bytes, or provider implementation is owned here.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/runs.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-037 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-037 typecheck failed.' }
```

## Handoff

Record exact command/UoW files and signatures, the permission and grantor matrices, concurrency/idempotency results, least-privileged role, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
