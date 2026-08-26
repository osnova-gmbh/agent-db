---
id: B-DB-025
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
  - B-085
unlocks:
  - B-083
  - B-086
  - B-095
  - B-104
  - B-CMD-036
  - G-017
  - G-024
  - G-025
  - G-026
  - G-027
  - G-036
parent: B-086
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-025: Implement accepted entitlement and quota-policy snapshots

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-095`](b-095-implement-external-control-plane-snapshot-adapter.md), [`B-104`](b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md), [`B-CMD-036`](b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.7, 8.7, 20.1, 20.3, 21.2, 21.5, 23.1, 23.3, 24.3-24.4, 27.5, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md)

## Objective

Implement the immutable snapshot-revision/current-head PostgreSQL schema, its
baseline sole-writer cutover boundary, and direct least-privilege checks.

## Canonical semantics

- `entitlement_snapshots` and `quota_policy_snapshots` are append-only tenant-scoped revisions keyed by stable source identity and monotonically increasing source revision.
- Every row stores effective interval, exact normalized policy/pricing inputs, content hash, stable source event, accepted event, tombstone/revocation state, and audit timestamps; accepted content cannot update or delete.
- `entitlement_snapshot_heads` and `quota_policy_snapshot_heads` each point to at most one immutable accepted revision per stable source scope and cannot move backward or sideways to an equal conflicting revision.
- A tombstone head cannot be replaced by an older/equal event. Only an explicit higher source revision may restore a live head. No raw external credential, provider payload/type, or cache value is canonical state.
- `migration_cutovers` is the baseline per-tenant/resource-family
  authoritative-writer and rollback boundary. It records source/target systems,
  current writer, source/target watermarks, validation checksum, cutover event,
  rollback eligibility, mutable version, and timestamps; writer changes use
  compare-and-set and no feature flag or deployment order substitutes for it.

## Owned artifacts

- `packages/db-core/migrations/phase-b/025_control_plane_snapshots.sql`
- `core.entitlement_snapshots`, `core.quota_policy_snapshots`,
  `core.entitlement_snapshot_heads`, `core.quota_policy_snapshot_heads`, and
  baseline `core.migration_cutovers`
- `tests/stage2/fixtures/control-plane/schema.fixture.ts`
- `tests/stage2/control-plane-snapshots.schema.test.ts`

## Implementation requirements

1. Create one forward-only checksummed migration containing the two revision
   tables, two current-head tables, and `migration_cutovers`, with exact
   source/revision/content/effectivity/tombstone/writer-CAS constraints, indexes,
   forced RLS, ownership, and grants.
2. Use tenant-preserving FKs from heads to immutable revisions and uniqueness covering tenant, snapshot kind/scope, stable source identity, source revision, and stable source event/content commitment.
3. Use an ephemeral no-login fixture role with minimum direct SQL on these five
   tables to exercise constraints; separately prove runtime roles have no
   base-table DML, ownership, `BYPASSRLS`, or cross-tenant inference.
4. Add database-clock query/index support for current, effective, non-tombstoned heads without embedding external fetch/cache behavior or a second mutable policy copy.

## Required test cases

- [ ] Through the ephemeral least-privileged schema role, insert valid entitlement/quota revisions 10 and 11, point each head to 11, and read the exact normalized content/effectivity/hash by head FK.
- [ ] Direct SQL rejects duplicate source event with changed commitment, duplicate source revision with changed content, invalid hash/effective interval, cross-tenant head/revision links, and a head pointing to the wrong snapshot kind/scope.
- [ ] Direct update/delete of accepted rows fails; direct head regression, equal-conflicting movement, pre-tombstone resurrection, and restore not above the tombstone revision fail.
- [ ] Concurrent head updates preserve all immutable accepted revisions and select exactly one highest valid revision; catalog assertions prove the required unique/FK/check/immutability constraints and current-head indexes.
- [ ] Concurrent cutover compare-and-set attempts select one authoritative
      writer per tenant/resource family, retain watermarks/checksum/event/
      rollback evidence, and reject stale version, cross-tenant, feature-flag,
      or deployment-order authority.
- [ ] Runtime roles cannot mutate base tables, raw provider credential/type columns are absent, and mutation probes for immutability, monotonic head movement, tombstone dominance, tenant preservation, or uniqueness make the schema test fail.

## Acceptance criteria

- [ ] The migration and direct PostgreSQL fixture run without HTTP,
      acceptance-command, normalization-adapter, or dispatch setup and prove
      `migration_cutovers` has exactly one Stage 2 physical owner.
- [ ] Catalog and transaction checks prove immutable revisions, monotonic tenant-preserving heads, stable event/content uniqueness, tombstones, effectivity, indexes, RLS, ownership, and grants.
- [ ] Least-privilege/mutation checks fail if runtime DML, revision regression, stale resurrection, mutable policy copies, cross-tenant links, or provider state becomes possible.
- [ ] Runtime fail-closed and offline-dispatch orchestration remain outside this schema leaf.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/control-plane-snapshots.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-025 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-025 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
