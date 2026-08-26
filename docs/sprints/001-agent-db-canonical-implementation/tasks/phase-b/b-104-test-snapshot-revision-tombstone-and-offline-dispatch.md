---
id: B-104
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
  - B-085
  - B-095
  - B-API-007
  - B-CMD-036
  - B-DB-025
unlocks:
  - B-083
  - B-086
parent: B-086
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-104: Test snapshot revision, tombstone, and offline-resolution behavior

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-025`](b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md), [`B-CMD-036`](b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md), [`B-API-007`](b-api-007-implement-control-plane-snapshot-acceptance-resources.md), [`B-095`](b-095-implement-external-control-plane-snapshot-adapter.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.7, 8.7, 20.1, 20.3, 21.2, 21.5, 23.1, 23.3, 24.3-24.4, 27.5, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md)

## Objective

Own the Family 3 revision/tombstone/outage fixture and prove monotonic
immutable acceptance plus a fail-closed accepted-snapshot resolution seam.

## Canonical semantics

- The fixture crosses production normalization, authenticated internal HTTP,
  typed acceptance/current-head UoW, PostgreSQL, and a recording
  accepted-snapshot resolution consumer.
- Accepted entitlement/quota revisions are immutable and heads move monotonically by stable source identity/revision. Tombstones dominate delayed/equal events until a higher-revision restore.
- At a controlled database clock, the accepted-snapshot resolution seam fails
  closed if either required head is absent, future, expired/stale,
  tombstoned/revoked, scope-mismatched, hash-invalid, or outside the current
  cutover writer.
- With both current accepted heads valid, the seam returns their exact immutable
  revision IDs/hashes while the external adapter is unavailable. This test does
  not require downstream `accept_query` or queue dispatch; `B-107` and `B-077`
  own those progressively complete outage proofs.

## Owned artifacts

- `tests/stage2/control-plane-snapshots.test.ts`
- `tests/stage2/fixtures/control-plane/revision-tombstone.fixture.ts`
- `tests/stage2/fixtures/control-plane/offline-dispatch.fixture.ts`
- `tests/stage2/fixtures/control-plane/fail-closed-policy-matrix.fixture.ts`

## Implementation requirements

1. Build one tenant/installation plus entitlement and quota source streams containing revisions 10/11, duplicates, equal conflicts, older delayed events, tombstones, and explicit higher-revision restores with controlled effectivity.
2. Exercise the real normalizer, internal router, typed command/query UoW,
   migration, and recording accepted-snapshot consumer; assert HTTP results,
   immutable rows/heads/events, and pinned resolution output without creating a
   run, work item, dispatch, outbox publication, or execution.
3. Use deterministic barriers for concurrent 10/11 delivery, duplicate-event conflict, tombstone versus delayed live revision, restore versus older tombstone, and cutover-writer CAS.
4. Force the production normalizer/external client to throw during current-head
   resolution and assert zero calls; run mutations for immutable rows,
   monotonic heads, tombstone dominance, trusted-clock freshness, cutover
   writer, fail-closed behavior, and external-read prohibition.

## Required test cases

- [ ] Accept revision 10 then 11 for both snapshot kinds and prove all revisions remain immutable while each current head and read result identify revision 11/content hash.
- [ ] Identical stable-event/content replay returns the original result; reused event/equal revision with changed commitment and lower revision cannot change rows, heads, accepted events, or outbox.
- [ ] Tombstone/revocation wins over every delayed/equal live event; restore below/equal tombstone fails and explicit higher restore succeeds without deleting history.
- [ ] Concurrent delivery schedules always choose the highest eligible revision once and retain every accepted immutable row; only the current `migration_cutovers` writer can advance a head.
- [ ] Resolution fails closed and returns no eligible pair for every
      absent/future/expired-stale/tombstoned-revoked/mismatched/hash-invalid/
      cutover-invalid matrix entry; no run, work, dispatch, or execution row is
      part of this Family 3 fixture.
- [ ] With a current accepted pair, offline resolution succeeds, returns exact
      revision IDs/hashes, and makes zero external adapter/client calls even
      when that adapter throws; changing fake external state alone cannot
      change the decision.
- [ ] Each named monotonicity/immutability/tombstone/freshness/cutover/fail-closed/no-external-read mutation is killed by the focused suite.

## Acceptance criteria

- [ ] This ticket owns the only full cross-boundary Family 3 fixture and hard-depends on every schema, command/query, HTTP, and normalization-adapter leaf.
- [ ] Immutable revisions, monotonic heads, stable-event idempotency, tombstones/restores, cutover authority, and fail-closed freshness are asserted in returned and durable state.
- [ ] The accepted-snapshot resolution seam proves current canonical state is
      sufficient and external normalization/cache state is neither read nor
      treated as truth; downstream outage dispatch remains owned by
      `B-107`/`B-077`.
- [ ] The mutation matrix identifies and kills every revision/head/tombstone/freshness/cutover/external-read protection; no provider credential/type reaches contracts or state.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/control-plane-snapshots.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-104 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-104 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
