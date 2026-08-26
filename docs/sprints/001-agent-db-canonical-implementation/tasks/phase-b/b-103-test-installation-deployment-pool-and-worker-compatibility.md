---
id: B-103
phase: B
stage: 2
executionPhase: B
kind: implementation-test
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
  - B-094
  - B-API-006
  - B-CMD-035
  - B-DB-024
unlocks:
  - B-083
  - B-085
parent: B-085
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-103: Test installation, deployment, pool, and worker compatibility

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-024`](b-db-024-implement-installations-deployments-pools-and-worker-identities.md), [`B-CMD-035`](b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md), [`B-API-006`](b-api-006-implement-installation-deployment-pool-and-worker-resources.md), [`B-094`](b-094-implement-pool-worker-authentication-adapter.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.4, 7.6, 20.1, 20.3, 21.1-21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)

## Objective

Own the cross-boundary two-tenant shared-pool fixture and prove installation-principal, exact-route, compatibility, worker authentication/revocation, and no-caller-tenant invariants.

## Canonical semantics

- The full fixture crosses real HTTP, typed commands/unit of work, PostgreSQL, and production worker authentication; boundary-local behavior remains in leaf suites.
- Each tenant installation owns one same-tenant `agent` principal and one selected immutable version. Two compatible tenant deployments may share a platform pool but retain distinct exact route tuples.
- The asserted route tuple is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)` at every durable and public seam.
- A worker authenticates to platform worker/pool context only. The shared-pool claim handoff has no caller tenant, principal, installation, deployment, or version; canonical claim derives those values later.

## Owned artifacts

- `tests/stage2/deployment.test.ts`
- `tests/stage2/fixtures/deployment/two-tenant-shared-pool.fixture.ts`
- `tests/stage2/fixtures/deployment/compatibility-race-matrix.fixture.ts`

## Implementation requirements

1. Build two tenants, two agent principals/installations, two immutable versions including one incompatible version, compatible/incompatible pools, deployments, and active/rotated/revoked worker identities with explicit IDs.
2. Exercise real administration routes, typed command/UoW adapter, schema, and production worker authenticator; assert public DTOs and durable tuple/revision/credential state.
3. Use deterministic barriers for installation selected-version versus deployment creation, deployment transition versus route read, and worker authentication versus credential rotation/revocation.
4. Run mutations for each principal/tuple compatibility constraint, no-caller-tenant contract, credential generation/revocation check, CAS lock, and historical-route immutability.

## Required test cases

- [ ] Create two valid tenant installation principals and deployments sharing one compatible platform pool; assert distinct seven-element route tuples in database, command, and HTTP results.
- [ ] Reject non-agent/cross-tenant principals, duplicate active bindings, revoked/uninstalled installation, selected-version/definition mismatch, pool pinned to another version/definition, incompatible runtime/region/policy, and worker/pool mismatch.
- [ ] Authenticate the active worker with no tenant input; reject any claim-auth request/handoff carrying caller tenant/principal/installation/deployment/version and prove auth creates no tenant membership.
- [ ] Rotation/revocation makes the prior credential generation unusable; authentication-versus-revocation and version-selection/deployment races produce one current winner and preserve all previously pinned tuples.
- [ ] Identical command replay is stable, changed selected-version/route commitment conflicts, and every named compatibility/auth/CAS/no-caller-tenant mutation is killed.
- [ ] Responses, logs, durable state, and generated contracts contain no raw credential/provider type; cross-tenant errors reveal no hidden route or worker existence.

## Acceptance criteria

- [ ] This ticket owns the only full cross-boundary Family 2 fixture and hard-depends on every schema, command, HTTP, and authentication-adapter leaf.
- [ ] Installation principal, exact route tuple, shared-pool isolation, incompatibility negatives, no-caller-tenant shape, worker revocation, and concurrency races are asserted in returned and durable state.
- [ ] The mutation matrix identifies and kills every compatibility, authority, tuple immutability, credential generation/revocation, and CAS protection.
- [ ] Provider secrets/types remain outside canonical/public contracts and state.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/deployment.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-103 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-103 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
