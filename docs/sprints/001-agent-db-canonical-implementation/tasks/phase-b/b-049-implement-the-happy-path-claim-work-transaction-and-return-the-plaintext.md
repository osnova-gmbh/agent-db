---
id: B-049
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
  - B-030
  - B-046
  - B-085
  - B-099
  - B-API-011
  - B-CMD-040
unlocks:
  - B-050
  - B-051
  - B-052
  - B-053
  - B-054
  - B-073
  - B-082
  - B-083
  - B-090
  - B-API-004
  - B-CMD-014
  - B-CMD-022
  - B-CMD-023
  - B-QA-011
  - B-QA-012
  - C-040
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-049: Integrate `claim_work` and `claim_pool_work` with fenced context

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-046`](b-046-implement-the-queue-adapter-s-authorized-atomic-fetch-operation.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11.5-11.6, 21.1-21.2, 23.6, 24.2-24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Compose ordinary and shared-pool claim paths so exactly one validated current attempt is created and the plaintext token is returned once.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Claim validates exact dispatch, work state, parent authorization/cancellation, availability, attempt limits, accepted entitlement, capabilities, and full deployment/pool/version route before attempt creation.
- Pool claim starts with platform worker identity and no tenant; response returns only claim-derived tenant, installation, deployment, effective principal, route, work, attempt, one-time token, lease, and deadline.

## Concrete artifacts

- `tests/stage2/claim.integration.test.ts` composing command, API, queue adapter, pool-worker authentication, and attempt-context boundaries.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Inspect every dependency and consume its public boundary; do not duplicate schema, command, route, adapter, event, ACL, reservation, or queue truth.
2. Implement only the objective and concrete artifacts above, preserving the global lock order and command-event-outbox atomicity where state changes.
3. Keep transport/provider operations outside database locks and commit durable semantic intent before queue/provider effects.
4. Exercise the complete route tuple and current attempt context through least-privileged public boundaries.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Positive control through the public command/query/adapter boundary.
- [ ] Negative: caller tenant/context, wrong route/worker/pool/version/deployment, stale/malformed dispatch, exhausted work, revoked snapshot, or token persisted/returned twice.
- [ ] Concurrency: concurrent claimers create one current attempt and replacement monotonically fences the old worker.
- [ ] Idempotency: job redelivery after existing claim/settlement follows deterministic disposition and cannot create another execution.
- [ ] Prove no production execution exists before a current fenced attempt and no queue/gateway/runtime-local store owns canonical run, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Required leaf tickets

- [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)
- [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md)
- [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/claim.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-049 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-049 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
