---
id: B-094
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
  - B-084
  - B-DB-024
unlocks:
  - B-083
  - B-085
  - B-103
  - B-API-006
parent: B-085
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-094: Implement pool-worker authentication adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-024`](b-db-024-implement-installations-deployments-pools-and-worker-identities.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-103`](b-103-test-installation-deployment-pool-and-worker-compatibility.md), [`B-API-006`](b-api-006-implement-installation-deployment-pool-and-worker-resources.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.6, 20.1, 20.3, 21.1-21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)

## Objective

Implement a replaceable pool-worker authenticator that returns a current platform worker/pool identity and can never manufacture tenant context.

## Canonical semantics

- `PoolWorkerAuthenticatorPort` receives API-internal opaque credential material and expected route `poolId`; it returns only current `poolWorkerIdentityId`, `poolId`, credential/key version, and normalized attestation version.
- Authentication checks credential integrity, worker/pool binding, status, validity interval, current credential generation, runtime attestation, and canonical revocation against the current trusted worker record on every request; no cached result may outlive rotation or revocation.
- Missing, malformed, tampered, expired, stale-generation, wrong-pool, unavailable-verifier, and revoked-worker cases fail closed. Authentication output never contains tenant, tenant principal, installation, deployment, or agent version.
- Raw credentials and provider/JWT/crypto SDK types remain inside the production adapter/deployment wiring and are absent from application/public contracts, logs, errors, and canonical state.

## Owned artifacts

- Application port: `packages/application/src/ports/pool-worker-authenticator.ts`
- Deterministic fake implementation: `packages/test-support/src/fakes/fake-pool-worker-authenticator.ts`
- Production implementation: `packages/api/src/auth/pool-worker.ts`
- Conformance fixtures: `tests/stage2/fixtures/deployment/pool-worker-auth.fixture.ts`
- Adapter test: `tests/stage2/pool-worker-auth.adapter.test.ts`

## Implementation requirements

1. Define only worker authentication in the application port; use provider-neutral branded opaque input internally and do not expose a generic identity-provider client or authentication framework type.
2. Make the fake model active, expired, stale-generation, wrong-pool, revoked-during-auth, tampered, timeout, and unavailable outcomes using deterministic barriers and canonical worker snapshots.
3. Make the production adapter verify supported credentials/attestation and consult the trusted canonical worker query boundary for current pool, version, validity, and revocation; it creates no tenant principal/membership and writes no canonical state.
4. Run the same conformance matrix against fake and production implementations, normalize failures to stable nonleaking auth errors, and zeroize/drop raw credential material after verification where supported.

## Required test cases

- [ ] Fake and production adapters authenticate the active fixture to the same provider-neutral worker/pool/credential-version/attestation result.
- [ ] Both reject malformed/tampered/expired credentials, stale credential versions, wrong pool, invalid attestation, unknown worker, and a worker revoked before verification.
- [ ] A deterministic rotate-or-revoke race cannot authenticate an old generation after the canonical winner commits; unavailable verification fails closed rather than trusting cache or caller claims.
- [ ] Port input/output type checks and snapshots prove tenant/principal/installation/deployment/version/provider objects cannot cross the seam; logs/errors contain no credential or hidden worker existence.
- [ ] Mutation probes that skip pool binding, validity, credential generation, attestation, current revocation, fail-closed behavior, or secret redaction make the conformance test fail.

## Acceptance criteria

- [ ] The named application port, deterministic fake source, production source, fixture, and test exist and pass one adapter conformance contract.
- [ ] Adapter tests run with a supplied canonical worker-query fake and no HTTP router, claim transaction, or tenant fixture.
- [ ] Authentication yields only revocation-checked platform worker/pool context; tenant context can arise only from the later canonical claim.
- [ ] Provider credentials/types are confined to adapter/deployment internals and every auth/revocation/concurrency mutation is killed.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/pool-worker-auth.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-094 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-094 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
