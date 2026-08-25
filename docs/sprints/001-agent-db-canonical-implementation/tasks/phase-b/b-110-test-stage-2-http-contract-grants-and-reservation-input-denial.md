# B-110: Test Stage 2 HTTP contracts, grants, and reservation-input denial

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)
**Unlocks:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 23.2-23.3, 23.6-23.7, 24.1-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md)

## Objective

Prove the positive, negative, concurrency, idempotency, authorization, fencing, and recovery behavior for stage 2 publication, query, run, grant, artifact, and reservation http surface.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 9: Stage 2 publication, query, run, grant, artifact, and reservation HTTP surface.
- HTTP JSON is camelCase and generated from one contract source. Required resources cover publishers, definitions/versions, installations, deployments, pools/workers, `POST /v1/queries`, `/v1/runs/*`, grants, artifacts, and reservation projections.
- The API authenticates and derives principal or pool-worker context, invokes narrow database commands/queries in one request transaction, brokers queue/artifact ports, returns stable errors, and performs no protected-table DML, agent loop, retry scheduler, or post-response hidden write.
- The hosted/public gateway remains outside AgentDb and owns no run, ACL, artifact, quota, reservation, usage, or event ledger. `/v1/agents` compatibility is explicitly excluded here and handed to 001R.
- Exact permission semantics are asserted at the API/query seams, never in an object-store adapter: status=`run.read`, events=`run.events`, result=`run.result`, artifacts/download=`run.artifacts` plus classification/purpose, and cancel=`run.cancel`.
- The grant matrix literally includes every wrong-permission combination and an unauthorized grantor attempting to create/revoke each permission before status, events, result, artifacts, and cancel access.

## Owned artifacts

- `tests/stage2/http-contract.test.ts`
- camelCase/OpenAPI/SDK round-trip fixtures
- five-operation wrong-permission and unauthorized-grantor matrices
- cross-tenant, revoked-grant, caller-priced-reservation, and gateway-no-ledger fixtures

## Implementation requirements

1. Build one deterministic Stage 2 fixture with explicit tenant, principal, publisher, definition, version, installation, deployment, pool, worker, run, grant, reservations, work, dispatch, attempt, execution, and artifact identities as applicable.
2. Exercise the public API/command/adapter boundaries and assert both returned contracts and durable PostgreSQL/artifact state.
3. Inject the named race, retry, crash, revocation, stale-token, and provider/transport boundaries; assert absence of forbidden rows, effects, and disclosures.
4. Make the test mutation-sensitive by proving it fails when the relevant constraint, lock, idempotency lookup, grant filter, or fencing check is removed.

## Required test cases

- [ ] Positive control: execute the complete Family 9 fixture through publication resources, query acceptance, run status/events/result/artifacts/cancel, grant management, and reservation projections with generated SDK/OpenAPI round trips.
- [ ] Exact access matrix: status accepts only `run.read`, events only `run.events`, result only `run.result`, artifacts/download only `run.artifacts` plus classification/purpose, and cancel only `run.cancel`.
- [ ] wrong-permission: for each of status, events, result, artifacts, and cancel, test all four other run permissions independently and require the same nonleaking denial as no grant.
- [ ] unauthorized grantor: for each of status, events, result, artifacts, and cancel, a principal holding the target permission but lacking grant-management authority cannot create or revoke the target grant and gains no access through that attempt.
- [ ] Negative: deny cross-tenant, missing/expired/revoked grants, hidden event links/payloads, wrong artifact classification/purpose, caller-selected pool/tenant/entitlement/pricing, unbounded cursors, and any gateway duplicate-ledger write.
- [ ] Concurrency: preserve one accepted response/ETag or structured conflict across concurrent command requests and stable run cursors across executions.
- [ ] Idempotency: require command keys, replay accepted query/cancel/grant/reservation operations exactly, and return typed conflicts for changed commitments.
- [ ] Verify no caller-supplied tenant/publication route, queue-owned truth, hidden duplicate writer, token/secret leakage, or production execution before a current fenced attempt.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/http-contract.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-110 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-110 typecheck failed.' }
```

## Serialized ownership handoff

After this Q rewrite, ownership of this exact path transfers to `001S` for event/run-stream dependency patches only. `001S` supplies the canonical identities behind the events fixture; this ticket must not define event schema, encoding, allocator, hash, or stream shape and must not reopen the permission matrix.

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
