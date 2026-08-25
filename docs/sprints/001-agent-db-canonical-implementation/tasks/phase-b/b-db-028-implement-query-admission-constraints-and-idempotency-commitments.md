# B-DB-028: Implement query-admission constraints and idempotency commitments

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`A-079`](../phase-a/a-079-create-idempotency-records-keyed-by-tenant-principal-operation-and-key.md), [`A-DB-037`](../phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)
**Unlocks:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5-7.7, 21.2, 21.4, 21.6, 23.3, 24.3-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)

## Objective

Implement the database schema boundary for deterministic route selection and atomic query acceptance.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 6: Deterministic route selection and atomic query acceptance.
- A request normally selects an authorized `installationId`; bare `(publisherKey, stableKey)` selection is resolved only by a server-owned versioned policy to exactly one active installation/deployment/version/compatible pool. Zero candidates is `route_not_found`; multiple candidates is `ambiguous_route`, with no durable acceptance side effect.
- The raw request commitment covers caller-controlled semantic input and excludes server-derived route/current policy state. The accepted commitment pins the resolved tuple and every route, entitlement, quota, pricing, exchange-rate, and policy version.
- Idempotency lookup and request-commitment comparison happen before route/policy resolution. Identical replay returns the original accepted resources even after route/policy changes; changed input conflicts; revoked disclosure returns nonleaking `permission_denied` without destroying the internal idempotency result.
- This schema leaf extends the existing `A-079`/`A-DB-037` idempotency aggregate with accepted-result commitments only. It owns no event identity, event encoding, or stream allocator; 001S owns the exact dependency patch for this file.

## Owned artifacts

- `packages/db-core/migrations/phase-b/028_query_admission_constraints.sql`
- accepted-result commitment constraints and tenant-preserving references from idempotency to the accepted run, grant, reservations, run-only work, preidentified dispatch, and outbox result
- `tests/stage2/query-admission.schema.test.ts`

## Implementation requirements

1. Create one forward-only checksummed migration containing only accepted-result commitment columns/rows, tenant-preserving references, checks, indexes, forced RLS, ownership, and grants.
2. Bind raw request commitment and accepted result to the existing idempotency scope/principal/operation/key and pin every resolved identity and immutable route/policy/snapshot version without adding an execution reference.
3. Constrain one accepted result to its run, submitter grant, usage/occupancy reservations, run-only work, preidentified dispatch, required stream-position references, and outbox identity. Do not define the event or run-stream schema owned by 001S.
4. Test the migration with direct SQL as the least-privileged database role; use owner-only setup helpers only to seed prerequisite rows and deny base-table DML, ownership, `BYPASSRLS`, and cross-tenant inference.

## Required test cases

- [ ] Direct SQL creates one valid raw/accepted commitment bound to an `A-DB-037` idempotency record and the exact accepted run, grant, reservations, work, dispatch, required position references, and outbox identity.
- [ ] Constraints reject cross-tenant or mismatched accepted-resource references, mutable server-derived fields in the raw commitment, missing immutable pins, and any execution identity or execution foreign key.
- [ ] Reusing one idempotency identity with a different raw commitment or a second accepted result fails; the original accepted references remain immutable.
- [ ] The least-privileged role cannot mutate or select commitment/base tables directly, bypass RLS, infer a foreign result, or write a partial accepted graph through unapproved SQL.
- [ ] Catalog assertions prove all accepted-result checks, references, indexes, forced-RLS settings, owners, and grants after fresh and repeated migration.
- [ ] The test consumes event/run-stream objects only after 001S patches this file and never defines an S-owned event ID, event envelope, encoding, append function, or stream allocator.

## Acceptance criteria

- [ ] The named migration owns only query-admission commitment schema and hard-depends on both `A-079` and `A-DB-037`.
- [ ] `query-admission.schema.test.ts` executes direct least-privileged SQL and fails when any idempotency, tenant, accepted-resource, immutable-pin, no-execution, RLS, ownership, or grant constraint is removed.
- [ ] No `accept_query` command, route resolver, HTTP behavior, full acceptance fixture, or event/run-stream definition is implemented in this leaf.
- [ ] No production SQL is duplicated outside the migration owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/query-admission.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-028 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-028 typecheck failed.' }
```

## Handoff

Record the exact migration checksum, `A-079`/`A-DB-037` references, accepted-result constraints, least-privileged direct-SQL results, command exit codes, and the 001S dependency blocker if unresolved. A prose-only or skipped-test handoff is incomplete.
