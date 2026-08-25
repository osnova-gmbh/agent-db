# B-API-008: Implement run status, grants, events, result, and artifact resources

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md), [`B-096`](b-096-implement-grant-filtered-run-artifact-transfer-adapter.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**Unlocks:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 20.4, 22.4, 23.3, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)

## Objective

Implement the versioned API/contract boundary for object-backed runs and exclusive run grants.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 4: Object-backed runs and exclusive run grants.
- A run is an `objects` row of class `control` plus `runs`, distinct from case, task, work, dispatch, attempt, execution, and session; it may be case-less, case-linked, or task-linked and pins all admission/routing versions.
- `run_access_grants` is the exclusive physical run ACL for stable permissions `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`; generic object/capability/temporary grants cannot target runs.
- Status, event, result, and artifact reads require a current grant plus event-link/payload redaction or artifact classification/purpose checks. Authorization failures do not reveal run existence, and the gateway stores no duplicate ACL.
- The HTTP route selects and enforces the exact permission for its operation, while the supplied command/query boundary rechecks canonical authorization. The artifact adapter never interprets grants.

## Owned artifacts

- `packages/contracts/src/v1/runs.ts`
- `packages/api/src/routes/v1/runs.ts`
- `/v1/runs/{runId}` status/events/result/cancel/grants/artifacts resources
- `tests/stage2/runs.api.test.ts`

## Implementation requirements

1. Define the camelCase run/grant DTOs in the contracts owner, generate OpenAPI/SDK shapes, and implement the bounded router without hand-editing generated output.
2. Map `GET /v1/runs/{runId}` to `run.read`, events to `run.events`, result to `run.result`, artifact list/download to `run.artifacts`, and cancellation to `run.cancel`; never accept one permission as a substitute for another.
3. Restrict grant create/list/revoke routes to an authorized grantor established by trusted request context and canonical policy. Holding the permission being granted is not sufficient grantor authority.
4. After command/query authorization of `run.artifacts` plus classification and purpose, pass only the pre-authorized opaque handle and bounded transfer inputs to the artifact port.
5. Test HTTP request/response behavior by constructing the router with supplied fake authentication, request-UoW, command/query, and artifact-transfer seams; this leaf must run without production PostgreSQL or object storage.

## Required test cases

- [ ] Supplied lower seams drive one successful HTTP example for status, events, result, artifacts, cancellation, and grant create/list/revoke, with generated camelCase contracts and documented status codes.
- [ ] For every endpoint, a wrong-permission seam result maps to the same nonleaking response as no, revoked, expired, or foreign grant; no endpoint accepts another operation's permission.
- [ ] Grant create and revoke map an unauthorized grantor to nonleaking `permission_denied`, including when that principal holds the target run permission.
- [ ] Event pagination preserves keyset cursors and redaction; artifact download supplies only the pre-authorized opaque handle, authorized classification/purpose, and row/byte/range/time constraints.
- [ ] Cancellation forwards its idempotency and expected-version inputs once through the supplied UoW; changed commitments and stable command errors map without hidden writes or retries in the router.
- [ ] Contract drift, token/secret leakage, hidden links, unbounded collections, and any execution ID in these run resources fail the HTTP test.

## Acceptance criteria

- [ ] The contracts module, router, and HTTP test exist at the named paths and use only public command/query and transfer ports.
- [ ] `runs.api.test.ts` runs with lower seams supplied and fails when any endpoint permission mapping, grantor check, redaction, limit, or stable error mapping is removed.
- [ ] No direct protected-table DML, grant-filter reimplementation in the artifact adapter, hand-authored generated output, or executable process wiring is introduced.
- [ ] The event route remains blocked on the exact dependency patch owned by 001S rather than defining event identities here.
- [ ] Specification 1.1 remains the only semantic authority.

## Post-001S dependency handoff

Before this leaf can prove `/v1/runs/{runId}/events`, 001V-B must add the canonical
run-event read/query dependency allocated by 001S. It must not depend on B-036's
later execution integration or invent an event envelope, stream allocator, or
encoding in this API leaf.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/runs.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-008 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-008 typecheck failed.' }
```

## Handoff

Record exact contract/router files, generated checksums, supplied seam fixtures, endpoint-permission and unauthorized-grantor matrices, HTTP results, command exit codes, and the 001S blocker if unresolved. A prose-only or skipped-test handoff is incomplete.
