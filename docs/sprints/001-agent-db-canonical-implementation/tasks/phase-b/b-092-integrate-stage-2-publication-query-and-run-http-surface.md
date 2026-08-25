# B-092: Integrate the Stage 2 publication, query, and run HTTP surface

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md)
**Unlocks:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 23.2-23.3, 23.6-23.7, 24.1-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Integrate all boundary-local artifacts for stage 2 publication, query, run, grant, artifact, and reservation http surface without moving schema, command, HTTP, adapter, or focused-test ownership into this parent.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 9: Stage 2 publication, query, run, grant, artifact, and reservation HTTP surface.
- HTTP JSON is camelCase and generated from one contract source. Required resources cover publishers, definitions/versions, installations, deployments, pools/workers, `POST /v1/queries`, `/v1/runs/*`, grants, artifacts, and reservation projections.
- The API authenticates and derives principal or pool-worker context, invokes narrow database commands/queries in one request transaction, brokers queue/artifact ports, returns stable errors, and performs no protected-table DML, agent loop, retry scheduler, or post-response hidden write.
- The hosted/public gateway remains outside AgentDb and owns no run, ACL, artifact, quota, reservation, usage, or event ledger. `/v1/agents` compatibility is explicitly excluded here and handed to 001R.
- Run HTTP composition preserves exact independent authorization at API/query boundaries: status=`run.read`, events=`run.events`, result=`run.result`, artifacts=`run.artifacts` plus classification/purpose, and cancel=`run.cancel`; grant create/revoke separately proves grantor authority. Storage adapters receive only pre-authorized opaque handles.

## Parent-owned integration artifact

- `tests/stage2/family-9.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/031_stage2_read_projections.sql`
- security-barrier bounded publication/run/grant/artifact/reservation read functions/views
- `tests/stage2/http-projections.schema.test.ts`
- `packages/db-core/migrations/phase-b/042_stage2_resource_queries.sql`
- bounded publication/deployment/run/grant/artifact/reservation query functions with keyset cursors
- `tests/stage2/http-resource-queries.commands.test.ts`
- `packages/contracts/src/v1/stage2.ts`
- `packages/api/src/routes/v1/stage2.ts` composition over family-local routers
- generated OpenAPI source and stable error mappings
- `tests/stage2/http-contract.api.test.ts`
- `packages/sdk/src/generated/stage2.ts`
- OpenAPI/JSON Schema generation inputs and drift fixtures (never hand-edited output)
- `tests/stage2/openapi-sdk.adapter.test.ts`
- `tests/stage2/http-contract.test.ts`
- camelCase/OpenAPI/SDK round-trip fixtures
- cross-tenant, revoked-grant, caller-priced-reservation, and gateway-no-ledger fixtures

## Implementation requirements

1. Inspect every required leaf artifact; do not duplicate its migration, command, route, adapter, or focused test.
2. Wire only cross-boundary application orchestration through declared public ports and preserve the architecture dependency direction.
3. Run the aggregate family fixture and prove the composed transaction, authorization, fencing, and recovery behavior.
4. Reject completion until every required leaf command and generated-contract check passes with executable evidence.

## Required test cases

- [ ] Positive control: execute the complete Family 9 fixture across every publication/query/run/grant/artifact/reservation route and generated client contract.
- [ ] Negative: deny cross-tenant/non-granted disclosure, every status/events/result/artifacts/cancel wrong-permission combination, every unauthorized grantor, caller-selected pool/tenant/entitlement/pricing, unbounded cursors, and any gateway duplicate-ledger write.
- [ ] Concurrency: preserve one accepted response/ETag or structured conflict across concurrent command requests and stable run cursors across executions.
- [ ] Idempotency: require command keys, replay accepted query/cancel/grant/reservation operations exactly, and return typed conflicts for changed commitments.
- [ ] Verify no caller-supplied tenant/publication route, queue-owned truth, hidden duplicate writer, token/secret leakage, or production execution before a current fenced attempt.

## Acceptance criteria

- [ ] The parent integration artifact and every leaf-owned boundary artifact exist at the named boundary, and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
- [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
- [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
- [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md)
- [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-9.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-092 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-092 typecheck failed.' }
```

## Serialized ownership handoff

After this Q rewrite, ownership of this exact path transfers to `001S` for event/run-stream dependency patches only. `001S` supplies canonical event and stream identities consumed by the run-events route; this ticket must not define them or reopen publication, grant, reservation, or HTTP semantics.

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
