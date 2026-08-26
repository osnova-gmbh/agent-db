---
id: B-031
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
  - B-029
  - B-DB-029
unlocks:
  - B-032
  - B-033
  - B-034
  - B-035
  - B-036
  - B-037
  - B-077
  - B-081
  - B-083
  - B-090
  - B-091
  - B-API-003
  - B-CMD-029
  - B-CMD-030
  - B-CMD-031
  - B-CMD-032
  - B-CMD-033
  - B-CMD-041
  - B-DB-008
  - B-DB-009
  - B-DB-010
  - B-DB-011
  - B-DB-019
  - B-DB-020
  - B-DB-031
  - C-037
  - C-040
  - D-054
  - D-QA-009
  - F-001
  - G-020
  - G-025
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-031: Integrate attempt-bound production executions

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-032`](b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md), [`B-033`](b-033-create-ordered-execution-steps.md), [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-035`](b-035-create-normalized-tool-calls-with-exact-tool-version-grant-and-artifact.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md), [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 12.1, 21.4, 23.7, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Make every production `execution` inherit constrained case/task/run and publication identity from a non-null current fenced attempt.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Execution is a runtime object distinct from run, case, task, work, attempt, and session. Case may be null for case-less run work; run is null only for task-only work; task always implies case.
- Execution pins installation, deployment, pool, worker/effective principal, immutable version, runtime/model/policy/module/catalog/schema digests, context evidence, and stream-head projection. Imports use an explicit synthetic imported attempt.

## Concrete artifacts

- `tests/stage2/execution-parent.integration.test.ts` over object-backed executions and inherited route constraints.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: null production attempt, stale attempt, caller-supplied parent/route, mismatched case/task/run/version/pool, or execution created by query acceptance.
- [ ] Concurrency: controlled resume may create multiple executions under one attempt without duplicate identity or route drift.
- [ ] Idempotency: replayed `start_execution` with one key returns the same execution and changed inherited context conflicts.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/execution-parent.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-031 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-031 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
