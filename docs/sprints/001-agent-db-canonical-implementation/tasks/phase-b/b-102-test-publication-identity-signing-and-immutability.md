---
id: B-102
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
  - B-093
  - B-API-005
  - B-CMD-034
  - B-DB-023
unlocks:
  - B-083
  - B-084
parent: B-084
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-102: Test publication identity, signing authority, and immutability

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-023`](b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md), [`B-CMD-034`](b-cmd-034-implement-publication-lifecycle-commands.md), [`B-API-005`](b-api-005-implement-publication-resources.md), [`B-093`](b-093-implement-signed-publication-bundle-verification-adapter.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5, 20.1, 20.3, 21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)

## Objective

Own the cross-boundary publication fixture and prove stable identity, governed signing authority, immutable versions, revocation behavior, and malicious-input resistance.

## Canonical semantics

- The complete fixture crosses HTTP, the pure `module-kit` bundle validator,
  typed command/unit of work, and PostgreSQL; boundary-local suites remain
  owned by their leaf tickets.
- Export/import must preserve `(publisher_key, stable_key)` even when publisher/definition UUIDs change, and duplicate stable identity must fail before and after import.
- Publication pins one immutable semantic-version identity and the exact verified checksum, signature, signer key/version, manifest, code/package/image/dependency digests, runtime/SDK compatibility, and publication event.
- Publisher/key revocation blocks new publication without mutating historical rows. Neither a free-text publisher, manifest owner claim, tenant-owned label, nor a tenant-local logical-agent row grants publication authority.
- Every publisher transition, key rotation, and agent-version deprecate/retire
  command requires authorization, expected mutable version, idempotency, and
  serializable concurrency. Historical signer/key attribution and immutable
  publication commitments never change.

## Owned artifacts

- `tests/stage2/publication.test.ts`
- `tests/stage2/fixtures/publication/export-import.fixture.json`
- `tests/stage2/fixtures/publication/revoked-and-malicious.fixture.ts`
- `tests/stage2/fixtures/publication/bundles/`

## Implementation requirements

1. Build the deterministic `acme/process-modeler` fixture with governed platform and tenant-owned publishers, accepted/revoked signer versions, signed bundle bytes, export/import snapshots, and explicit idempotency keys.
2. Exercise the real router, production verifier, typed command/UoW adapter, and PostgreSQL migration; assert returned contracts, immutable rows, publication event/outbox evidence, and complete rollback on failure.
3. Run malicious/tampered/untrusted/revoked fixtures and concurrent
   publish/revoke/duplicate-definition/publisher-transition/key-rotation/
   deprecate/retire schedules with deterministic barriers.
4. Run explicit mutation variants for uniqueness, immutability, every digest/checksum/signature/manifest check, trust/revocation, and authority derivation; a test that survives its corresponding mutation is incomplete.

## Required test cases

- [ ] Publish `acme/process-modeler@1.0.0`, export it, import under new database UUIDs, and resolve the same stable pair and immutable version commitment.
- [ ] Reject duplicate pair creation on both sides of export/import; reject invalid owner-FK combinations, publisher strings, manifest owner claims, and any attempted tenant-local `agents` authority.
- [ ] Reject each tampered checksum/manifest/content/dependency/signature case, malicious archive shape, unknown or untrusted signer, revoked key version, and revoked publisher with no partial definition/version/event/outbox effect.
- [ ] Prove every published commitment is immutable; deprecation, retirement, key rotation, and revocation preserve original checksum/signature/manifest attribution and completed historical selection.
- [ ] Exercise authorized publisher transition and key rotation through expected
      versions; deny unauthorized/stale changes, make concurrent transition/
      rotation versus publication choose one legal outcome, and prove identical
      replay is stable while changed commitment conflicts.
- [ ] Exercise authorized deprecate and retire transitions through expected
      versions; deny illegal/reversed/unauthorized/stale transitions, serialize
      concurrent lifecycle changes, preserve historical signer attribution, and
      prove idempotent replay without rewriting published commitments.
- [ ] Concurrent same-version publication and publication-versus-revocation are serializable; identical replay returns one result and changed commitment returns `idempotency_conflict`.
- [ ] Each named mutation is killed by a focused assertion, including removal of stable-pair uniqueness, signer trust/revocation, manifest verification, one digest/checksum comparison, or published-row immutability.

## Acceptance criteria

- [ ] This ticket owns the only full cross-boundary Family 1 fixture; every schema, command, HTTP, and adapter leaf is a hard dependency.
- [ ] Stable identity, complete immutable version commitment, publish/revoke semantics, malicious/tampered/untrusted denial, and absence of tenant-local authority are all asserted in durable state and public results.
- [ ] The mutation matrix reports the exact invariant each test kills and fails if any mutation survives.
- [ ] No fixture exposes private keys or provider types through canonical/public contracts or durable state.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/publication.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-102 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-102 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
