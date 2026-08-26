---
id: B-API-013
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
  - B-089
  - B-090
  - B-091
  - B-API-005
  - B-API-006
  - B-API-007
  - B-API-008
  - B-API-009
  - B-API-010
  - B-API-011
  - B-API-012
  - B-CMD-042
unlocks:
  - B-083
  - B-101
parent: B-092
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-013: Compose the complete Stage 2 HTTP contract

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-API-005`](b-api-005-implement-publication-resources.md), [`B-API-006`](b-api-006-implement-installation-deployment-pool-and-worker-resources.md), [`B-API-007`](b-api-007-implement-control-plane-snapshot-acceptance-resources.md), [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 23.2-23.3, 23.6-23.7, 24.1-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md)

## Objective

Implement the versioned API/contract boundary for stage 2 publication, query, run, grant, artifact, and reservation http surface.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 9: Stage 2 publication, query, run, grant, artifact, and reservation HTTP surface.
- HTTP JSON is camelCase and generated from one contract source. Required resources cover publishers, definitions/versions, installations, deployments, pools/workers, `POST /v1/queries`, `/v1/runs/*`, grants, artifacts, and reservation projections.
- The API authenticates and derives principal or pool-worker context, invokes narrow database commands/queries in one request transaction, brokers queue/artifact ports, returns stable errors, and performs no protected-table DML, agent loop, retry scheduler, or post-response hidden write.
- The hosted/public gateway remains outside AgentDb and owns no run, ACL, artifact, quota, reservation, usage, or event ledger. `/v1/agents` compatibility is explicitly excluded here and handed to 001R.
- HTTP composition preserves independent permission checks: `GET /v1/runs/{runId}` uses `run.read`; events use `run.events`; result uses `run.result`; artifacts/download use `run.artifacts` plus classification/purpose; cancel uses `run.cancel`. Grant create/revoke requires separately proven grantor authority.

## Owned artifacts

- `packages/contracts/src/v1/stage2.ts`
- `packages/api/src/routes/v1/stage2.ts` composition over family-local routers
- generated OpenAPI source and stable error mappings
- `tests/stage2/http-contract.api.test.ts`
- `tests/stage2/fixtures/stage2-http-seams.ts` providing deterministic command/query/queue/artifact seams

## Implementation requirements

1. Compose family-local routers from the camelCase contract source without hand-editing generated output or reimplementing their commands, queries, or provider adapters.
2. Authenticate and derive context, invoke only supplied application ports, preserve the exact run permission/grantor decisions from `B-CMD-037`/`B-CMD-042`, and map stable nonleaking errors/status codes.
3. Use keyset pagination and explicit row/byte/time limits for collections; redact tokens, secrets, hidden links, unauthorized resource existence, and grant internals before any artifact handle reaches a storage seam.
4. Test only HTTP registration, validation, auth/context propagation, lower-port invocation, response/error mapping, and generated-contract drift with deterministic lower seams supplied. The full database/provider fixture belongs to `B-110` and `B-092`.

## Required test cases

- [ ] HTTP composition positive: every required Stage 2 route is registered once, validates camelCase input, propagates trusted context/idempotency to the supplied lower seam, and maps the typed result without hidden writes.
- [ ] Permission mapping: supplied denials prove status/events/result/artifacts/cancel call distinct lower operations and preserve `run.read`/`run.events`/`run.result`/`run.artifacts`/`run.cancel`; unauthorized grantor remains a nonleaking denial.
- [ ] Validation negatives: reject caller tenant/pool/entitlement/pricing, malformed or unbounded cursors, oversized bodies, missing command keys, and provider-shaped fields before invoking lower seams.
- [ ] Contract/drift: route inventory, status/error schemas, camelCase round trips, token/link redaction, and generated OpenAPI inputs match the single source.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/http-contract.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-013 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-013 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
