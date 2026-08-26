---
id: B-086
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
  - B-085
  - B-095
  - B-104
  - B-API-007
  - B-CMD-036
  - B-DB-025
unlocks:
  - B-077
  - B-083
  - B-088
  - B-089
  - B-097
  - B-098
  - B-101
  - B-106
  - B-107
  - B-API-009
  - B-API-010
  - B-API-013
  - B-CMD-038
  - B-DB-027
  - B-DB-028
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-086: Integrate accepted entitlement and quota-policy snapshots

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-DB-025`](b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md), [`B-CMD-036`](b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md), [`B-API-007`](b-api-007-implement-control-plane-snapshot-acceptance-resources.md), [`B-095`](b-095-implement-external-control-plane-snapshot-adapter.md), [`B-104`](b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.7, 8.7, 20.1, 20.3, 21.2, 21.5, 23.1, 23.3, 24.3-24.4, 27.5, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Compose snapshot/cutover schema, typed acceptance/current-head commands,
internal HTTP, external normalization adapter, and focused tests into one
accepted operational-policy resolution path.

## Canonical semantics

- AgentDb owns immutable accepted operational entitlement/quota-policy revisions; the external control plane owns commercial desired state but is never a second runtime truth.
- Each revision records stable source identity/event, monotonically increasing source revision, effective interval, exact normalized policy/pricing inputs, content hash, accepted event, and tombstone. One current-head projection selects an immutable accepted revision.
- Equal identical delivery is idempotent; equal conflicting or lower revision cannot move the head. Tombstone/revocation remains dominant until an explicit higher-revision restore is accepted.
- The current accepted-snapshot query seam uses the trusted database clock and
  fails closed when a required head is absent, not yet effective, expired/stale,
  tombstoned, revoked, or outside the sole-writer cutover.
- Later admission, dispatch, and claim consumers receive only that canonical
  result and perform no synchronous external identity/billing/control-plane
  read. `B-107` and `B-077` own the actual outage admission/dispatch proofs;
  `migration_cutovers` names one writer here.

## Parent-owned integration artifact

- `tests/stage2/family-3.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/025_control_plane_snapshots.sql`
- `core.entitlement_snapshots`, `core.quota_policy_snapshots`, current-head
  constraints, and baseline `core.migration_cutovers`
- `tests/stage2/control-plane-snapshots.schema.test.ts`
- `packages/db-core/migrations/phase-b/036_snapshot_acceptance_commands.sql`
- `accept_entitlement_snapshot` and `accept_quota_policy_snapshot`
- `tests/stage2/control-plane-snapshots.commands.test.ts`
- `packages/contracts/src/v1/control-plane-snapshots.ts`
- `packages/api/src/routes/internal/control-plane-snapshots.ts` authenticated service boundary with read-only accepted-head projections
- `tests/stage2/control-plane-snapshots.api.test.ts`
- `packages/application/src/ports/control-plane-snapshots.ts`
- `packages/api/src/internal/control-plane-snapshot-adapter.ts`
- `packages/test-support/src/fakes/fake-control-plane-snapshot-normalizer.ts`
- `tests/stage2/control-plane-snapshots.adapter.test.ts`
- `tests/stage2/control-plane-snapshots.test.ts`
- `tests/stage2/fixtures/control-plane/revision-tombstone.fixture.ts`
- `tests/stage2/fixtures/control-plane/offline-dispatch.fixture.ts`

## Implementation requirements

1. Compose authenticated ingress through `ExternalControlPlaneSnapshotNormalizerPort` and the typed acceptance command inside `ApiRequestUnitOfWorkPort`; the parent does not duplicate normalization or monotonic-head SQL.
2. Expose the canonical current-accepted-snapshot query seam for later
   dispatch/admission consumers. Do not add an external adapter, network client,
   cache, provider fallback, `accept_query`, or queue-dispatch dependency to
   this Family 3 parent.
3. Keep external credentials/envelopes/provider types inside adapter/deployment internals; accepted canonical/public state contains only provider-neutral source identity, revision, normalized policy, commitment, effectivity, event, and tombstone.
4. Run outage and deterministic revision/tombstone/cutover races across all
   leaves, including explicit call-count proof that offline accepted-snapshot
   resolution makes zero external adapter calls.

## Required test cases

- [ ] Accept entitlement and quota revisions 10 and 11 through production normalization, HTTP, typed UoW, and SQL; assert immutable rows and current head at revision 11.
- [ ] Deliver older, duplicate, equal-conflicting, tombstone, delayed pre-tombstone, and higher-revision restore events in adversarial orders; preserve monotonic acceptance and tombstone dominance.
- [ ] With the external adapter forced unavailable, accepted-snapshot
      resolution succeeds using a currently effective pair and returns exact
      immutable revisions; adapter call count remains zero.
- [ ] Resolution fails closed with no eligible pair when either required head
      is absent, not yet effective, expired/stale, tombstoned/revoked,
      hash-invalid, or outside the sole-writer cutover; this family creates no
      run, work item, dispatch, or execution.
- [ ] Mutation probes that permit revision regression, mutable snapshots,
      tombstone resurrection, stale-policy use, external resolution reads, or
      adapter-held truth make `tests/stage2/family-3.integration.test.ts` fail.

## Acceptance criteria

- [ ] Every required leaf is a hard dependency and the parent owns only `tests/stage2/family-3.integration.test.ts` plus cross-boundary fixture composition.
- [ ] Accepted revisions, current heads, cutover authority, and resolution
      output all identify the same immutable source revisions/content hashes.
- [ ] Offline resolution and fail-closed absent/stale/revoked behavior are
      proved without treating the external adapter/cache as runtime truth;
      actual admission/dispatch is explicitly downstream.
- [ ] The integration suite is mutation-sensitive for immutability, monotonicity, tombstones, cutover ownership, freshness, and zero synchronous external reads.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-025`](b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md)
- [`B-CMD-036`](b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md)
- [`B-API-007`](b-api-007-implement-control-plane-snapshot-acceptance-resources.md)
- [`B-095`](b-095-implement-external-control-plane-snapshot-adapter.md)
- [`B-104`](b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-3.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-086 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-086 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
