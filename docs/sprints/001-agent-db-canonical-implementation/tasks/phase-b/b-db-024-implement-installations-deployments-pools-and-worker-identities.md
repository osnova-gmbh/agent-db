---
id: B-DB-024
phase: B
stage: 2
executionPhase: B
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-001
  - B-084
unlocks:
  - A-DB-015
  - A-DB-018
  - A-DB-051
  - A-DB-052
  - B-083
  - B-085
  - B-094
  - B-103
  - B-CMD-035
  - B-DB-018
parent: B-085
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-024: Implement installations, deployments, pools, and pool-worker identities

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-094`](b-094-implement-pool-worker-authentication-adapter.md), [`B-103`](b-103-test-installation-deployment-pool-and-worker-compatibility.md), [`B-CMD-035`](b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.4, 7.6, 20.1, 20.3, 21.1-21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)

## Objective

Implement only the PostgreSQL schema and direct least-privilege checks for tenant installation principals, compatible routes, platform pools, and worker identities.

## Canonical semantics

- `agent_installations` binds tenant, definition, selected immutable version, and one same-tenant principal whose immutable kind is `agent`; active `(tenant_id, principal_id)` bindings are unique.
- `agent_deployments` persists the exact `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)` tuple with tenant/definition/version/installation agreement enforced by composite foreign keys.
- `agent_deployment_pools` is platform-scoped and pins one definition/version plus runtime family, region, routing/capacity policy, status, and health. An incompatible deployment cannot reference it.
- `pool_worker_identities` references only its platform pool and provider-neutral credential/key version, normalized runtime attestation, status, validity, and last-seen metadata. It has no `tenant_id`, tenant-principal, or tenant-membership authority and stores no raw provider credential/type.

## Owned artifacts

- `packages/db-core/migrations/phase-b/024_installations_deployments_pools.sql`
- `core.agent_installations`, `core.agent_deployments`, `core.agent_deployment_pools`, and `core.pool_worker_identities`
- `tests/stage2/fixtures/deployment/schema.fixture.ts`
- `tests/stage2/deployment.schema.test.ts`

## Implementation requirements

1. Create one forward-only checksummed migration containing only the four named tables, exact compatibility keys/checks, status/effective-time rules, indexes, forced RLS where tenant-scoped, ownership, and grants.
2. Use composite candidate keys/FKs so an installation principal is same-tenant and kind `agent`, a selected version belongs to the definition, and every deployment agrees with installation, principal, definition, version, and pinned pool.
3. Use an ephemeral no-login fixture role with minimum direct SQL on these tables to exercise constraints; separately prove runtime roles have no base-table DML, ownership, `BYPASSRLS`, or cross-tenant inference.
4. Make completed route identity immutable. A route/version change must insert a revision or use a protected transition, never mutate historical tuple columns.

## Required test cases

- [ ] Through the ephemeral least-privileged schema role, insert two tenant installations with distinct same-tenant agent principals, one shared compatible pool, two compatible deployments, and one active platform worker.
- [ ] Direct SQL rejects non-agent or cross-tenant installation principals, duplicate active `(tenant_id, principal_id)`, selected version from another definition, and every installation/definition/version/principal/pool/runtime/region mismatch in the exact route tuple.
- [ ] Direct SQL rejects tenant/membership columns on a worker, a worker linked to the wrong pool, invalid validity/status/credential-version shape, and any raw credential/provider-specific payload column detected by catalog assertions.
- [ ] Concurrent inserts/transitions preserve one active installation binding, one current route revision, and one current worker credential version; historical route tuple columns cannot be updated.
- [ ] Runtime roles cannot mutate base tables, and mutation probes that remove any principal/tenant/definition/version/pool compatibility key, uniqueness rule, route immutability guard, or worker platform-scope check make the schema test fail.

## Acceptance criteria

- [ ] The migration and direct PostgreSQL fixture run without HTTP, command, or authentication-adapter setup.
- [ ] Catalog and transaction checks prove the exact tuple FKs/checks, principal kind/scope, pool pin, worker platform scope, route immutability, indexes, RLS, ownership, and grants.
- [ ] Least-privilege and mutation probes fail if runtime DML, cross-tenant inference, incompatible routing, tenant-context worker state, or raw provider credential state becomes possible.
- [ ] This leaf owns no authentication algorithm, command transition, or HTTP behavior.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/deployment.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-024 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-024 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
