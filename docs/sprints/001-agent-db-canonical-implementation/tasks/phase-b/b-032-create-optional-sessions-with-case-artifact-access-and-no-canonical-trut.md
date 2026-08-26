---
id: B-032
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
  - B-087
  - B-DB-019
unlocks:
  - B-077
  - B-107
  - B-111
  - B-DB-031
  - B-DEC-022
  - B-DEC-023
  - B-DEC-024
  - B-DEC-025
  - B-FR-061
  - B-NFR-004
  - B-PRO-016
  - B-PRO-017
  - B-PRO-018
  - B-PRO-019
  - B-PRO-020
  - B-PRO-021
  - B-PRO-022
  - B-PRO-023
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-032: Preserve optional sessions as non-authoritative continuity

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `yes`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-DB-019`](b-db-019-implement-canonical-schema-object-sessions-optional-conversational-conti.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** -
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 12.2, 22.4, 24.5, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Keep optional session continuity compatible with run grants and artifact policy without making sessions Stage 2 truth or a release-gate prerequisite.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- A session may relate to a case, run, and many executions but owns no canonical run/case state. Truncation/deletion cannot delete events, results, artifacts, attempts, or executions.
- Access composes current run grant, case policy, and artifact classification/purpose. A run or case continues with a new session.

## Concrete artifacts

- `tests/stage2/session-continuity.integration.test.ts`; B-DB-019 remains a 001V dependency handoff for its exact schema refresh.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: session-only authorization, session deletion cascading canonical truth, foreign run linkage, or hidden artifact disclosure.
- [ ] Concurrency: session truncation racing execution writes cannot remove or reorder immutable execution evidence.
- [ ] Idempotency: retrying session association neither duplicates canonical links nor rewrites prior continuity.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-DB-019`](b-db-019-implement-canonical-schema-object-sessions-optional-conversational-conti.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/session-continuity.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-032 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-032 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
