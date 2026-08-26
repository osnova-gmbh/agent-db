---
id: B-028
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
  - B-027
  - B-DB-029
unlocks:
  - B-029
  - B-044
  - B-065
  - B-077
  - B-083
  - B-090
  - B-DB-017
  - G-005
  - G-019
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-028: Integrate deterministic semantic queue-dispatch identity

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md), [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-044`](b-044-implement-deterministic-dispatch-creation-plus-outbox-publication-before.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 11.4, 21.3-21.4, 25.1, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Preserve one semantic `queue_dispatches` identity per dispatch number before transport publication.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Each dispatch pins work, provider, server-derived route, routing-policy version, preassigned transport UUID/vendor job ID, request hash, reconciliation state, and optional superseded dispatch.
- `(provider, transport_job_id)` and `(tenant_id, work_item_id, dispatch_no)` are unique; queue replacement never rewrites semantic work or an older dispatch.

## Concrete artifacts

- `tests/stage2/queue-dispatch.integration.test.ts` over `core.queue_dispatches`, outbox, and the deterministic transport UUID.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: caller-selected physical route, duplicate provider/job ID, duplicate dispatch number, foreign work, or mutation of historical dispatch identity.
- [ ] Concurrency: concurrent dispatch creation produces one numbered dispatch and one stable transport ID.
- [ ] Idempotency: duplicate send resolves to the same vendor identity and changed request hash conflicts.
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
pnpm exec vitest run "tests/stage2/queue-dispatch.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-028 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-028 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
