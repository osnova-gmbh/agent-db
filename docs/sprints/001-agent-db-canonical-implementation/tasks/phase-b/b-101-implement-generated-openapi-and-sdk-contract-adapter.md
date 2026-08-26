---
id: B-101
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
  - B-086
  - B-087
  - B-088
  - B-089
  - B-090
  - B-091
  - B-API-013
unlocks:
  - B-083
parent: B-092
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-101: Implement generated OpenAPI and SDK contract adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 23.2-23.3, 23.6-23.7, 24.1-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md)

## Objective

Implement the replaceable adapter boundary for stage 2 publication, query, run, grant, artifact, and reservation http surface.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 9: Stage 2 publication, query, run, grant, artifact, and reservation HTTP surface.
- HTTP JSON is camelCase and generated from one contract source. Required resources cover publishers, definitions/versions, installations, deployments, pools/workers, `POST /v1/queries`, `/v1/runs/*`, grants, artifacts, and reservation projections.
- The API authenticates and derives principal or pool-worker context, invokes narrow database commands/queries in one request transaction, brokers queue/artifact ports, returns stable errors, and performs no protected-table DML, agent loop, retry scheduler, or post-response hidden write.
- The hosted/public gateway remains outside AgentDb and owns no run, ACL, artifact, quota, reservation, usage, or event ledger. `/v1/agents` compatibility is explicitly excluded here and handed to 001R.

## Owned artifacts

- port: `packages/sdk/src/stage2-client-port.ts`
- deterministic fake: `packages/sdk/src/testing/deterministic-stage2-client.ts`
- production implementation: `packages/sdk/src/generated/stage2.ts`
- generation input: `packages/contracts/src/v1/stage2.ts`
- conformance and drift test: `tests/stage2/openapi-sdk.adapter.test.ts`

## Implementation requirements

1. Define `stage2-client-port.ts` from bounded domain request/result capabilities; keep HTTP-library, generator, credential, and server-internal types outside callers.
2. Generate the production implementation and OpenAPI/JSON Schema from `packages/contracts/src/v1/stage2.ts`; never hand-edit generated output.
3. Make the deterministic fake script success, stable errors, cursor pages, idempotency conflict, timeout, unavailable, and redaction outcomes using the same port types.
4. Run identical conformance vectors against fake and generated production clients, plus deterministic regeneration/drift checks and replacement-client compatibility.

## Required test cases

- [ ] Port conformance: deterministic fake and generated production client expose the same bounded method, result, stable-error, cursor, cancellation, and idempotency semantics.
- [ ] Generation: two clean generations are byte-identical; source-contract changes produce reviewed drift, while direct edits to `generated/stage2.ts` fail.
- [ ] Boundary negatives: no server database/provider type, credential, raw grant, physical queue name, caller-priced reservation input, token, or unauthorized hidden link appears in the public client port.
- [ ] Replacement: a caller tested against `deterministic-stage2-client.ts` runs unchanged against the generated implementation; HTTP/database fixtures are supplied by other tickets.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/openapi-sdk.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-101 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-101 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
