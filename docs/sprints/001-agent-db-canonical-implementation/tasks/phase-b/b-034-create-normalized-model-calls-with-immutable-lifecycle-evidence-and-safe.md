---
id: B-034
phase: B
stage: 3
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
  - B-088
  - B-CMD-038
  - B-DB-027
unlocks:
  - B-037
  - B-077
  - B-091
  - B-109
  - B-111
  - B-API-003
  - B-CMD-029
  - B-CMD-030
  - B-CMD-031
  - B-CMD-032
  - B-CMD-033
  - B-CMD-041
  - D-054
  - D-QA-009
  - G-020
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-034: Integrate immutable model-call intent and budget admission

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.7, 12.3, 21.5, 23.7, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Require an immutable `model_call_intent` and sufficient current token/cost reservation before every provider dispatch.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Intent is the dispatch/reservation idempotency boundary and pins execution, attempt, run, provider/model, request commitment, token bounds, pricing/exchange-rate provenance, and maximum cost.
- Missing, expired, insufficient, or mismatched reservation blocks dispatch. Failed/cancelled provider calls still settle actual reported usage and release only unused commitment; hidden chain-of-thought and secrets are absent.
- `B-088` supplies the independent reservation lifecycle but does not own production provider wiring. This ticket owns the dispatch gate that reloads the immutable intent and its current reservation immediately before invoking the model-provider port.
- The provider call runs outside database locks. Every terminal provider observation, including failed and cancelled calls, re-enters the typed settlement unit of work so actual reported tokens/cost commit independently of execution/run outcome.

## Concrete artifacts

- `packages/application/src/execution/dispatch-model-call.ts` implementing the production intent/reservation gate over the model-provider port.
- `packages/application/src/execution/settle-model-call.ts` committing actual usage for succeeded, failed, and cancelled provider outcomes.
- `tests/stage2/model-call-admission.integration.test.ts` composing model intent, budget reservation, provider dispatch port, actual-usage settlement, and immutable request/response artifacts.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. In `dispatch-model-call.ts`, establish current attempt context, load the immutable intent, lock/revalidate its reservation, and require matching execution/run/provider/model/pricing plus sufficient unexpired input/output token and maximum-cost commitment before producing a provider request.
3. Commit the durable dispatch decision before calling the provider outside database locks; on every provider outcome invoke `settle-model-call.ts` independently with actual provider-reported usage and release only unused commitment.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control: the production `dispatch-model-call.ts` path loads one immutable intent/current sufficient reservation, invokes a supplied provider port once outside database locks, and settles actual usage through `settle-model-call.ts`.
- [ ] Negative: dispatch without a reservation or after release/expiry, insufficient input/output token or cost capacity, wrong intent/execution/run/provider/model/pricing/exchange-rate commitment, stale attempt, secret payload, or hidden chain-of-thought.
- [ ] Mutation-sensitive gate: changing reservation amount/status/expiry or immutable intent commitment after an earlier read but before provider invocation is detected by the final revalidation and causes zero provider calls.
- [ ] Failed/cancelled usage: both outcomes commit actual provider-reported tokens/cost and release only unused commitment, independently of terminal execution/run status.
- [ ] Concurrency: two dispatchers for one intent reserve/dispatch at most once and settle one actual-usage commitment.
- [ ] Idempotency: retry of one immutable intent reuses its reservation/call identity and changed bounds or request commitment conflicts.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md)
- [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/model-call-admission.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-034 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-034 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
