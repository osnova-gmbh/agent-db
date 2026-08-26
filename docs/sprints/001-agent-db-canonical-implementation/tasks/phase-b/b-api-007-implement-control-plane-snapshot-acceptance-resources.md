---
id: B-API-007
phase: B
stage: 2
executionPhase: B
kind: api-leaf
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
  - B-CMD-036
unlocks:
  - B-083
  - B-086
  - B-104
  - B-API-013
parent: B-086
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-007: Implement authenticated control-plane snapshot acceptance resources

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-036`](b-cmd-036-implement-entitlement-and-quota-snapshot-acceptance.md), [`B-095`](b-095-implement-external-control-plane-snapshot-adapter.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-104`](b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.7, 8.7, 20.1, 20.3, 21.2, 21.5, 23.1, 23.3, 24.3-24.4, 27.5, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md)

## Objective

Implement only the authenticated internal HTTP acceptance/current-head surface, with normalization and command/query seams supplied.

## Canonical semantics

- `POST /internal/v1/control-plane-snapshots/entitlements:accept` and `POST /internal/v1/control-plane-snapshots/quota-policies:accept` authenticate the synchronization service/source, bound the raw envelope, normalize through the adapter, and invoke one typed acceptance command/UoW.
- Read-only internal current-head projections return provider-neutral accepted revision IDs, source revision/event, effective interval, content hash, tombstone status, and bounded normalized policy; they never return raw provider payloads or credentials.
- HTTP does not decide monotonicity, tombstone restore, freshness, or cutover authority. It maps command/query outcomes to stable Section 24.4 errors and makes no hidden retry/write after response.
- Runtime admission/dispatch does not call these HTTP resources or the external adapter; it uses the canonical current-accepted query seam directly and therefore has no synchronous control-plane read.

## Owned artifacts

- `packages/contracts/src/v1/control-plane-snapshots.ts`
- `packages/api/src/routes/internal/control-plane-snapshots.ts` authenticated service boundary with read-only accepted-head projections
- `tests/stage2/fixtures/control-plane/http-ports.fixture.ts`
- `tests/stage2/control-plane-snapshots.api.test.ts`

## Implementation requirements

1. Define provider-neutral camelCase internal DTOs once in `contracts`, generate schemas where configured, and implement the two accept routes plus bounded current-head reads without hand-editing generated output.
2. Supply deterministic service authentication, normalizer, command/query, clock, and `ApiRequestUnitOfWorkPort` fakes in HTTP tests; no PostgreSQL or real external provider is required.
3. Derive stable source/tenant mapping from authenticated service context, require stable event/idempotency headers, enforce body/row/byte/time limits, and redact credentials, raw envelopes, hidden tenant mappings, and provider details.
4. Assert one normalize-then-command invocation on acceptance, one bounded query on reads, rollback/no command on normalization/auth failure, and no route callable from runtime dispatch as an external fallback.

## Required test cases

- [ ] With supplied lower fakes, each accept route maps a bounded authenticated envelope to the exact normalized typed command and returns the immutable accepted revision/head DTO.
- [ ] Missing/invalid source auth, spoofed tenant/source mapping, malformed/oversized envelope, invalid content hash, reused event with changed commitment, stale/equal conflict, tombstone restore conflict, and cutover denial map to stable nonleaking responses.
- [ ] Current-head reads are bounded/read-only and represent absent, effective, future, expired/stale, tombstoned/revoked, and restored fixtures without calling the external normalizer.
- [ ] Verification of call order/count proves auth precedes normalization, normalization precedes one UoW command, failure performs no command/commit, and response completion performs no hidden write/retry.
- [ ] Mutation probes that trust body identity, bypass normalization, invoke command after rejection, leak raw/provider data, mis-map fail-closed errors, or introduce a dispatch-to-HTTP fallback make the HTTP test fail.

## Acceptance criteria

- [ ] HTTP tests run with all lower seams supplied and independently assert method/path/auth/body/header/result/error behavior.
- [ ] Internal contracts contain only normalized accepted-snapshot data; generated drift passes and no provider credential/type or raw envelope escapes.
- [ ] The router owns no monotonic/tombstone/current-policy truth and is not on the dispatch read path.
- [ ] Mutation-sensitive tests cover trusted source mapping, normalize/command order, one-UoW behavior, read-only heads, stable errors, bounds, and redaction.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/control-plane-snapshots.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-007 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-007 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
