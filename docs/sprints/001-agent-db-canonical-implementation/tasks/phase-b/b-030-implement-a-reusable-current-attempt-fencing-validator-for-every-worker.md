---
id: B-030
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
  - B-CMD-040
unlocks:
  - B-037
  - B-049
  - B-056
  - B-058
  - B-060
  - B-077
  - B-082
  - B-083
  - B-090
  - B-API-003
  - B-CMD-016
  - B-CMD-017
  - B-CMD-018
  - B-CMD-019
  - B-CMD-020
  - B-CMD-029
  - B-CMD-030
  - B-CMD-031
  - B-CMD-032
  - B-CMD-033
  - B-CMD-039
  - B-CMD-041
  - C-002
  - C-038
  - C-041
  - C-CMD-002
  - C-CMD-003
  - C-CMD-004
  - C-CMD-005
  - D-018
  - D-CMD-002
  - G-011
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-030: Integrate current-attempt fencing for every worker mutation

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11.5, 21.1, 22.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Apply one canonical `begin_attempt_context`/current-attempt validator to every worker-originated write, not only heartbeat and settlement.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- The validator reloads tenant, claimant, installation, deployment, pool/version route, work, active status, current pointer, token hash, and fencing generation from canonical attempt state and sets transaction-local context.
- Caller-supplied tenant/publication fields are ignored or rejected. An expired/replaced worker may continue remotely but cannot commit through any endpoint.

## Concrete artifacts

- `tests/stage2/attempt-fencing-matrix.integration.test.ts` covering execution, evidence, run/task/case, wait, handoff, attention, action, and settlement entry points.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: each independently mismatched or revoked bound field and every worker command missing current attempt context.
- [ ] Concurrency: replacement claim racing an old mutation permits only the current generation to commit.
- [ ] Idempotency: same current-generation retry is stable while an old generation always returns `stale_attempt`.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/attempt-fencing-matrix.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-030 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-030 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
