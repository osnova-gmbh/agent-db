---
id: B-109
phase: B
stage: 2
executionPhase: B
kind: implementation-test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-034
  - B-087
  - B-088
  - B-090
  - B-100
  - B-API-012
  - B-CMD-041
  - B-DB-030
unlocks:
  - B-083
  - B-091
parent: B-091
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-109: Test result artifacts, model settlement, and restart reconstruction

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md), [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md), [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 12.1, 12.3, 13.4-13.7, 21.5, 23.7, 25.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)

## Objective

Prove the positive, negative, concurrency, idempotency, authorization, fencing, and recovery behavior for result artifacts, minimal context evidence, model settlement, and restart.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 8: Result artifacts, minimal context evidence, model settlement, and restart.
- Stage 2 stores immutable result artifacts and links them to run/work/attempt/execution with hashes, classification, retention, purpose, creator, and source event. Raw bodies live in object storage and queue payloads contain no result truth.
- A basic immutable context manifest records authorized selected items/references and versions; the compiled snapshot records exactly what was sent. Neither prompt/session/runtime-local storage replaces canonical context or evidence.
- Execution/model evidence, actual usage settlement, run/work projections, generic events, and artifact links are durable. Restart reconstructs from PostgreSQL, immutable artifacts, streams, attempts, and outbox, not queue state or process memory.
- The fixture invokes the `B-034` production dispatch gate: immutable model-call intent and a current sufficient matching token/cost reservation are checked immediately before the provider seam. Failed and cancelled calls still settle actual provider-reported usage independently and release only unused commitment.
- Result publication exercises `allocate_artifact_upload`, `extend_artifact_upload`, `finalize_artifact_upload`, consume-once linkage, and `abort_artifact_upload`/orphan cleanup under fenced lease generations.

## Owned artifacts

- `tests/stage2/result-restart.test.ts`
- process-modeler immutable input/result fixture
- database/API/coordinator/runtime/object-store restart matrix

## Implementation requirements

1. Build one deterministic Stage 2 fixture with explicit tenant, principal, publisher, definition, version, installation, deployment, pool, worker, run, grant, reservations, work, dispatch, attempt, execution, and artifact identities as applicable.
2. Exercise the public API/command/adapter boundaries and assert both returned contracts and durable PostgreSQL/artifact state.
3. Inject the named race, retry, crash, revocation, stale-token, and provider/transport boundaries; assert absence of forbidden rows, effects, and disclosures.
4. Make the test mutation-sensitive by proving it fails when the relevant constraint, lock, idempotency lookup, grant filter, or fencing check is removed.

## Required test cases

- [ ] Positive control: execute the complete Family 8 fixture through `start_execution`, immutable model-call intent/reservation, provider dispatch, actual-usage settlement, fenced upload finalization, result linkage, `finish_execution`, and full component restart.
- [ ] Negative: reject stale attempts, provider dispatch after reservation expiry/release/mutation or intent mismatch, altered artifact bytes/hash/version, stale upload generation, consume twice, unauthorized result download, and reconstruction from queue-only state.
- [ ] Failed/cancelled usage: provider-reported usage is committed even when the call fails or is cancelled, only unused token/cost commitment is released, and run occupancy/usage reservations remain independent.
- [ ] Concurrency: model dispatch/settlement and upload finalize/abort/consume/result publication races produce one terminal commitment and immutable artifact identity.
- [ ] Idempotency: replayed evidence/settlement/upload/result commands return existing commitments; restart never redispatches or duplicates model calls or artifacts.
- [ ] Verify no caller-supplied tenant/publication route, queue-owned truth, hidden duplicate writer, token/secret leakage, or production execution before a current fenced attempt.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/result-restart.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-109 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-109 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
