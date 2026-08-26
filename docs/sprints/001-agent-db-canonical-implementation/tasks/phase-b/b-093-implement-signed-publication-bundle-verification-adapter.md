---
id: B-093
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
  - B-DB-023
unlocks:
  - B-083
  - B-084
  - B-102
  - B-API-005
parent: B-084
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-093: Implement signed publication-bundle verification adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-023`](b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-102`](b-102-test-publication-identity-signing-and-immutability.md), [`B-API-005`](b-api-005-implement-publication-resources.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5, 20.1, 20.3, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)

## Objective

Implement a pure `module-kit` signed-publication-bundle validator plus
deployment wiring that returns one deterministic provider-neutral commitment
and owns no publication state or authority.

## Canonical semantics

- The public `module-kit` validator accepts bounded bundle bytes plus a
  provider-neutral governed publisher-key-policy snapshot. It returns the exact
  `(publisher_key, stable_key)`, semantic version, manifest contract, all
  content/dependency digests, checksum, signer key/version, and verified
  signature commitment.
- The production validator checks archive safety, manifest schema/canonical
  encoding, identity consistency, every declared digest, whole-bundle checksum,
  signature, accepted key version, and trust/revocation state before returning
  success.
- Malformed, oversized, path-traversing, duplicate-entry, tampered, malicious, unknown-signer, untrusted-signer, and revoked-key fixtures fail deterministically and produce no synthetic authority or canonical write.
- The contract/result contains no crypto-library/provider SDK type, private key,
  credential, or database row. `module-kit` depends only on `contracts` and
  must not import `application`; `deployment` alone wires the validator into
  the API composition root. Database commands remain the sole publication
  writer.

## Owned artifacts

- Provider-neutral commitment contract:
  `packages/contracts/src/publication/verified-bundle.ts`
- Public validator API and production implementation:
  `packages/module-kit/src/publication/verify-agent-version.ts`
- Composition-root wiring:
  `packages/deployment/src/wiring/publication-bundle-verifier.ts`
- Conformance fixtures: `tests/stage2/fixtures/publication/bundles/`
- Validator/architecture test: `tests/stage2/publication.adapter.test.ts`

## Implementation requirements

1. Define only the provider-neutral immutable `VerifiedPublicationBundle`
   contract and pure module-kit validation function; do not expose a generic
   crypto, archive, key-store, repository, or application port.
2. Build deterministic signed/tampered fixture generators for trusted,
   tampered-checksum, tampered-manifest, untrusted-signer, revoked-key,
   malicious-archive, timeout, and unavailable outcomes without introducing a
   second production implementation.
3. Make the production validator use pinned supported archive/schema/crypto
   APIs, bounded streaming, constant-time signature checks where applicable,
   and trusted key-policy input; it performs no network call while a database
   transaction is held.
4. Wire the validator only in `deployment`, normalize failures to stable
   contract errors, and enforce the permitted `database → module-kit` and
   `deployment → module-kit` edges with an architecture test.

## Required test cases

- [ ] Repeated production validation returns a byte-identical provider-neutral
      commitment for `trusted.fixture.json`, including stable pair, semantic
      version, manifest/digests, checksum, signer key/version, and signature
      commitment.
- [ ] The validator rejects `tampered-checksum`, `tampered-manifest`,
      `untrusted-signer`, `revoked-key`, `malicious-path-traversal`,
      `duplicate-entry`, malformed, and over-limit fixtures with stable errors.
- [ ] Reordering equivalent manifest keys produces the documented canonical commitment; changing any identity, manifest field, payload byte, dependency digest, signer key version, or signature changes verification outcome.
- [ ] Timeout/interruption/unavailable injection never returns a verified value, retains secret material, writes canonical state, or retries across an unsafe boundary.
- [ ] Mutation probes that skip one digest, checksum, signature, signer trust/revocation, manifest schema, identity-consistency, or archive-safety check make the adapter conformance test fail.

## Acceptance criteria

- [ ] The contract, pure module-kit production validator, deployment wiring,
      deterministic fixtures, and architecture test exist; no application port
      or fake production authority is introduced.
- [ ] The validator test is independently executable with in-memory key-policy
      fixtures and no HTTP server or canonical database write.
- [ ] Architecture assertions prove `module-kit` imports only `contracts`,
      never `application`, and only permitted database/deployment composition
      edges consume the validator.
- [ ] Application/public contracts and canonical state contain no provider/crypto SDK types, raw credentials, or private signing material.
- [ ] The verifier establishes evidence only; active publisher/key authority and immutable publication remain command/database decisions.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/publication.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-093 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-093 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
