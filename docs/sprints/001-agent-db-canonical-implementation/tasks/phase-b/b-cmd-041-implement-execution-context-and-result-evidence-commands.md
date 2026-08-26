---
id: B-CMD-041
phase: B
stage: 2
executionPhase: B
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-030
  - B-031
  - B-034
  - B-036
  - B-087
  - B-088
  - B-DB-030
unlocks:
  - B-037
  - B-083
  - B-090
  - B-091
  - B-108
  - B-109
  - B-API-011
  - B-API-012
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-CMD-041: Implement execution, context, and result-evidence commands

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 12.1, 12.3, 13.4-13.7, 21.5, 23.7, 25.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)

## Objective

Implement the typed unit-of-work boundary for attempt-bound execution, minimal context/result evidence, and the complete fenced artifact-upload lifecycle.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 8: Result artifacts, minimal context evidence, model settlement, and restart.
- Stage 2 stores immutable result artifacts and links them to run/work/attempt/execution with hashes, classification, retention, purpose, creator, and source event. Raw bodies live in object storage and queue payloads contain no result truth.
- A basic immutable context manifest records authorized selected items/references and versions; the compiled snapshot records exactly what was sent. Neither prompt/session/runtime-local storage replaces canonical context or evidence.
- Execution/model evidence, actual usage settlement, run/work projections, generic events, and artifact links are durable. Restart reconstructs from PostgreSQL, immutable artifacts, streams, attempts, and outbox, not queue state or process memory.
- This ticket literally owns `start_execution`, `create_context_manifest`, `record_compiled_context`, `record_model_call`, and `finish_execution`, including result-artifact linkage through current attempt context.
- It also literally owns the full fenced upload lifecycle: `allocate_artifact_upload`, `extend_artifact_upload`, `finalize_artifact_upload`, and `abort_artifact_upload`.
- Upload allocation/finalization occurs in short fenced transactions around object-store I/O. Finalization verifies immutable object version, bytes, hash, bounds, lease token, and generation; the matching result/evidence command consumes the finalized lease once. No object-store call occurs while database resource or stream locks are held.
- `start_execution` and every execution/context/result command reload current attempt identity and publication route. Model provider dispatch remains wired by `B-034`: immutable intent plus a current sufficient matching reservation is revalidated before the provider port, and failed/cancelled actual usage settles independently.

## Owned artifacts

- `packages/db-core/migrations/phase-b/041_execution_evidence_commands.sql`
- typed command contracts for `start_execution`, `create_context_manifest`, `record_compiled_context`, `record_model_call`, and `finish_execution`
- typed command contracts for `allocate_artifact_upload`, `extend_artifact_upload`, `finalize_artifact_upload`, and `abort_artifact_upload`
- `packages/application/src/execution/execution-evidence-unit-of-work.ts`
- `tests/stage2/execution-evidence.commands.test.ts`
- `tests/stage2/artifact-upload-lifecycle.commands.test.ts`

## Implementation requirements

1. Define versioned typed command signatures and establish trusted principal or pool-worker attempt context on the same transaction/connection.
2. Acquire locks in Section 21.2 order, starting with idempotency/admission and the applicable upload lease, then validate authorization/fencing and atomically commit projection/evidence/event/outbox effects.
3. Keep object-store and model-provider ports outside database transactions; pass only fenced lease metadata or immutable intent/reservation commitments across those seams.
4. Return stable typed nonleaking errors for stale attempt, stale upload lease, already consumed, hash/bounds mismatch, budget reservation required, and version/idempotency conflict.
5. Test typed commands through the least-privileged command role and `execution-evidence-unit-of-work.ts` with deterministic object-store/provider seams supplied; do not require HTTP or the complete Family 8 restart fixture.

## Required test cases

- [ ] Typed-command positive: under one current attempt, call `start_execution`, create the manifest/snapshot, record model evidence, allocate/extend/finalize an upload, consume it into the result, and `finish_execution` using deterministic lower seams.
- [ ] Attempt/admission negatives: reject execution before claim, stale/wrong attempt token or generation, caller route/parent overrides, and provider dispatch with missing, expired, insufficient, or mismatched immutable intent/reservation.
- [ ] Upload negatives: reject stale/wrong lease token or generation, expired extension/finalization, altered bytes/hash/bounds/object version, abort after consume, consume twice, and orphan cleanup racing a current lease.
- [ ] Concurrency: finalize/abort, consume/cleanup, finish/result, and failed/cancelled model-settlement races converge on one legal commitment while retaining actual provider-reported usage.
- [ ] Idempotency: each typed command returns its existing accepted commitment for the same key and rejects changed input; replay never redispatches a model call or creates another immutable artifact.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/execution-evidence.commands.test.ts" "tests/stage2/artifact-upload-lifecycle.commands.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-041 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-CMD-041 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
