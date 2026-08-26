---
id: B-035
phase: B
stage: 3
executionPhase: B
kind: integration
optional: true
profile: baseline-nonblocking
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - B-031
  - B-DB-011
unlocks:
  - B-077
  - B-111
  - B-API-003
  - B-CMD-029
  - B-CMD-030
  - B-CMD-031
  - B-CMD-032
  - B-CMD-033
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

# B-035: Preserve tool calls as exact-grant artifact-backed evidence

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `yes`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-DB-011`](b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** -
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 12.3, 17.4, 22.4, 23.7, and 34 Stages 2-3
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Keep tool-call evidence bound to exact tool version, installation grant, current attempt, and artifact-backed arguments/results without expanding Stage 2 into action coordination.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Tool-call projection pins execution/attempt, tool version, installation grant, argument/result artifacts, status, telemetry metadata, and lifecycle event evidence.
- Secrets never enter arguments, traces, errors, or public contracts; an ordinary tool call cannot bypass the separate external-action intent/reconciliation model.

## Concrete artifacts

- `tests/stage2/tool-call-evidence.integration.test.ts`; B-DB-011 is handed to 001V for exact normalized-call refresh.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: stale attempt, revoked/wrong grant, wrong tool version, inline secret/body, foreign execution, or treating a side effect as exactly once.
- [ ] Concurrency: concurrent result writers accept one terminal projection and retain every immutable observation.
- [ ] Idempotency: same tool-call intent/evidence key replays one row while a changed argument hash conflicts.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-DB-011`](b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/tool-call-evidence.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-035 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-035 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
