---
id: B-098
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
  - B-085
  - B-086
  - B-087
  - B-088
  - B-DB-028
unlocks:
  - B-083
  - B-092
  - B-107
  - B-110
  - B-API-010
  - B-DB-031
parent: B-089
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-098: Implement deterministic publication-route resolver adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.5-7.7, 21.2, 21.4, 21.6, 23.3, 24.3-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)

## Objective

Implement the replaceable adapter boundary for deterministic route selection and atomic query acceptance.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 6: Deterministic route selection and atomic query acceptance.
- A request normally selects an authorized `installationId`; bare `(publisherKey, stableKey)` selection is resolved only by a server-owned versioned policy to exactly one active installation/deployment/version/compatible pool. Zero candidates is `route_not_found`; multiple candidates is `ambiguous_route`, with no durable acceptance side effect.
- The raw request commitment covers caller-controlled semantic input and excludes server-derived route/current policy state. The accepted commitment pins the resolved tuple and every route, entitlement, quota, pricing, exchange-rate, and policy version.
- Idempotency lookup and request-commitment comparison happen before route/policy resolution. Identical replay returns the original accepted resources even after route/policy changes; changed input conflicts; revoked disclosure returns nonleaking `permission_denied` without destroying the internal idempotency result.

## Owned artifacts

- `packages/application/src/ports/publication-route-resolver.ts`
- `packages/test-support/src/fakes/publication-route-resolver.ts`
- `packages/database/src/query-route-resolver.ts` constrained to canonical rows and accepted snapshots
- `tests/stage2/query-routing.adapter.test.ts`

## Implementation requirements

1. Define a capability-oriented route-resolver port for an authenticated principal plus either `installationId` or stable `(publisherKey, stableKey)` selection; caller-selected tenant/deployment/pool/version/policy inputs are absent.
2. Implement the named deterministic fake from fixed candidate fixtures and the named production database adapter through trusted canonical query boundaries only.
3. Return exactly one immutable definition/version/installation/principal/deployment/pool tuple with the route-selection and accepted snapshot versions, or typed `route_not_found`, `ambiguous_route`, or authorization failure; never choose among multiple candidates.
4. Run the same conformance suite against fake and production implementations for candidate ordering, authorization, compatibility, least privilege, redaction, version drift, and zero/one/many outcomes.
5. Do not perform idempotency lookup, write accepted commitments, create reservations/runs/work/dispatch/events/outbox, or create an execution in this adapter.

## Required test cases

- [ ] For fixed explicit-installation and stable-key fixtures, fake and production adapters return the same single authorized immutable route tuple and pinned selection-policy/snapshot versions.
- [ ] Zero compatible candidates returns `route_not_found`; two or more returns `ambiguous_route` without candidate disclosure or tie-breaking; unauthorized candidates are indistinguishable from absent candidates.
- [ ] Suspended/revoked installation, mismatched definition/version/pool/runtime, stale selection policy, and caller-supplied routing fields return the same typed outcomes in both implementations.
- [ ] Candidate row order, repeated reads, and equivalent fixture insertion order do not change the deterministic result.
- [ ] Conformance proves least-privileged reads only and no idempotency, acceptance, reservation, run, dispatch, event, outbox, execution, provider, or queue mutation.
- [ ] Replacement-adapter and mutation fixtures fail if either implementation selects an ambiguous candidate, omits a pinned version, leaks candidate identity, or writes canonical state.

## Acceptance criteria

- [ ] The named port, deterministic fake implementation, production adapter, and conformance test all exist and compile independently at their declared boundaries.
- [ ] `query-routing.adapter.test.ts` runs unchanged against both implementations and proves deterministic zero/one/many, authorization, compatibility, pinning, and no-write behavior.
- [ ] The adapter owns route resolution only and does not duplicate `accept_query` idempotency, transaction, event, or execution behavior.
- [ ] No HTTP routing, generated contract, provider credentials, or mutable policy default is owned here.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/query-routing.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-098 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-098 typecheck failed.' }
```

## Handoff

Record the exact port/fake/production/test files, candidate fixtures, conformance and mutation outcomes, pinned tuple/version assertions, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
