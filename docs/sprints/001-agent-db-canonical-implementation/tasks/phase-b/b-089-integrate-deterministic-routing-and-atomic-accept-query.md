# B-089: Integrate deterministic routing and atomic `accept_query`

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`A-079`](../phase-a/a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md), [`A-DB-037`](../phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md)
**Unlocks:** [`B-038`](b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md), [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md), [`B-042`](b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md), [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md), [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md), [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5-7.7, 21.2, 21.4, 21.6, 23.3, 24.3-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Integrate all boundary-local artifacts for deterministic route selection and atomic query acceptance without moving schema, command, HTTP, adapter, or focused-test ownership into this parent.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 6: Deterministic route selection and atomic query acceptance.
- A request normally selects an authorized `installationId`; bare `(publisherKey, stableKey)` selection is resolved only by a server-owned versioned policy to exactly one active installation/deployment/version/compatible pool. Zero candidates is `route_not_found`; multiple candidates is `ambiguous_route`, with no durable acceptance side effect.
- The raw request commitment covers caller-controlled semantic input and excludes server-derived route/current policy state. The accepted commitment pins the resolved tuple and every route, entitlement, quota, pricing, exchange-rate, and policy version.
- Idempotency lookup and request-commitment comparison happen before route/policy resolution. Identical replay returns the original accepted resources even after route/policy changes; changed input conflicts; revoked disclosure returns nonleaking `permission_denied` without destroying the internal idempotency result.
- Schema, command, parent, and focused test hard-depend on `A-079` and `A-DB-037`. Generic event and required run/tenant-audit stream append dependencies are patched into this exact ticket by 001S; this family defines no event IDs.

## Parent-owned integration artifact

- `tests/stage2/family-6.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/028_query_admission_constraints.sql`
- accepted-result commitment and cross-family foreign-key/index wiring across idempotency, runs, grants, reservations, work, dispatch, and outbox
- `tests/stage2/query-admission.schema.test.ts`
- `packages/db-core/migrations/phase-b/039_accept_query.sql`
- `packages/application/src/commands/accept-query.ts`
- `packages/database/src/api/accept-query.ts`
- `core.accept_query` with the Section 21.2 lock order and exact Section 21.4 result
- `tests/stage2/accept-query.commands.test.ts`
- `packages/contracts/src/v1/queries.ts`
- `packages/api/src/routes/v1/queries.ts`
- `POST /v1/queries` returning `202`, queued run links, pinned versions, and no execution ID
- `tests/stage2/queries.api.test.ts`
- `packages/application/src/ports/publication-route-resolver.ts`
- `packages/test-support/src/fakes/publication-route-resolver.ts`
- `packages/database/src/query-route-resolver.ts` constrained to canonical rows and accepted snapshots
- `tests/stage2/query-routing.adapter.test.ts`
- `tests/stage2/accept-query.test.ts`
- `tests/stage2/fixtures/accept-query.ts`
- route-not-found/ambiguous-route, same-key route/policy-change, revoked-grant replay, rollback, and no-execution fixtures

## Implementation requirements

1. Inspect every required leaf artifact; do not duplicate its migration, command, route, adapter, or focused test.
2. Wire only cross-boundary application orchestration through declared public ports and preserve the architecture dependency direction.
3. Run the aggregate family fixture and prove the composed transaction, authorization, fencing, and recovery behavior.
4. Reject completion until every required leaf command and generated-contract check passes with executable evidence.

## Required test cases

- [ ] Positive control: implement the smallest complete canonical fixture through the public command/query/adapter boundary.
- [ ] Negative: reject zero/ambiguous routes, caller-supplied tenant/deployment/pool/entitlement/pricing, changed commitments, revoked disclosure, and any acceptance result containing an execution.
- [ ] Concurrency: race identical and distinct keys at route/quota/occupancy limits under the global lock order without duplicate resources or deadlock.
- [ ] Idempotency: lookup precedes re-resolution and identical replay returns the same run, grant, reservations, work, dispatch, required event/run-stream positions, and outbox identity after route/policy changes.
- [ ] Atomicity: one success commits every Section 21.4 resource, generic event, required run/tenant-audit position, and outbox row; every injected failure commits none.
- [ ] No execution: acceptance creates no attempt, execution, session, execution step, model call, provider dispatch, or queue-owned business truth.
- [ ] Event assertions consume only the dependencies patched by 001S and do not invent an event ID, envelope, encoding, append function, or stream allocator.

## Acceptance criteria

- [ ] The parent integration artifact and every leaf-owned boundary artifact exist at the named boundary, and all required leaves are hard dependencies.
- [ ] `A-079` and `A-DB-037` are direct hard dependencies of the schema, command, parent, and focused test tickets.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md)
- [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md)
- [`B-API-010`](b-api-010-implement-post-v1-queries.md)
- [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md)
- [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-6.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-089 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-089 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
