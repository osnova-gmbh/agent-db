---
id: B-CMD-035
phase: B
stage: 2
executionPhase: B
kind: command-leaf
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
  - B-DB-024
unlocks:
  - A-API-006
  - B-083
  - B-085
  - B-103
  - B-API-006
parent: B-085
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-CMD-035: Implement installation, deployment, pool, and worker commands

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-024`](b-db-024-implement-installations-deployments-pools-and-worker-identities.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-103`](b-103-test-installation-deployment-pool-and-worker-compatibility.md), [`B-API-006`](b-api-006-implement-installation-deployment-pool-and-worker-resources.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.4, 7.6, 20.1, 20.3, 21.1-21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)

## Objective

Implement the typed installation, deployment, pool, and worker commands through the request-unit-of-work boundary, leaving HTTP and credential verification to their leaves.

## Canonical semantics

- Own typed `install_agent_definition`, `select_installation_version`, `transition_agent_installation`, `create_agent_deployment`, `transition_agent_deployment`, `create_deployment_pool`, `transition_deployment_pool`, `register_pool_worker`, `rotate_pool_worker_credential`, and `revoke_pool_worker` inputs/results.
- Installation creates or binds one same-tenant principal whose immutable kind is `agent`; active principal binding is unique and no logical-agent row or manifest claim substitutes for it.
- Deployment commands derive and return the exact `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)` tuple after validating selected-version, pool pin, runtime, region, endpoint, and policy compatibility.
- Worker administration is platform-scoped. Commands persist only provider-neutral credential/key version and normalized attestation metadata, create no tenant membership, and make revocation/rotation visible to subsequent authentication under lock.

## Owned artifacts

- `packages/db-core/migrations/phase-b/035_deployment_commands.sql`
- `packages/application/src/commands/deployments.ts`
- `packages/db-core/src/api/deployment-command-adapter.ts`
- installation/version/transition, deployment, pool, worker registration/rotation/revocation functions from Section 23.2
- `tests/stage2/fixtures/deployment/command.fixture.ts`
- `tests/stage2/deployment.commands.test.ts`

## Implementation requirements

1. Define provider-neutral application command types and matching SQL signatures; establish authenticated platform/tenant principal context and execute the command on one `ApiRequestUnitOfWorkPort` connection.
2. Acquire idempotency and authenticated principal/worker locks before definition, installation, deployment, pool, and version parents in Section 21.2 order; apply expected-version CAS to mutable projections.
3. Atomically commit the exact route/revision, lifecycle evidence/events/outbox, and idempotency result. Version/route changes never update completed historical tuples.
4. Expose only named function `EXECUTE` to the appropriate tenant API or platform worker-admin role; commands never call a credential provider or accept provider SDK objects/raw secrets.

## Required test cases

- [ ] Invoke every typed command through the unit-of-work fixture and assert trusted context, expected version, exact route tuple, provider-neutral worker result, and one atomic event/outbox/idempotency outcome.
- [ ] Reject non-agent/cross-tenant principals, duplicate active operating bindings, inactive/revoked installations, definition/selected-version/pool/runtime/region/policy mismatches, and worker administration by tenant authority.
- [ ] Reject caller-supplied tenant or route elements that disagree with canonical parents; `register_pool_worker` and rotation/revocation never create a principal, tenant membership, or store raw credentials.
- [ ] Deterministic races for selected-version changes, deployment transitions, credential rotation, and revocation produce one CAS winner; completed route tuples and revoked credential generations remain historically unchanged.
- [ ] Identical idempotency replay returns the original typed result, changed selected-version/route/credential-version commitment returns `idempotency_conflict`, and mutation probes for lock/CAS/compatibility/UoW atomicity fail.

## Acceptance criteria

- [ ] The command suite runs with typed inputs and a supplied request unit of work, without HTTP or production worker authentication.
- [ ] Every Section 23.2 command has a versioned signature, exact authority/lock/CAS behavior, stable result/error, and atomic evidence/idempotency assertion.
- [ ] No command accepts caller-derived tenant context for a worker, incompatible tuple elements, a raw credential, or provider-specific type.
- [ ] Mutation-sensitive tests fail when principal binding, tuple compatibility, credential revocation, idempotency-before-resolution, or one-transaction execution is removed.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/deployment.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-035 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-035 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
