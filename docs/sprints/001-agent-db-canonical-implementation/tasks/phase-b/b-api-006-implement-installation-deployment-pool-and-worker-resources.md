---
id: B-API-006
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
  - B-084
  - B-094
  - B-CMD-035
unlocks:
  - A-API-006
  - B-083
  - B-085
  - B-103
  - B-API-013
parent: B-085
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-006: Implement installation, deployment, pool, and worker resources

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-035`](b-cmd-035-implement-installation-deployment-pool-and-worker-commands.md), [`B-094`](b-094-implement-pool-worker-authentication-adapter.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-103`](b-103-test-installation-deployment-pool-and-worker-compatibility.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 5.3, 7.4, 7.6, 20.1, 20.3, 21.1-21.2, 23.2, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)

## Objective

Implement only the installation/deployment/pool/worker administration HTTP contract and the reusable pool-worker authentication context, with all lower seams supplied.

## Canonical semantics

- Tenant-authorized `/v1/agent-installations` and `/v1/agent-deployments` resources expose the operating principal, selected immutable version, and exact server-derived `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)` route tuple in camelCase; tenant identity comes from authentication, never request route data.
- Platform-admin `/v1/deployment-pools` and nested worker administration expose provider-neutral pool/worker identity, credential key version, normalized attestation/status/validity, and no raw credential or provider SDK shape.
- The reusable worker-auth context for `/v1/deployment-pools/{poolId}/claim` contains only authenticated `poolWorkerIdentityId`, `poolId`, and current credential/attestation version. The later claim resource derives tenant/installation/deployment/version; this ticket's contract accepts none of them from the caller.
- HTTP maps incompatible version/pool/route and stale/revoked worker outcomes to stable Section 24.4 errors without leaking cross-tenant resources or duplicating database compatibility logic.

## Owned artifacts

- `packages/contracts/src/v1/deployments.ts`
- `packages/api/src/routes/v1/deployments.ts`
- `/v1/agent-installations`, `/v1/agent-deployments`, `/v1/deployment-pools`, and pool-worker administration
- `packages/api/src/auth/pool-worker-context.ts`
- `tests/stage2/fixtures/deployment/http-ports.fixture.ts`
- `tests/stage2/deployment.api.test.ts`

## Implementation requirements

1. Define camelCase DTOs once in `contracts`, generate OpenAPI/SDK output, and implement bounded install/select/transition, deployment create/transition, pool create/transition, and worker register/rotate/revoke/get/list routes.
2. Supply deterministic authentication, command/query, worker-authenticator, and `ApiRequestUnitOfWorkPort` fakes in HTTP tests; no PostgreSQL or production credential provider is required.
3. Derive tenant or platform-admin context, require expected-version/idempotency headers, enforce keyset and row/byte/time bounds, and redact raw credentials, tokens, hidden route links, and unauthorized existence.
4. Make the claim-auth handoff structurally incapable of carrying caller tenant/principal/installation/deployment/version values; actual work claim/attempt mutation remains owned by `B-API-011`.

## Required test cases

- [ ] With supplied lower fakes, installation/deployment responses return the exact principal, selected version, and seven-element route tuple; pool/worker administration returns only platform-scoped provider-neutral fields.
- [ ] Tenant A cannot address or infer Tenant B's installation/deployment; non-agent/cross-tenant/revoked installation and incompatible definition/version/pool errors map to stable nonleaking HTTP responses.
- [ ] Active worker authentication produces a claim handoff with worker/pool identity only; request body/query/header attempts to provide tenant, tenant principal, installation, deployment, or version are rejected before command invocation.
- [ ] Expired/stale/revoked credentials and worker/pool mismatch fail authentication; responses/logs/OpenAPI contain no secret, raw credential, provider response/type, or tenant membership.
- [ ] Mutation probes that trust request tenant/route values, omit a tuple response field, bypass worker revocation, invoke a lower port twice, or perform hidden SQL/write behavior make the HTTP test fail.

## Acceptance criteria

- [ ] HTTP tests run with all lower ports supplied and independently assert method/path/body/header/auth/result/error behavior.
- [ ] Generated contract drift passes and the exact route tuple plus worker-only claim-auth shape are represented once in camelCase contracts.
- [ ] The router performs no protected-table DML, route compatibility decision, credential-provider call outside its adapter, or claim/attempt mutation.
- [ ] Mutation-sensitive tests cover tenant derivation, incompatibility mapping, worker revocation, no-caller-tenant shape, bounds, and redaction.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/deployment.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-006 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-006 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
