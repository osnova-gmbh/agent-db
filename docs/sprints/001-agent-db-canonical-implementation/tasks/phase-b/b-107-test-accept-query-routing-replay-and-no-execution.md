# B-107: Test `accept_query` routing, replay, and no-execution invariant

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-079`](../phase-a/a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md), [`A-DB-037`](../phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)
**Unlocks:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5-7.7, 21.2, 21.4, 21.6, 23.3, 24.3-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)

## Objective

Prove the positive, negative, concurrency, idempotency, authorization, fencing, and recovery behavior for deterministic route selection and atomic query acceptance.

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

- `tests/stage2/accept-query.test.ts`
- `tests/stage2/fixtures/accept-query.ts`
- complete zero/one/many-route, same-key route/policy-change, revoked-grant replay, rollback, race, and no-execution fixtures

## Implementation requirements

1. Build the complete deterministic Family 6 fixture with explicit tenant, principal, publisher, definition, version, installation, deployment, pool, accepted snapshots, idempotency record, run, submitter grant, reservations, run-only work, preidentified dispatch, required positions, and outbox identity.
2. Exercise the public API/command/adapter boundaries and assert both returned contracts and durable PostgreSQL/artifact state.
3. Inject route/policy changes, zero/ambiguous candidates, identical/changed
   replay, grant revocation/restoration, external-control-plane outage,
   exact-limit races, and failure before each atomic write; assert convergence
   or complete rollback.
4. Make the test mutation-sensitive by moving idempotency lookup after resolution, omitting a required accepted resource/stream position, splitting the transaction, weakening route cardinality, or creating an execution.
5. Consume generic event and run/tenant-audit stream seams only after 001S patches this exact file; do not define an event ID, envelope, encoding, append function, or stream allocator here.

## Required test cases

- [ ] Positive control: implement the smallest complete canonical fixture through the public command/query/adapter boundary.
- [ ] Negative: reject zero/ambiguous routes, caller-supplied tenant/deployment/pool/entitlement/pricing, changed commitments, revoked disclosure, and any acceptance result containing an execution.
- [ ] Concurrency: race identical and distinct keys at route/quota/occupancy limits under the global lock order without duplicate resources or deadlock.
- [ ] Idempotency-before-reresolution: mutate the active route and every mutable policy after first acceptance, then prove identical replay performs no resolver call and returns the same run, grant, reservations, work, dispatch, required event/run-stream positions, and outbox identity.
- [ ] Changed raw input under the same key conflicts before route resolution; revoked disclosure returns nonleaking `permission_denied`, restoration reveals the original result, and neither path changes the internal idempotency record.
- [ ] When the external control plane is unavailable, `accept_query` performs no
      synchronous external read and uses the current accepted snapshots to
      commit the same deterministic dispatch intent and outbox result; this test
      does not claim downstream queue publication or worker execution.
- [ ] Failure injected before or after each accepted write rolls back the complete graph; success commits all Section 21.4 resources and generic events with required run and tenant-audit stream positions atomically.
- [ ] Durable negative assertions prove acceptance creates no work attempt, execution, session, execution step, model call, provider dispatch, or queue-owned business truth.
- [ ] Mutation tests fail when lookup occurs after re-resolution, zero/many routes are accepted, a required resource/position is omitted, a partial transaction commits, or any execution is created.
- [ ] Event assertions use only the dependencies supplied by 001S; no S-owned event ID or event/stream implementation is invented in this ticket.

## Acceptance criteria

- [ ] The complete fixture and implementation test exist at the named paths, hard-depend on `A-079` and `A-DB-037`, and exercise every declared Family 6 leaf.
- [ ] HTTP, typed command, adapter result, and durable state agree for positive,
      route-cardinality, replay-before-reresolution, external-control-plane
      outage, revoked/restored disclosure, concurrency, rollback, and
      no-execution cases.
- [ ] Every required mutation fails, and repeated acceptance cannot duplicate usage, occupancy, run, grant, work, dispatch, event positions, or outbox state.
- [ ] The test remains blocked on the exact 001S dependency patch rather than defining event/stream identities locally.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/accept-query.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-107 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-107 typecheck failed.' }
```

## Handoff

Record exact fixture/test files, `A-079`/`A-DB-037` use, resolver-call trace, replay/rollback/race/no-execution and mutation evidence, command exit codes, and the 001S dependency blocker if unresolved. A prose-only or skipped-test handoff is incomplete.
