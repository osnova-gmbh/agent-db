# B-105: Test run-grant isolation and nonleaking disclosure

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md), [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md), [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md), [`B-096`](b-096-implement-grant-filtered-run-artifact-transfer-adapter.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**Unlocks:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 20.4, 22.4, 23.3, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)

## Objective

Prove the positive, negative, concurrency, idempotency, authorization, fencing, and recovery behavior for object-backed runs and exclusive run grants.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 4: Object-backed runs and exclusive run grants.
- A run is an `objects` row of class `control` plus `runs`, distinct from case, task, work, dispatch, attempt, execution, and session; it may be case-less, case-linked, or task-linked and pins all admission/routing versions.
- `run_access_grants` is the exclusive physical run ACL for stable permissions `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`; generic object/capability/temporary grants cannot target runs.
- Status, event, result, and artifact reads require a current grant plus event-link/payload redaction or artifact classification/purpose checks. Authorization failures do not reveal run existence, and the gateway stores no duplicate ACL.

## Owned artifacts

- `tests/stage2/run-grants.test.ts`
- `tests/stage2/fixtures/run-grants.ts`
- complete two-principal same-tenant run/grant/event/result/artifact fixture
- endpoint-permission, event-link, payload, artifact-purpose, grantor, and revoke/restore matrices

## Implementation requirements

1. Build the complete deterministic Family 4 fixture with explicit tenant, two same-tenant principals, publisher, definition, version, installation, deployment, pool, object-backed run, all five grants, events, result, and classified artifacts.
2. Exercise the public API/command/adapter boundaries and assert both returned contracts and durable PostgreSQL/artifact state.
3. Inject grant/revoke/cancel races, idempotent retries, revocation/restoration, hidden links/payloads, classification/purpose failures, and interrupted artifact transfer; assert absence of forbidden rows, effects, and disclosures.
4. Make the test mutation-sensitive by removing each permission predicate, grantor-authorization check, nonleaking mapping, redaction rule, and opaque-handle boundary one at a time.

## Required test cases

- [ ] Positive control: implement the smallest complete canonical fixture through the public command/query/adapter boundary.
- [ ] Permission separation: `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel` each permit only status, events, result, artifacts, and cancellation respectively; every wrong-permission pairing is denied without revealing run existence.
- [ ] Unauthorized grantor: grant create and revoke fail for a same-tenant principal that lacks grant-management authority, including when that principal holds the exact permission being granted or revoked.
- [ ] Negative: deny foreign, missing, revoked, expired, generic-object-grant, hidden-link, wrong-purpose, and wrong-classification access with the same nonleaking result.
- [ ] Concurrency: serialize grant/revoke and run transition races under expected version so one current outcome is visible.
- [ ] Idempotency: replay identical grant/revoke/cancel commands without duplicate ACL or events and reject changed commitments.
- [ ] Artifact transfer receives only the pre-authorized opaque handle plus authorized classification/purpose and transfer constraints; the fake records no run, principal, permission, or grant input.
- [ ] Mutation tests prove that deleting or swapping any one endpoint-permission check, allowing an unauthorized grantor, bypassing event/artifact redaction, or moving grant interpretation into the adapter makes the fixture fail.

## Acceptance criteria

- [ ] The complete fixture and implementation test exist at the named paths and exercise every declared Family 4 leaf.
- [ ] Durable database/artifact assertions and public contracts agree for the positive, permission, grantor, redaction, race, retry, revoke/restore, and transfer-interruption cases.
- [ ] The test fails under every required authorization/redaction/adapter-boundary mutation and proves no duplicate ACL exists outside `run_access_grants`.
- [ ] No event identity or encoding is invented here; the run-event cases consume the exact dependency patch owned by 001S.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/run-grants.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-105 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-105 typecheck failed.' }
```

## Handoff

Record the exact fixture/test files, permission and unauthorized-grantor matrices, mutation list/results, durable-state assertions, generated-contract drift, command exit codes, and the 001S blocker if unresolved. A prose-only or skipped-test handoff is incomplete.
