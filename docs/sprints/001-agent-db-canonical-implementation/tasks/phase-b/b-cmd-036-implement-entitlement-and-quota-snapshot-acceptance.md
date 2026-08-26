---
id: B-CMD-036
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
  - B-085
  - B-DB-025
unlocks:
  - B-083
  - B-086
  - B-104
  - B-API-007
parent: B-086
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-CMD-036: Implement entitlement and quota snapshot acceptance

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-025`](b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-104`](b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md), [`B-API-007`](b-api-007-implement-control-plane-snapshot-acceptance-resources.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.7, 8.7, 20.1, 20.3, 21.2, 21.5, 23.1, 23.3, 24.3-24.4, 27.5, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md)

## Objective

Implement typed snapshot acceptance and current-accepted-policy queries through the request-unit-of-work boundary.

## Canonical semantics

- Own typed `accept_entitlement_snapshot` and `accept_quota_policy_snapshot` commands plus `get_current_accepted_admission_snapshots` for admission/dispatch consumers.
- Acceptance takes only an authenticated provider-neutral normalized envelope: tenant/source identity, stable source event, source revision, effective interval, normalized policy/pricing input, content hash, tombstone/restore intent, and cutover writer revision.
- Under one lock/transaction, identical stable-event/content replay returns the accepted result; lower revision or equal conflicting content returns a stable conflict and cannot move the head; tombstone restore requires a higher revision.
- The current query uses the trusted database clock and fails closed with `policy_denied` when entitlement or quota head is absent, not yet effective, expired/stale, tombstoned/revoked, mismatched, or not written by the current cutover authority.
- Neither command nor query calls an external control plane, trusts an adapter cache/current-head claim, or accepts raw provider credentials/types.
- Snapshot acceptance uses `begin_request` with an authenticated synchronization
  service principal. It must reject pool-worker authority and claim-derived
  attempt context; pool workers may only consume the accepted result through
  later claim/attempt-bound commands.

## Owned artifacts

- `packages/db-core/migrations/phase-b/036_snapshot_acceptance_commands.sql`
- `packages/application/src/commands/control-plane-snapshots.ts`
- `packages/db-core/src/api/control-plane-snapshot-command-adapter.ts`
- `accept_entitlement_snapshot`, `accept_quota_policy_snapshot`, and `get_current_accepted_admission_snapshots`
- `tests/stage2/fixtures/control-plane/command.fixture.ts`
- `tests/stage2/control-plane-snapshots.commands.test.ts`

## Implementation requirements

1. Define provider-neutral application inputs/results and matching SQL
   signatures; establish `begin_request`, the authenticated synchronization
   service, and sole-writer cutover context on the same unit-of-work connection,
   and explicitly reject pool-worker authority.
2. Lock idempotency/source event and authenticated service before stable snapshot scope/current heads in Section 21.2 order; compare source revision, commitment, tombstone, and cutover CAS before insertion/head movement.
3. Atomically insert the immutable revision, move the eligible head, append accepted evidence/event/outbox, and store idempotency result; roll back every effect on conflict.
4. Grant only named `EXECUTE`/bounded query access to synchronization and runtime consumers. Current-admission reads return immutable revision IDs/hashes and normalized limits, never an external client/cache or provider payload.

## Required test cases

- [ ] Invoke both acceptance commands through `ApiRequestUnitOfWorkPort` for revisions 10 and 11 and assert immutable rows, current heads, accepted event/outbox, and provider-neutral typed results in one transaction.
- [ ] A valid pool-worker identity/attempt token cannot accept or restore a
      snapshot, move a current head, or change cutover authority; only the
      authenticated synchronization service principal established by
      `begin_request` may invoke those commands.
- [ ] Identical event/content replay returns the original result; reused event or equal revision with changed normalized commitment, lower revision, invalid hash, unauthorized source/writer, and restore not above tombstone return stable conflicts with no head/evidence change.
- [ ] Concurrent out-of-order deliveries and tombstone/restore schedules preserve all accepted rows and move each head exactly once to the highest eligible revision.
- [ ] `get_current_accepted_admission_snapshots` returns the exact current pair at a controlled database clock and fails closed for absent, future, expired/stale, tombstoned/revoked, scope-mismatched, or cutover-invalid heads.
- [ ] An external adapter set to throw is never called by the current query; mutation probes for lock order, monotonicity, tombstone dominance, idempotency-before-resolution, trusted clock, fail-closed checks, or one-transaction atomicity make the command test fail.

## Acceptance criteria

- [ ] Command/query tests run with typed normalized inputs and a supplied unit of work, without HTTP or production external-control-plane adapter.
- [ ] Monotonic immutable acceptance, idempotency, tombstones, higher-revision restore, cutover authority, trusted-clock freshness, and fail-closed current reads are directly asserted.
- [ ] Dispatch/admission can consume only immutable accepted revision IDs/hashes/limits and no command/query has a synchronous external read path.
- [ ] Mutation-sensitive checks kill every revision/head/tombstone/idempotency/freshness/cutover/UoW protection.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/control-plane-snapshots.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-036 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-036 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
