---
id: B-037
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
  - B-030
  - B-031
  - B-034
  - B-036
  - B-CMD-038
  - B-CMD-041
unlocks:
  - B-067
  - B-077
  - B-083
  - B-091
  - D-054
  - D-QA-009
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-037: Integrate fenced execution and evidence commands

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 12.1-12.3, 21.1-21.5, 23.7, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Compose `start_execution`, context/evidence, model-call admission/recording/settlement, and `finish_execution` through current attempt context.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Every worker command establishes attempt context, reloads bound route/parents, and atomically commits projections, immutable evidence/events, and required outbox effects.
- `start_execution` follows claim. Immediately before model-provider invocation, the `B-034` production gate reloads immutable intent and a current sufficient matching token/cost reservation; `B-088` does not own this wiring.
- `finish_execution` links immutable result evidence. Failed/cancelled model calls still settle actual provider-reported usage through the independent reservation settlement path and release only unused commitment. No command lets execution completion close a case or bypass run grants.

## Concrete artifacts

- `tests/stage2/execution-commands.integration.test.ts` composing B-CMD-038, B-CMD-041, the B-036 stream seam, and immutable artifacts.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: stale/mismatched attempt context, execution before claim, model dispatch before immutable intent or after reservation expiry/release/insufficiency/mismatch, foreign result artifact, or direct protected-table DML.
- [ ] Mutation-sensitive dispatch: reservation or intent mutation between initial preparation and provider invocation causes zero provider calls after final revalidation.
- [ ] Failed/cancelled usage: finish/failure/cancellation paths settle actual provider-reported tokens/cost independently and release only unused reservation commitment.
- [ ] Concurrency: start/finish/model-settlement races yield one versioned result or structured conflict without deadlock.
- [ ] Idempotency: every command replays the same accepted commitment and rejects the same key with changed input.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md)
- [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/execution-commands.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-037 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-037 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
