# B-CMD-039: Implement atomic `accept_query`

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-079`](../phase-a/a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md), [`A-DB-037`](../phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md), [`A-081`](../phase-a/a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)
**Unlocks:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5-7.7, 21.2, 21.4, 21.6, 23.3, 24.3-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)

## Objective

Implement the database command/query boundary for deterministic route selection and atomic query acceptance.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 6: Deterministic route selection and atomic query acceptance.
- A request normally selects an authorized `installationId`; bare `(publisherKey, stableKey)` selection is resolved only by a server-owned versioned policy to exactly one active installation/deployment/version/compatible pool. Zero candidates is `route_not_found`; multiple candidates is `ambiguous_route`, with no durable acceptance side effect.
- The raw request commitment covers caller-controlled semantic input and excludes server-derived route/current policy state. The accepted commitment pins the resolved tuple and every route, entitlement, quota, pricing, exchange-rate, and policy version.
- Idempotency lookup and request-commitment comparison happen before route/policy resolution. Identical replay returns the original accepted resources even after route/policy changes; changed input conflicts; revoked disclosure returns nonleaking `permission_denied` without destroying the internal idempotency result.
- This leaf owns one typed `accept_query` command/UoW and its atomic SQL implementation. It uses the exact generic event and run/tenant-audit append seams only after 001S patches this file; it defines no event ID, envelope, encoding, or stream allocator.

## Owned artifacts

- `packages/db-core/migrations/phase-b/039_accept_query.sql`
- `packages/application/src/commands/accept-query.ts`
- `packages/database/src/api/accept-query.ts`
- `core.accept_query` with the Section 21.2 lock order and exact Section 21.4 result
- `tests/stage2/accept-query.commands.test.ts`

## Implementation requirements

1. Define the versioned typed `accept_query` input/result and bind it to trusted principal context through one `ApiRequestUnitOfWorkPort` transaction/connection.
2. First lock/read the `A-079`/`A-DB-037` idempotency identity and compare the raw caller-controlled commitment. Identical replay returns the original accepted result before any route, policy, quota, pricing, or exchange-rate re-resolution; changed input returns `idempotency_conflict`.
3. For a new key, resolve exactly one authorized installation/deployment/version/compatible pool under the server-owned policy, then acquire every remaining lock in Section 21.2 order.
4. Atomically create the accepted commitment and pinned versions, usage-window and active-run reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events with required run and tenant-audit stream positions, and queue-publication outbox row.
5. Create no attempt, execution, session, execution step, model call, or provider dispatch. Zero/ambiguous routes and every failed invariant roll back the entire acceptance graph.
6. Test the typed command and UoW directly through the least-privileged command role; do not require an HTTP router or concrete route-resolver adapter.

## Required test cases

- [ ] A minimal seeded publication/snapshot fixture invokes the typed `accept_query` UoW and commits exactly one accepted result, usage reservation, occupancy reservation, run, submitter grant, run-only work, preidentified dispatch, required event/stream positions, and outbox row.
- [ ] A same-key identical replay after route and policy changes returns every original identity without invoking resolution or adding rows; a changed raw commitment returns `idempotency_conflict`.
- [ ] Zero/ambiguous routes, caller-supplied tenant/deployment/pool/entitlement/pricing, unauthorized installation, exhausted quota/occupancy, and injected append/outbox failure leave no partial acceptance row.
- [ ] Concurrent identical/distinct keys at route, quota, and occupancy limits serialize in global order without duplicate resources, over-admission, or deadlock.
- [ ] Revoked disclosure returns nonleaking `permission_denied` while preserving the internal idempotency result for later restoration.
- [ ] Direct durable-state assertions prove no attempt, execution, session, execution step, model call, or provider dispatch exists after acceptance.
- [ ] Event assertions remain disabled until 001S adds the exact dependency patch; this ticket never invents an S-owned event ID or stream implementation.

## Acceptance criteria

- [ ] The SQL, typed command module, database UoW adapter, and command test exist, and the ticket hard-depends on `A-079`, `A-DB-037`, and `B-DB-028`.
- [ ] `accept-query.commands.test.ts` invokes the typed command/UoW and fails when lookup moves after re-resolution, atomic rollback/lock order is weakened, a required accepted resource/position is omitted, or execution creation is added.
- [ ] Stable typed results contain the exact Section 21.4 identities and no execution ID; all failures leave no partial graph or disclosure.
- [ ] No HTTP routing, concrete route adapter, event identity/encoding, queue send, or provider implementation is owned here.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/accept-query.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-039 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-039 typecheck failed.' }
```

## Handoff

Record exact SQL/typed-command/UoW files and signatures, idempotency-before-reresolution trace, lock/rollback/no-execution assertions, command exit codes, and the 001S dependency blocker if unresolved. A prose-only or skipped-test handoff is incomplete.
