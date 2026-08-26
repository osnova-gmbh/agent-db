---
id: B-048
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
  - B-044
  - B-045
  - B-089
  - B-CMD-040
unlocks:
  - B-083
  - B-090
  - B-API-004
  - B-CMD-014
  - B-CMD-022
  - B-CMD-023
  - G-024
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-048: Integrate `dispatch_work` with run admission and deterministic transport

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 11.3-11.4, 21.3-21.4, 23.6, 25.3, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Compose `dispatch_work` so run-admitted semantic work and a durable transport intent commit before pinned queue publication.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- The command validates the run/work publication tuple, parent authorization/cancellation, availability, attempt policy, route, and expected version before committing dispatch/event/outbox.
- Queue publication is an outbox consequence, not part of a false distributed transaction; duplicate send or process restart converges on the committed identity.

## Concrete artifacts

- `tests/stage2/dispatch-work.integration.test.ts` composing B-CMD-040, B-044, and B-045.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: unadmitted/mismatched work, cancelled parent, stale version, caller route, send-before-commit, or queue-only semantic state.
- [ ] Concurrency: two dispatchers create one numbered dispatch/outbox message and no deadlock.
- [ ] Idempotency: same key returns the same work/dispatch/outbox; changed payload/route commitment conflicts.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)
- [`B-045`](b-045-implement-the-queue-adapter-s-supported-send-operation.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/dispatch-work.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-048 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-048 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
