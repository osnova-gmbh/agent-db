---
id: B-095
phase: B
stage: 2
executionPhase: B
kind: adapter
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

# B-095: Implement external control-plane snapshot adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-025`](b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-104`](b-104-test-snapshot-revision-tombstone-and-offline-dispatch.md), [`B-API-007`](b-api-007-implement-control-plane-snapshot-acceptance-resources.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.7, 8.7, 20.1, 20.3, 21.2, 21.5, 23.1, 23.3, 24.3-24.4, 27.5, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md)

## Objective

Implement a replaceable authenticated-ingress normalization adapter for external snapshot events; it is never a runtime policy source or second truth.

## Canonical semantics

- `ExternalControlPlaneSnapshotNormalizerPort` accepts one authenticated, bounded external event envelope and returns only provider-neutral tenant/source identity, stable event ID, source revision, effective interval, normalized entitlement/quota inputs, content hash, and tombstone/restore intent.
- The adapter verifies source authenticity/envelope integrity, maps stable external identities, validates and canonicalizes policy/pricing units, recomputes content commitment, and preserves source revision/event exactly. It does not choose the current head or decide monotonic acceptance.
- Duplicate/out-of-order semantics, tombstone dominance, cutover authority, and immutable acceptance remain database-command decisions. The adapter has no canonical writer, durable policy cache, current-head projection, dispatch read method, or fallback truth.
- Provider credentials, webhook/client SDK types, raw envelopes, and provider-specific price/entitlement types remain inside the production adapter/deployment wiring and never enter application/public contracts or canonical state.

## Owned artifacts

- Application port: `packages/application/src/ports/control-plane-snapshots.ts`
- Deterministic fake implementation: `packages/test-support/src/fakes/fake-control-plane-snapshot-normalizer.ts`
- Production implementation: `packages/api/src/internal/control-plane-snapshot-adapter.ts`
- Conformance fixtures: `tests/stage2/fixtures/control-plane/normalization.fixture.ts`
- Adapter test: `tests/stage2/control-plane-snapshots.adapter.test.ts`

## Implementation requirements

1. Define only authenticated event normalization in the application port; do not expose an external fetch, current-entitlement lookup, cache, repository, billing client, or dispatch-policy interface.
2. Make the fake model valid entitlement/quota/tombstone/restore envelopes plus bad auth, bad hash, malformed units, unknown mapping, duplicate, timeout, and unavailable outcomes deterministically.
3. Make the production adapter use supported provider/webhook APIs only inside its module, map to provider-neutral values, recompute canonical content hash, and return one immutable acceptance input without writing state.
4. Run one conformance matrix against fake and production implementations; normalize failures without fabricating source identity/revision/content or retrying a non-idempotent intake invisibly.

## Required test cases

- [ ] Fake and production adapters normalize valid entitlement, quota, tombstone, and higher-revision restore fixtures to byte-identical provider-neutral acceptance inputs.
- [ ] Both reject bad source authentication, tampered envelope/content hash, malformed/overflowing units, ambiguous/unknown tenant-source mapping, unsupported provider version, and over-limit input with stable errors.
- [ ] Duplicate or out-of-order fixtures preserve their original event/revision/commitment and are passed to the command unchanged; the adapter never labels one current, mutates a head, or suppresses a tombstone.
- [ ] Timeout/interruption/unavailable injection yields no normalized success or cached policy; port/export/log/state scans contain no credential, raw provider envelope/type, fetch-current method, or dispatch dependency.
- [ ] Mutation probes that skip source auth, identity mapping, canonical unit normalization, content-hash recomputation, revision/event preservation, redaction, or the no-runtime-read architecture check make the adapter test fail.

## Acceptance criteria

- [ ] The named application port, deterministic fake source, production source, fixture, and test exist and pass one normalization conformance contract.
- [ ] Adapter tests run without HTTP, canonical database writes, or dispatch and prove the seam ends at provider-neutral acceptance input.
- [ ] External adapter/cache state can never satisfy admission/dispatch; only the accepted canonical head can.
- [ ] Provider credentials/types/raw envelopes remain adapter-internal and every auth/normalization/commitment/redaction/no-second-truth mutation is killed.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/control-plane-snapshots.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-095 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-095 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
