---
id: B-084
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
  - B-093
  - B-102
  - B-API-005
  - B-CMD-034
  - B-DB-023
unlocks:
  - A-086
  - A-API-006
  - B-077
  - B-083
  - B-085
  - B-087
  - B-089
  - B-094
  - B-096
  - B-098
  - B-101
  - B-103
  - B-107
  - B-API-006
  - B-API-010
  - B-API-013
  - B-CMD-035
  - B-CMD-037
  - B-DB-024
  - B-DB-026
  - B-DB-028
  - B-DB-031
  - D-044
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-084: Integrate governed publishers, stable definitions, and immutable agent versions

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-DB-023`](b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md), [`B-CMD-034`](b-cmd-034-implement-publication-lifecycle-commands.md), [`B-API-005`](b-api-005-implement-publication-resources.md), [`B-093`](b-093-implement-signed-publication-bundle-verification-adapter.md), [`B-102`](b-102-test-publication-identity-signing-and-immutability.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-094`](b-094-implement-pool-worker-authentication-adapter.md), [`B-096`](b-096-implement-grant-filtered-run-artifact-transfer-adapter.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-103`](b-103-test-installation-deployment-pool-and-worker-compatibility.md), [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-006`](b-api-006-implement-installation-deployment-pool-and-worker-resources.md), [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-035`](b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md), [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-024`](b-db-024-implement-installations-deployments-pools-and-worker-identities.md), [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5, 20.1, 20.3, 21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Compose the schema, typed command/unit-of-work, HTTP, signed-bundle verifier, and focused implementation-test leaves into one governed publication path without duplicating any leaf-owned behavior.

## Canonical semantics

- `(publisher_key, stable_key)` is the stable wire, manifest, repository, and import/export identity. `publisher_key` and `stable_key` are immutable, while database UUIDs remain internal identities.
- A version is uniquely identified within its definition by semantic version and commits immutable code, package, image, manifest, and dependency digests; runtime and SDK compatibility; signer key/version; signature; checksum; and publication event.
- `publish_agent_version` accepts only a bundle verified against the active publisher's governed signing policy and exact accepted signer-key version. A free-text publisher label, manifest assertion, or tenant-local `agents` row never grants authority.
- Publisher or signer revocation blocks new publication immediately. It does not rewrite, delete, or re-sign a historical published version; deprecation or retirement only changes eligibility for new selection.
- Tenant-authored definitions use an authorized tenant-owned `publishers` row and this same global publication path. There is no parallel tenant logical-agent authority.

## Parent-owned integration artifact

- `tests/stage2/family-1.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/023_publication.sql`
- `core.publishers`, `core.agent_definitions`, and `core.agent_versions`
- `tests/stage2/publication.schema.test.ts`
- `packages/db-core/migrations/phase-b/034_publication_commands.sql`
- `register_publisher`, `transition_publisher`, `rotate_publisher_key`, `register_agent_definition`, `publish_agent_version`, `deprecate_agent_version`, and `retire_agent_version`
- `tests/stage2/publication.commands.test.ts`
- `packages/contracts/src/v1/publication.ts`
- `packages/api/src/routes/v1/publication.ts`
- `/v1/publishers`, `/v1/agent-definitions`, and immutable version resources
- `tests/stage2/publication.api.test.ts`
- `packages/contracts/src/publication/verified-bundle.ts`
- `packages/module-kit/src/publication/verify-agent-version.ts`
- `packages/deployment/src/wiring/publication-bundle-verifier.ts`
- `tests/stage2/fixtures/publication/bundles/`
- `tests/stage2/publication.adapter.test.ts`
- `tests/stage2/publication.test.ts`
- `tests/stage2/fixtures/publication/export-import.fixture.json`
- `tests/stage2/fixtures/publication/revoked-and-malicious.fixture.ts`

## Implementation requirements

1. Compose the HTTP use case with the deployment-injected pure `module-kit`
   validator, provider-neutral `contracts` commitment, and publication command
   inside `ApiRequestUnitOfWorkPort`; API/application code must not import
   `module-kit`, and the parent must not reimplement cryptography, SQL
   invariants, or HTTP mapping.
2. Carry one verifier-produced bundle commitment through the typed command so the bytes verified are exactly the checksum, signature, signer version, and manifest commitments persisted by publication.
3. Keep provider/crypto-library types, private material, and credentials inside deployment/adapter internals; canonical state and public contracts expose only governed key versions, public verification metadata, commitments, and stable results.
4. Run the family fixture across every leaf and prove rollback leaves no definition/version/event/outbox residue when verification or authority fails.

## Required test cases

- [ ] Publish the trusted `acme/process-modeler@1.0.0` fixture through HTTP, verifier, unit of work, and SQL, then export/import it and resolve the same `(publisher_key, stable_key)` with a different database UUID.
- [ ] Reject duplicate stable identities, invalid owner-kind foreign keys, free-text or tenant-local agent authority, malicious archives/manifests, tampered digest/checksum/signature bytes, untrusted keys, revoked keys, and revoked publishers without durable partial effects.
- [ ] After publication, direct and command-mediated mutation of every committed identity/content/signing field fails; deprecate/retire and publisher revocation preserve historical attribution and checksum.
- [ ] Two concurrent publishes of one definition/semantic version produce one immutable row and one stable loser result; identical idempotency replay returns the original result and changed commitment returns `idempotency_conflict`.
- [ ] Mutation probes that remove stable-key uniqueness, signer trust/revocation, manifest/checksum verification, or published-row immutability make `tests/stage2/family-1.integration.test.ts` fail.

## Acceptance criteria

- [ ] Every required leaf is a hard dependency and the parent owns only `tests/stage2/family-1.integration.test.ts` plus cross-boundary fixture composition.
- [ ] One verified bundle commitment is observable in the immutable version row, typed command result, and HTTP response without exposing signing secrets or adapter-specific types.
- [ ] Publication and revocation semantics remain governed globally and no tenant-local agent row or caller label can become publication authority.
- [ ] The integration test is mutation-sensitive for identity uniqueness, immutable content, signer trust/revocation, and manifest/checksum/signature verification.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-023`](b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md)
- [`B-CMD-034`](b-cmd-034-implement-publication-lifecycle-commands.md)
- [`B-API-005`](b-api-005-implement-publication-resources.md)
- [`B-093`](b-093-implement-signed-publication-bundle-verification-adapter.md)
- [`B-102`](b-102-test-publication-identity-signing-and-immutability.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-1.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-084 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-084 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
