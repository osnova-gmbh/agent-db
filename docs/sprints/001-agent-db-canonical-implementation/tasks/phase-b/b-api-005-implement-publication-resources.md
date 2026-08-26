---
id: B-API-005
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
  - B-093
  - B-CMD-034
unlocks:
  - A-API-006
  - B-083
  - B-084
  - B-102
  - B-API-013
parent: B-084
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-005: Implement publisher, definition, and immutable-version resources

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-034`](b-cmd-034-implement-publication-lifecycle-commands.md), [`B-093`](b-093-implement-signed-publication-bundle-verification-adapter.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-102`](b-102-test-publication-identity-signing-and-immutability.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.5, 20.1, 20.3, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)

## Objective

Implement only the versioned HTTP contracts and routes for publication, with the verifier and command/unit-of-work seams supplied as lower ports.

## Canonical semantics

- HTTP exposes governed `/v1/publishers`, `/v1/agent-definitions`, and immutable version resources using camelCase `(publisherKey, stableKey)`, semantic version, checksum, signer key version, lifecycle, and bounded links.
- Publication routes authenticate and derive platform/tenant authority, validate
  the body, call the composition-injected pure bundle validator through its
  provider-neutral `contracts` shape, and pass the exact verified commitment to
  the typed command in one request unit of work. API code never imports
  `module-kit`; `deployment` supplies the implementation.
- A request cannot create authority with a publisher string, tenant-local agent ID, manifest owner claim, or caller-supplied verification result. Responses never expose bundle internals, private key material, credentials, or adapter-specific types.
- Stable errors from Section 24.4 map without leaking hidden publisher/definition existence; HTTP does not reimplement database uniqueness, immutability, or lifecycle rules.

## Owned artifacts

- `packages/contracts/src/v1/publication.ts`
- `packages/api/src/routes/v1/publication.ts`
- `/v1/publishers`, `/v1/agent-definitions`, and immutable version resources
- `tests/stage2/fixtures/publication/http-ports.fixture.ts`
- `tests/stage2/publication.api.test.ts`

## Implementation requirements

1. Define camelCase request/response schemas once in `contracts`, generate OpenAPI/SDK output, and implement bounded publisher/definition/version create, transition, rotate, publish, deprecate, retire, get, and list routes.
2. Supply deterministic verifier, command/query, authentication, and `ApiRequestUnitOfWorkPort` fakes in the HTTP fixture; API tests must not require PostgreSQL, production crypto, or a real external provider.
3. Require authentication, expected-version/idempotency headers where applicable, explicit upload/body/row/time limits, and keyset pagination. Redact secrets, hidden owner links, and unauthorized existence.
4. Assert each route performs only validation/orchestration and one lower-port invocation; no direct SQL, protected-table DML, hand-authored generated output, or post-response write is allowed.

## Required test cases

- [ ] With supplied lower fakes, valid requests produce the exact camelCase DTO, `Location`/idempotency behavior, bounded links, and status codes for publisher, definition, version publication, deprecation, retirement, key rotation, and publisher revocation.
- [ ] Missing/invalid auth, free-text authority, tenant-local agent authority, malformed/oversized manifests, fake-verifier tamper/untrusted/revoked failures, expected-version conflicts, and hidden-resource access map to stable nonleaking Section 24.4 responses.
- [ ] The publish route passes byte-for-byte the verifier result to the command port and invokes neither command nor unit-of-work commit when verification fails.
- [ ] Collection tests prove keyset cursors and row/byte/time limits; response/log snapshots contain no raw bundle, signature secret, credential, provider type, or hidden owner.
- [ ] Mutation probes that bypass authentication/verifier invocation, accept caller verification fields, mis-map stable errors, or perform a second hidden write make the HTTP test fail.

## Acceptance criteria

- [ ] HTTP tests run against the router with all lower seams supplied and assert method/path/body/header/result/error behavior independently.
- [ ] Generated OpenAPI/SDK drift checks pass from the single contracts source.
- [ ] The router contains no canonical lifecycle/immutability implementation, direct database access, signer credential, or tenant-local authority fallback.
- [ ] Mutation-sensitive request and response assertions cover verifier gating, one-unit-of-work invocation, nonleaking errors, pagination, and redaction.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/publication.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-005 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-005 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
