---
id: B-API-012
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
  - B-087
  - B-088
  - B-090
  - B-100
  - B-CMD-041
unlocks:
  - B-083
  - B-091
  - B-109
  - B-API-013
parent: B-091
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-012: Implement execution context and result-evidence resources

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 12.1, 12.3, 13.4-13.7, 21.5, 23.7, 25.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)

## Objective

Implement the versioned API/contract boundary for result artifacts, minimal context evidence, model settlement, and restart.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 8: Result artifacts, minimal context evidence, model settlement, and restart.
- Stage 2 stores immutable result artifacts and links them to run/work/attempt/execution with hashes, classification, retention, purpose, creator, and source event. Raw bodies live in object storage and queue payloads contain no result truth.
- A basic immutable context manifest records authorized selected items/references and versions; the compiled snapshot records exactly what was sent. Neither prompt/session/runtime-local storage replaces canonical context or evidence.
- Execution/model evidence, actual usage settlement, run/work projections, generic events, and artifact links are durable. Restart reconstructs from PostgreSQL, immutable artifacts, streams, attempts, and outbox, not queue state or process memory.

## Owned artifacts

- `packages/contracts/src/v1/execution-evidence.ts`
- `packages/api/src/routes/v1/execution-evidence.ts`
- bounded attempt-authenticated execution/context/result resources used by the worker
- fenced allocate/extend/finalize/abort artifact-upload HTTP mappings over `B-CMD-041`
- `tests/stage2/execution-evidence.api.test.ts`
- `tests/stage2/artifact-upload-lifecycle.api.test.ts`

## Implementation requirements

1. Define camelCase request/response contracts for execution/context/result commands and allocate/extend/finalize/abort upload operations, then implement only their bounded HTTP mappings without hand-editing generated output.
2. Authenticate the current attempt, invoke supplied `B-CMD-041` and object-store ports, and never accept tenant/publication route or canonical artifact identity from the worker.
3. Map stale attempt/lease, bounds/hash mismatch, already consumed, budget reservation required, version conflict, and object-store interruption to stable nonleaking HTTP results; redact attempt and lease tokens from logs and all unrelated responses.
4. Test HTTP request validation and response/error mapping with deterministic command and object-store seams supplied. This leaf does not own command state transitions, grant-filtered public run reads, or the complete restart fixture.

## Required test cases

- [ ] HTTP positive: supplied lower seams receive exactly the authenticated attempt plus bounded camelCase execution/context/result or upload input, and successful allocate/extend/finalize/abort responses preserve typed lease generation and immutable object commitments.
- [ ] Validation negatives: reject caller tenant/publication/artifact authority, missing idempotency or fencing credentials, oversized bodies, altered hash/bounds, stale lease/attempt, and result linkage before finalized upload without invoking lower mutation seams.
- [ ] Mapping isolation: object-store timeout after staging, command conflict after finalization, consume-once conflict, and `budget_reservation_required` remain distinguishable and never become a fabricated success.
- [ ] Contract/drift: generated schemas, stable errors, token redaction, and no-post-response-write behavior are verified using only supplied lower seams.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/execution-evidence.api.test.ts" "tests/stage2/artifact-upload-lifecycle.api.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-API-012 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-API-012 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
