---
id: B-085
phase: B
stage: 2
executionPhase: B
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - B-084
  - B-094
  - B-103
  - B-API-006
  - B-CMD-035
  - B-DB-024
unlocks:
  - A-053
  - A-056
  - A-086
  - A-API-006
  - B-027
  - B-029
  - B-038
  - B-042
  - B-043
  - B-049
  - B-077
  - B-083
  - B-086
  - B-087
  - B-088
  - B-089
  - B-090
  - B-095
  - B-096
  - B-097
  - B-098
  - B-099
  - B-101
  - B-104
  - B-106
  - B-107
  - B-108
  - B-API-007
  - B-API-009
  - B-API-010
  - B-API-011
  - B-API-013
  - B-CMD-036
  - B-CMD-037
  - B-CMD-038
  - B-CMD-040
  - B-DB-025
  - B-DB-026
  - B-DB-027
  - B-DB-028
  - B-DB-029
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-085: Integrate tenant installations, deployments, pools, and worker identities

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-DB-024`](b-db-024-implement-installations-deployments-pools-and-worker-identities.md), [`B-CMD-035`](b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md), [`B-API-006`](b-api-006-implement-installation-deployment-pool-and-worker-resources.md), [`B-094`](b-094-implement-pool-worker-authentication-adapter.md), [`B-103`](b-103-test-installation-deployment-pool-and-worker-compatibility.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md), [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-038`](b-038-run-the-pg-boss-public-api-spike-for-deterministic-ids-fetch-touch-compl.md), [`B-042`](b-042-benchmark-tenant-capability-risk-priority-queue-topologies-at-expected-s.md), [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md), [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-095`](b-095-implement-external-control-plane-snapshot-adapter.md), [`B-096`](b-096-implement-grant-filtered-run-artifact-transfer-adapter.md), [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-104`](b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md), [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-007`](b-api-007-implement-control-plane-snapshot-acceptance-resources.md), [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-036`](b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md), [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-025`](b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md), [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md), [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.4, 7.6, 20.1, 20.3, 21.1-21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Compose the installation/deployment schema, typed command/unit-of-work, HTTP, pool-worker authentication, and focused test leaves into one compatible routing family.

## Canonical semantics

- An installation creates or binds exactly one same-tenant principal whose immutable kind is `agent`; that principal is the tenant operating identity and no parallel logical-agent row exists.
- The exact route tuple is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`. Every element is server-derived and compatibility-constrained.
- A deployment binds its installation and selected immutable version to a platform pool that pins the same definition/version plus compatible runtime, region, endpoint, and policy. Route/version changes create a new revision or explicit transition rather than rewriting completed attribution.
- A pool worker authenticates as a revocable platform `pool_worker_identity`, never as a tenant principal. Before claim it has no tenant membership or context; the shared-pool handoff accepts no caller tenant, installation, deployment, principal, or version.

## Parent-owned integration artifact

- `tests/stage2/family-2.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/024_installations_deployments_pools.sql`
- `core.agent_installations`, `core.agent_deployments`, `core.agent_deployment_pools`, and `core.pool_worker_identities`
- `tests/stage2/deployment.schema.test.ts`
- `packages/db-core/migrations/phase-b/035_deployment_commands.sql`
- installation/version/transition, deployment, pool, worker registration/rotation/revocation functions from Section 23.2
- `tests/stage2/deployment.commands.test.ts`
- `packages/contracts/src/v1/deployments.ts`
- `packages/api/src/routes/v1/deployments.ts`
- `/v1/agent-installations`, `/v1/agent-deployments`, `/v1/deployment-pools`, and pool-worker administration
- `tests/stage2/deployment.api.test.ts`
- `packages/api/src/auth/pool-worker.ts`
- `packages/application/src/ports/pool-worker-authenticator.ts`
- `packages/test-support/src/fakes/fake-pool-worker-authenticator.ts`
- `tests/stage2/pool-worker-auth.adapter.test.ts`
- `tests/stage2/deployment.test.ts`
- `tests/stage2/fixtures/deployment/two-tenant-shared-pool.fixture.ts`
- `tests/stage2/fixtures/deployment/compatibility-race-matrix.fixture.ts`

## Implementation requirements

1. Compose only through declared application ports and `ApiRequestUnitOfWorkPort`; do not reimplement schema compatibility, command transitions, HTTP mapping, or worker credential verification.
2. Carry the exact route tuple unchanged from database command/query results into typed HTTP results and the downstream claim handoff.
3. Keep raw worker credentials, authentication-provider SDK types, and provider responses inside deployment/adapter internals. Canonical/public state may retain only provider-neutral worker identity, pool, credential/key version, normalized attestation, validity, and revocation metadata.
4. Run the two-tenant shared-pool fixture and deterministic barriers for selected-version/deployment and credential-rotation/revocation races.

## Required test cases

- [ ] Install the same governed definition for two tenants, bind distinct same-tenant `agent` principals, and route both compatible deployments to one shared platform pool while preserving two exact route tuples.
- [ ] Authenticate an active worker and pass only worker/pool identity into the claim handoff; reject any request or adapter result carrying caller-selected tenant, installation, deployment, principal, or version.
- [ ] Reject non-agent/cross-tenant principals, revoked or uninstalled installations, mismatched selected version/definition/pool/runtime/region/policy, worker-pool mismatch, expired/stale credentials, and revoked workers with no partial route.
- [ ] Concurrent selected-version changes, deployment transitions, worker credential rotations, and revocation/authentication races produce one current winner and never rewrite a previously pinned route.
- [ ] Mutation probes that remove one tuple compatibility FK/check, active principal uniqueness, worker revocation check, or no-caller-tenant shape make `tests/stage2/family-2.integration.test.ts` fail.

## Acceptance criteria

- [ ] Every required leaf is a hard dependency and the parent owns only `tests/stage2/family-2.integration.test.ts` plus cross-boundary fixture composition.
- [ ] The same exact route tuple is asserted in durable state, command result, HTTP response, and downstream worker handoff.
- [ ] Shared-pool worker authentication/revocation remains platform-scoped and cannot manufacture tenant context or tenant membership.
- [ ] The integration suite is mutation-sensitive for principal binding, route compatibility, no-caller-tenant enforcement, and concurrency/revocation races.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-024`](b-db-024-implement-installations-deployments-pools-and-worker-identities.md)
- [`B-CMD-035`](b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md)
- [`B-API-006`](b-api-006-implement-installation-deployment-pool-and-worker-resources.md)
- [`B-094`](b-094-implement-pool-worker-authentication-adapter.md)
- [`B-103`](b-103-test-installation-deployment-pool-and-worker-compatibility.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-2.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-085 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-085 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
