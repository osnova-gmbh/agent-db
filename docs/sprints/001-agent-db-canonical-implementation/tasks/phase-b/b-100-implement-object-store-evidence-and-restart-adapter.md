---
id: B-100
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
  - B-087
  - B-088
  - B-090
  - B-DB-030
unlocks:
  - B-083
  - B-091
  - B-109
  - B-API-012
parent: B-091
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-100: Implement object-store evidence and restart adapter

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 12.1, 12.3, 13.4-13.7, 21.5, 23.7, 25.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)

## Objective

Implement the replaceable adapter boundary for result artifacts, minimal context evidence, model settlement, and restart.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 8: Result artifacts, minimal context evidence, model settlement, and restart.
- Stage 2 stores immutable result artifacts and links them to run/work/attempt/execution with hashes, classification, retention, purpose, creator, and source event. Raw bodies live in object storage and queue payloads contain no result truth.
- A basic immutable context manifest records authorized selected items/references and versions; the compiled snapshot records exactly what was sent. Neither prompt/session/runtime-local storage replaces canonical context or evidence.
- Execution/model evidence, actual usage settlement, run/work projections, generic events, and artifact links are durable. Restart reconstructs from PostgreSQL, immutable artifacts, streams, attempts, and outbox, not queue state or process memory.
- The object-store adapter receives only a pre-authorized opaque handle, fenced staging key/generation, immutable object version, and transfer constraints. It never interprets `run_access_grants`, permission keys, tenant authority, or canonical result state.

## Owned artifacts

- port: `packages/application/src/ports/artifact-object-store.ts`
- deterministic fake: `packages/artifact-store/src/testing/deterministic-artifact-object-store.ts`
- production implementation: `packages/artifact-store/src/result-evidence.ts`
- restart reader implementation: `packages/deployment/src/verify/stage2-restart.ts`
- conformance test: `tests/stage2/result-evidence.adapter.test.ts`
- fault fixture: `packages/artifact-store/test/fixtures/stage2-object-store-faults.ts`

## Implementation requirements

1. Define `artifact-object-store.ts` around stage, extend, finalize immutable version, verify metadata/hash, read by opaque handle, and delete abandoned staging; keep provider types, credentials, grants, and canonical artifact IDs outside the port.
2. Make the deterministic fake script multipart interruption, version/hash mismatch, duplicate finalize, delayed visibility, read failure, and orphan deletion without authoring database lease/artifact state.
3. Implement production operations with the supported object-store API and make restart reading consume only durable PostgreSQL commitments plus immutable object versions.
4. Run identical conformance vectors against fake and production implementations; authorization and exact permission semantics remain in API/query boundaries, not this adapter.

## Required test cases

- [ ] Port conformance: fake and production implementations stage, extend, finalize one immutable version, verify byte/hash metadata, read by pre-authorized opaque handle, and delete abandoned staging with identical normalized outcomes.
- [ ] Boundary negatives: reject raw grant/permission input, caller canonical artifact identity, stale fencing generation, changed bounds/hash/version, provider credential leakage, and any adapter-authored run/result/lease truth.
- [ ] Interruption/concurrency: duplicate finalize, delayed visibility, finalize/abort, and read/delete races return explicit outcomes for the command/reconciliation layer without fabricating canonical success.
- [ ] Restart adapter proof: with durable commitments supplied, reconstruction reads immutable versions after client/process replacement; queue-only or process-memory-only input is insufficient.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/result-evidence.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-100 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-100 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
