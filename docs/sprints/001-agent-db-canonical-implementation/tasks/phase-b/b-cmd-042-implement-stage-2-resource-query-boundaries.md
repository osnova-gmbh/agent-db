# B-CMD-042: Implement Stage 2 resource query boundaries

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-CMD-034`](b-cmd-034-implement-publication-lifecycle-commands.md), [`B-CMD-035`](b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md), [`B-CMD-036`](b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md), [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)
**Unlocks:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 23.2-23.3, 23.6-23.7, 24.1-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md)

## Objective

Implement the database command/query boundary for stage 2 publication, query, run, grant, artifact, and reservation http surface.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 9: Stage 2 publication, query, run, grant, artifact, and reservation HTTP surface.
- HTTP JSON is camelCase and generated from one contract source. Required resources cover publishers, definitions/versions, installations, deployments, pools/workers, `POST /v1/queries`, `/v1/runs/*`, grants, artifacts, and reservation projections.
- The API authenticates and derives principal or pool-worker context, invokes narrow database commands/queries in one request transaction, brokers queue/artifact ports, returns stable errors, and performs no protected-table DML, agent loop, retry scheduler, or post-response hidden write.
- The hosted/public gateway remains outside AgentDb and owns no run, ACL, artifact, quota, reservation, usage, or event ledger. `/v1/agents` compatibility is explicitly excluded here and handed to 001R.
- Preserve the exact independent run-permission mapping supplied by `B-CMD-037`: status requires `run.read`, events require `run.events`, result requires `run.result`, artifacts require `run.artifacts` plus classification/purpose, and cancellation requires `run.cancel`. One permission never implies another.
- Grant create/revoke queries and commands reject an unauthorized grantor even when that principal holds the target run permission. Artifact queries return only a pre-authorized opaque handle and transfer constraints to storage adapters.

## Owned artifacts

- `packages/db-core/migrations/phase-b/042_stage2_resource_queries.sql`
- bounded publication/deployment/run/grant/artifact/reservation query functions with keyset cursors
- `packages/application/src/queries/stage2-resources.ts`
- `tests/stage2/http-resource-queries.commands.test.ts`

## Implementation requirements

1. Define versioned typed query signatures and an application query port that establish trusted principal context on the same transaction/connection and return bounded domain results, never HTTP or provider types.
2. Apply the exact run-permission and grantor checks before projection disclosure; perform keyset lookup before materializing payload/link fields and return a pre-authorized opaque artifact handle rather than bytes or grant records.
3. Return stable typed nonleaking not-found/permission/cursor/version results and never call queue, artifact, or network providers while database locks are held.
4. Test typed queries directly through the least-privileged query role and request unit-of-work, with opaque event-stream cursors supplied. Do not require an HTTP router, generated SDK, object store, or complete Family 9 fixture.
5. Consume canonical event/run-stream identities only after the serialized `001S` dependency patch; define no event envelope, encoding, allocator, hash, or stream table here.

## Required test cases

- [ ] Typed-query positive: invoke bounded publication/deployment/run/grant/artifact/reservation queries through the request unit of work and verify stable domain cursors/results without HTTP or provider types.
- [ ] Permission matrix: status/events/result/artifacts/cancel each accept only `run.read`/`run.events`/`run.result`/`run.artifacts`/`run.cancel` respectively; every wrong-permission, absent, expired, revoked, and foreign grant returns the same nonleaking denial.
- [ ] Grantor matrix: grant create/revoke rejects an unauthorized grantor for every target permission, including a principal that possesses the target permission but lacks grant-management authority.
- [ ] Artifact boundary: classification/purpose denial returns no handle; success returns only a pre-authorized opaque handle plus transfer constraints, never grant/principal context.
- [ ] Bounds/idempotency: malformed or unbounded cursors fail before reads; repeated queries are side-effect free, while replayed command-backed cancel/grant operations preserve their original commitment.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/http-resource-queries.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-042 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-042 typecheck failed.' }
```

## Serialized ownership handoff

After this Q rewrite, ownership of this exact path transfers to `001S` for event/run-stream dependency patches only. `001S` supplies the canonical event and stream identities consumed by the events query; this ticket must not define them or reopen query, grant, or HTTP semantics.

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
