# B-077: Prove the canonical Stage 2 query-to-restart vertical

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-086`](b-086-integrate-entitlement-and-quota-policy-snapshots.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md)
**Unlocks:** -
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 25.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Prove query -> run -> initial grant -> independent reservations -> run-only work -> deterministic dispatch -> shared-pool claim -> fenced attempt -> execution -> immutable result artifact -> complete settlement -> full restart.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- The fixture publishes a signed process-modeler definition/version, installs it with an agent principal, deploys it to a compatible shared pool, accepts one idempotent query, and returns queued run identity with no execution.
- A platform pool worker claims without tenant input; AgentDb derives the full route and creates the attempt before `start_execution`. The attempt then exercises `heartbeat_attempt` and one of `complete_attempt`/`fail_attempt`, with semantic settlement committed independently before exact-job transport settlement.
- Model dispatch uses the `B-034` production gate: immutable intent plus a current sufficient matching token/cost reservation is checked immediately before the provider call; failed/cancelled actual usage settles independently. `finish_execution` consumes one fenced, finalized immutable result artifact.
- The same accepted-snapshot route remains executable when the external control
  plane is unavailable: admission, outbox publication, queue dispatch, claim,
  and execution perform no synchronous external identity, entitlement,
  deployment, pricing, or billing read.
- Restart database, API, coordinator, queue adapter, runtime adapter, and object-store client at commit/send/claim/heartbeat/finalize/settlement boundaries. Reconstruct the stable run cursor, grants, reservations, work/dispatch/attempt/execution/evidence/result entirely from durable PostgreSQL, immutable object versions, streams, attempts, and outbox; queue transport remains non-authoritative and queue state alone proves nothing.

## Concrete artifacts

- `tests/stage2/process-modeler-query-restart.e2e.test.ts`, `tests/stage2/fixtures/process-modeler-query.json`, and durable database/object-store/queue fault-injection evidence.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Required dependency closure

- `B-090` closes over `B-CMD-040` for `claim_work`, `claim_pool_work`, `begin_attempt_context`, `heartbeat_attempt`, `complete_attempt`, `fail_attempt`, and `cancel_work`, plus `B-047` for exact-job touch/complete/fail transport observations.
- `B-090` and `B-091` close over `B-CMD-041` for `start_execution`, `finish_execution`, and `allocate_artifact_upload`/`extend_artifact_upload`/`finalize_artifact_upload`/`abort_artifact_upload`.
- `B-091` closes over `B-034`/`B-037` for immutable-intent/current-reservation provider dispatch and actual-usage/result settlement, and over `B-100`/`B-109` for immutable-object and restart reconstruction.
- Removing any owner above from the transitive dependency graph blocks this ticket; queue transport is never accepted as a replacement owner.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control: run query acceptance through pool claim, `begin_attempt_context`, heartbeat, `start_execution`, immutable-intent/current-reservation provider dispatch, fenced artifact finalization, result/usage settlement, `finish_execution`, semantic `complete_attempt`, exact-job completion, and restart.
- [ ] Negative: second principal/tenant disclosure, revoked-grant replay, no-execution-before-claim violation, stale/wrong attempt token, reservation mutation before provider dispatch, duplicate model dispatch, failed/cancelled usage loss, stale upload generation, altered artifact, consume twice, or queue-only recovery.
- [ ] Concurrency: race query replay, quota/occupancy admission, pool claims, heartbeat/replacement, model intent dispatch, upload finalize/abort, result/attempt settlement, and transport completion while preserving one accepted vertical.
- [ ] Idempotency: same query key returns every original identity/position across route changes and restart; changed input conflicts and no side effect duplicates.
- [ ] External outage: after accepting current identity/deployment/entitlement
      snapshots, make the external control plane unavailable and complete the
      full dispatch/claim/execution/result path without an external read or a
      second operational-state writer.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Accepted-snapshot admission and dispatch continue through full completion
      during an external control-plane outage.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/process-modeler-query-restart.e2e.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-077 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-077 typecheck failed.' }
```

## Serialized ownership handoff

After this Q rewrite, ownership of this exact path transfers to `001S` for event/run-stream dependency patches only. `001S` supplies canonical event and stream identities used by the stable run cursor; this ticket must not define event schema, encoding, allocator, hash, or stream shape and must not reopen the publication/execution/restart vertical.

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
