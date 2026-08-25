# B-DB-031: Implement Stage 2 security-barrier HTTP read projections

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-DB-023`](b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md), [`B-DB-024`](b-db-024-implement-installations-deployments-pools-and-worker-identities.md), [`B-DB-025`](b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md), [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md), [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md), [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md)
**Unlocks:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 23.2-23.3, 23.6-23.7, 24.1-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md)

## Objective

Implement the database schema boundary for stage 2 publication, query, run, grant, artifact, and reservation http surface.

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

- `packages/db-core/migrations/phase-b/031_stage2_read_projections.sql`
- security-barrier bounded publication/run/grant/artifact/reservation read functions/views
- `tests/stage2/http-projections.schema.test.ts`
- `tests/stage2/fixtures/http-projection-grants.sql` for direct least-role projection checks

## Implementation requirements

1. Create one forward-only checksummed migration containing only the named security-barrier views/functions, bounds, indexes needed by them, ownership, and grants.
2. Keep publication and tenant scopes explicit; run projections expose status, event-link inputs, result links, and artifact links only to the corresponding query function under current authenticated context.
3. Grant runtime roles only named bounded query execution; deny base-table DML/select, ownership, `BYPASSRLS`, cross-tenant inference, and unbounded scans.
4. Test the migration independently with direct SQL and catalog introspection through the least-privileged query role. HTTP mapping, cancellation commands, object-store transfer, and complete Family 9 fixtures are not part of this leaf.
5. Consume opaque event/run-stream seams only. Do not define event identity, envelope, encoding, allocator, hash, or physical stream schema in this ticket.

## Required test cases

- [ ] Direct-SQL positive: the least-privileged query role can invoke each bounded projection for authorized publication, deployment, run status, event-link, result, artifact-link, grant, and reservation rows without base-table access.
- [ ] Isolation negatives: wrong tenant/principal, absent/expired/revoked grant, wrong permission-filter input, unauthorized publication scope, and artifact classification/purpose denial return no inferable row.
- [ ] Bounds: keyset cursor, row/byte/time bounds, stable ordering, and security-barrier predicates are visible in catalog/query-plan assertions; offset/unbounded access is unavailable.
- [ ] Privilege: runtime/query roles cannot select or mutate protected tables, change projection predicates, own objects, use `BYPASSRLS`, or infer foreign row counts.
- [ ] Concurrency: direct reads across run/execution projection changes return one committed version and retain the opaque stable cursor supplied by the later 001S dependency patch.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/http-projections.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-031 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-031 typecheck failed.' }
```

## Serialized ownership handoff

After this Q rewrite, ownership of this exact path transfers to `001S` for event/run-stream dependency patches only. `001S` supplies canonical event and stream identities; this ticket must not define them or reopen publication, grant, reservation, API, or projection semantics.

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
