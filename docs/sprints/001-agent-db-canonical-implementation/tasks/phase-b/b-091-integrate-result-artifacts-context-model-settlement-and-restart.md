---
id: B-091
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
  - B-031
  - B-034
  - B-036
  - B-037
  - B-087
  - B-088
  - B-090
  - B-100
  - B-109
  - B-API-012
  - B-CMD-041
  - B-DB-030
unlocks:
  - B-077
  - B-083
  - B-092
  - B-101
  - B-107
  - B-API-013
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-091: Integrate result artifacts, basic context evidence, model settlement, and restart

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md), [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md), [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 12.1, 12.3, 13.4-13.7, 21.5, 23.7, 25.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Integrate all boundary-local artifacts for result artifacts, minimal context evidence, model settlement, and restart without moving schema, command, HTTP, adapter, or focused-test ownership into this parent.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 8: Result artifacts, minimal context evidence, model settlement, and restart.
- Stage 2 stores immutable result artifacts and links them to run/work/attempt/execution with hashes, classification, retention, purpose, creator, and source event. Raw bodies live in object storage and queue payloads contain no result truth.
- A basic immutable context manifest records authorized selected items/references and versions; the compiled snapshot records exactly what was sent. Neither prompt/session/runtime-local storage replaces canonical context or evidence.
- Execution/model evidence, actual usage settlement, run/work projections, generic events, and artifact links are durable. Restart reconstructs from PostgreSQL, immutable artifacts, streams, attempts, and outbox, not queue state or process memory.
- `B-CMD-041` owns `start_execution`, execution/context/result commands, and the fenced `allocate_artifact_upload`/`extend_artifact_upload`/`finalize_artifact_upload`/`abort_artifact_upload` lifecycle over `artifact_upload_leases`.
- `B-034`, not the Family 5 parent, owns production provider-dispatch wiring. The composed path revalidates immutable model-call intent and a current sufficient matching reservation immediately before dispatch, then settles actual failed/cancelled usage independently.

## Parent-owned integration artifact

- `tests/stage2/family-8.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/030_stage2_result_context_evidence.sql`
- minimal `core.artifact_upload_leases`, `core.artifacts`, `core.artifact_links`, `core.context_manifests`, `core.context_manifest_items`, and `core.compiled_context_snapshots` Stage 2 slice
- `tests/stage2/result-evidence.schema.test.ts`
- `packages/db-core/migrations/phase-b/041_execution_evidence_commands.sql`
- `start_execution`, `create_context_manifest`, `record_compiled_context`, `record_model_call`, `finish_execution`, result-artifact linkage, and complete fenced upload lifecycle using current attempt context
- `tests/stage2/execution-evidence.commands.test.ts`
- `packages/contracts/src/v1/execution-evidence.ts`
- `packages/api/src/routes/v1/execution-evidence.ts`
- bounded execution/context/artifact resources used by the worker and grant-filtered run result
- `tests/stage2/execution-evidence.api.test.ts`
- `packages/artifact-store/src/result-evidence.ts`
- `packages/deployment/src/verify/stage2-restart.ts`
- object-store fault injector and restart composition fixture
- `tests/stage2/result-evidence.adapter.test.ts`
- `tests/stage2/result-restart.test.ts`
- process-modeler immutable input/result fixture
- database/API/coordinator/runtime/object-store restart matrix

## Implementation requirements

1. Inspect every required leaf artifact; do not duplicate its migration, command, route, adapter, or focused test.
2. Wire only cross-boundary application orchestration through declared public ports and preserve the architecture dependency direction.
3. Run the aggregate family fixture and prove the composed transaction, authorization, fencing, and recovery behavior.
4. Reject completion until every required leaf command and generated-contract check passes with executable evidence.

## Required test cases

- [ ] Positive control: run the complete Family 8 fixture through start/finish execution, immutable intent plus current sufficient reservation, provider dispatch, actual-usage settlement, fenced upload finalization/consume-once result linkage, and restart reconstruction.
- [ ] Negative: reject stale attempts, missing/expired/insufficient/mismatched budget reservations, changed intent after reservation, altered artifact bytes/hash/version, stale upload lease, second consumption, unauthorized result downloads, and reconstruction from queue-only state.
- [ ] Failed/cancelled usage: settle actual provider-reported usage and release only unused commitment independently of execution/run failure or cancellation.
- [ ] Concurrency: settlement/result and upload finalize/abort/consume races produce one terminal commitment and preserve immutable artifact identity.
- [ ] Idempotency: replayed evidence/settlement/upload/result commands return existing commitments and restart never redispatches or duplicates model calls.
- [ ] Verify no caller-supplied tenant/publication route, queue-owned truth, hidden duplicate writer, token/secret leakage, or production execution before a current fenced attempt.

## Acceptance criteria

- [ ] The parent integration artifact and every leaf-owned boundary artifact exist at the named boundary, and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md)
- [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)
- [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md)
- [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md)
- [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-8.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-091 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-091 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
