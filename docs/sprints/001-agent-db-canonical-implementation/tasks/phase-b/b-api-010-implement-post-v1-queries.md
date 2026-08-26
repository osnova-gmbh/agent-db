---
id: B-API-010
phase: B
stage: 2
executionPhase: B
kind: api-leaf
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
  - B-086
  - B-087
  - B-088
  - B-098
  - B-CMD-039
unlocks:
  - B-083
  - B-API-013
parent: B-089
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-010: Implement `POST /v1/queries`

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5-7.7, 21.2, 21.4, 21.6, 23.3, 24.3-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)

## Objective

Implement the versioned API/contract boundary for deterministic route selection and atomic query acceptance.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 6: Deterministic route selection and atomic query acceptance.
- A request normally selects an authorized `installationId`; bare `(publisherKey, stableKey)` selection is resolved only by a server-owned versioned policy to exactly one active installation/deployment/version/compatible pool. Zero candidates is `route_not_found`; multiple candidates is `ambiguous_route`, with no durable acceptance side effect.
- The raw request commitment covers caller-controlled semantic input and excludes server-derived route/current policy state. The accepted commitment pins the resolved tuple and every route, entitlement, quota, pricing, exchange-rate, and policy version.
- Idempotency lookup and request-commitment comparison happen before route/policy resolution. Identical replay returns the original accepted resources even after route/policy changes; changed input conflicts; revoked disclosure returns nonleaking `permission_denied` without destroying the internal idempotency result.

## Owned artifacts

- `packages/contracts/src/v1/queries.ts`
- `packages/api/src/routes/v1/queries.ts`
- `POST /v1/queries` returning `202`, queued run links, pinned versions, and no execution ID
- `tests/stage2/queries.api.test.ts`

## Implementation requirements

1. Define the camelCase `POST /v1/queries` request/`202 Accepted` response contract, generate OpenAPI/SDK shapes, and implement the bounded route without hand-editing generated output.
2. Authenticate and derive tenant/principal context, require the idempotency key, accept either an authorized `installationId` or stable publisher/definition selection, and reject caller-supplied tenant/deployment/pool/entitlement/quota/pricing/exchange-rate fields.
3. Invoke the supplied `accept_query` UoW and route-resolver capabilities exactly once within their public contract, map stable route/idempotency/quota/occupancy/permission errors, and return queued run links plus pinned versions with no execution ID.
4. Test HTTP behavior by constructing the router with supplied fake authentication, typed command/UoW, and route-resolver seams; this leaf must run without production PostgreSQL, queues, or execution runtime.

## Required test cases

- [ ] Supplied lower seams drive an explicit-installation request and a stable `(publisherKey, stableKey)` request to `202 Accepted` with queued run identity/links, accepted pins, and no execution ID.
- [ ] Missing/malformed idempotency keys and caller-supplied tenant, deployment, pool, entitlement, quota, pricing, exchange-rate, dispatch, event, or execution fields fail validation before a lower-seam call.
- [ ] Supplied `route_not_found`, `ambiguous_route`, `idempotency_conflict`, `permission_denied`, `quota_exceeded`, and `occupancy_exceeded` outcomes map to their generated stable HTTP contracts without leaking candidates or cached run fields.
- [ ] Identical replay results returned by the command seam preserve the original response identity; the router neither re-resolves nor retries independently and performs no hidden write after the response.
- [ ] A command result containing an execution ID or omitting the required queued run ID, status, links, or accepted policy/entitlement versions is rejected as an internal contract violation.
- [ ] Generated contract drift, snake_case leakage, unbounded input, tokens/secrets, queue send, and runtime/provider invocation fail the HTTP test.

## Acceptance criteria

- [ ] The contracts module, route, and HTTP test exist at the named paths and use only public typed command/UoW and route-resolver capabilities.
- [ ] `queries.api.test.ts` runs with lower seams supplied and fails when input denial, stable error mapping, required `202` fields, or the no-execution response invariant is removed.
- [ ] No direct protected-table DML, route-policy implementation, event identity, queue publication, hand-authored generated output, or executable process wiring is introduced.
- [ ] API acceptance is limited to HTTP validation/mapping and does not duplicate command atomicity, lock, race, or full fixture tests.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/queries.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-010 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-010 typecheck failed.' }
```

## Handoff

Record exact contract/route files, generated checksums, supplied seam fixtures, input/error/response cases, HTTP results, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
