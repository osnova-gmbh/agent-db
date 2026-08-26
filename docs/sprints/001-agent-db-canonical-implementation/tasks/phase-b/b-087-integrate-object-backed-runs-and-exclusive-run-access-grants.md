---
id: B-087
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
  - B-084
  - B-085
  - B-096
  - B-105
  - B-API-008
  - B-CMD-037
  - B-DB-026
unlocks:
  - B-027
  - B-032
  - B-036
  - B-077
  - B-083
  - B-088
  - B-089
  - B-090
  - B-091
  - B-097
  - B-098
  - B-099
  - B-100
  - B-101
  - B-106
  - B-107
  - B-108
  - B-109
  - B-API-009
  - B-API-010
  - B-API-011
  - B-API-012
  - B-API-013
  - B-CMD-038
  - B-CMD-039
  - B-CMD-040
  - B-CMD-041
  - B-DB-027
  - B-DB-028
  - B-DB-029
  - B-DB-030
  - B-DB-031
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-087: Integrate object-backed runs and exclusive run access grants

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `integration`
**Optional:** `no`
**Status:** `blocked until every required leaf is complete`
**Dependencies:** [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md), [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md), [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md), [`B-096`](b-096-implement-grant-filtered-run-artifact-transfer-adapter.md), [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md), [`B-032`](b-032-create-optional-sessions-with-case-artifact-access-and-no-canonical-trut.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md), [`B-089`](b-089-integrate-deterministic-routing-and-atomic-accept-query.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-092`](b-092-integrate-stage-2-publication-query-and-run-http-surface.md), [`B-097`](b-097-implement-pinned-pricing-and-usage-meter-adapter.md), [`B-098`](b-098-implement-deterministic-publication-route-resolver-adapter.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md), [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md), [`B-101`](b-101-implement-generated-openapi-and-sdk-contract-adapter.md), [`B-106`](b-106-test-reservation-races-independence-and-intent-idempotency.md), [`B-107`](b-107-test-accept-query-routing-replay-and-no-execution.md), [`B-108`](b-108-test-shared-pool-claim-fencing-and-publication-context.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-110`](b-110-test-stage-2-http-contract-grants-and-reservation-input-denial.md), [`B-API-009`](b-api-009-implement-reservation-projection-resources.md), [`B-API-010`](b-api-010-implement-post-v1-queries.md), [`B-API-011`](b-api-011-implement-pool-claim-and-attempt-execution-resources.md), [`B-API-012`](b-api-012-implement-execution-context-and-result-evidence-resources.md), [`B-API-013`](b-api-013-compose-the-stage-2-http-contract.md), [`B-CMD-038`](b-cmd-038-implement-reservation-and-model-call-budget-commands.md), [`B-CMD-039`](b-cmd-039-implement-atomic-accept-query.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-CMD-042`](b-cmd-042-implement-stage-2-resource-query-boundaries.md), [`B-DB-027`](b-db-027-implement-independent-reservations-and-model-call-intents.md), [`B-DB-028`](b-db-028-implement-query-admission-constraints-and-idempotency-commitments.md), [`B-DB-029`](b-db-029-implement-run-only-work-dispatch-attempt-and-execution-routing.md), [`B-DB-030`](b-db-030-implement-stage-2-result-artifacts-and-basic-context-evidence.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 20.4, 22.4, 23.3, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Integrate all boundary-local artifacts for object-backed runs and exclusive run grants without moving schema, command, HTTP, adapter, or focused-test ownership into this parent.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 4: Object-backed runs and exclusive run grants.
- A run is an `objects` row of class `control` plus `runs`, distinct from case, task, work, dispatch, attempt, execution, and session; it may be case-less, case-linked, or task-linked and pins all admission/routing versions.
- `run_access_grants` is the exclusive physical run ACL for stable permissions `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`; generic object/capability/temporary grants cannot target runs.
- Status, event, result, and artifact reads require a current grant plus event-link/payload redaction or artifact classification/purpose checks. Authorization failures do not reveal run existence, and the gateway stores no duplicate ACL.
- Grant command/query and API code authorize the grantor and enforce all five permissions independently. Artifact storage receives a pre-authorized opaque handle and transfer inputs only and never interprets grants.

## Parent-owned integration artifact

- `tests/stage2/family-4.integration.test.ts`

## Leaf-owned boundary artifacts consumed

- `packages/db-core/migrations/phase-b/026_runs_and_grants.sql`
- object-backed `core.runs` and `core.run_access_grants`
- `tests/stage2/runs.schema.test.ts`
- `packages/db-core/migrations/phase-b/037_run_grant_commands.sql`
- `packages/application/src/commands/run-access.ts`
- `packages/database/src/api/run-access.ts`
- run lifecycle plus authorized `grant_run_access`, `revoke_run_access`, and grant-filtered status/event/result/artifact queries
- `tests/stage2/runs.commands.test.ts`
- `packages/contracts/src/v1/runs.ts`
- `packages/api/src/routes/v1/runs.ts`
- `/v1/runs/{runId}` status/events/result/cancel/grants/artifacts resources
- `tests/stage2/runs.api.test.ts`
- `packages/application/src/ports/run-artifact-transfer.ts`
- `packages/test-support/src/fakes/run-artifact-transfer.ts`
- `packages/artifact-store/src/run-artifact-transfer.ts`
- `tests/stage2/run-artifact-transfer.adapter.test.ts`
- `tests/stage2/run-grants.test.ts`
- `tests/stage2/fixtures/run-grants.ts`
- endpoint-permission, grantor, event-link, payload, artifact-purpose, and revoke/restore matrices

## Implementation requirements

1. Inspect every required leaf artifact; do not duplicate its migration, command, route, adapter, or focused test.
2. Wire only cross-boundary application orchestration through declared public ports and preserve the architecture dependency direction.
3. Run the aggregate family fixture and prove the composed transaction, authorization, fencing, and recovery behavior.
4. Reject completion until every required leaf command and generated-contract check passes with executable evidence.

## Required test cases

- [ ] Positive control: implement the smallest complete canonical fixture through the public command/query/adapter boundary.
- [ ] Authorization: prove `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel` independently guard only their named operations, and deny every wrong-permission and unauthorized-grantor case without leaking run existence.
- [ ] Negative: deny foreign, revoked, expired, generic-object-grant, hidden-link, wrong-purpose, and wrong-classification reads with a nonleaking error.
- [ ] Concurrency: serialize grant/revoke and run transition races under expected version so one current outcome is visible.
- [ ] Idempotency: replay identical grant/revoke/cancel commands without duplicate ACL or events and reject changed commitments.
- [ ] Verify the artifact adapter receives only a pre-authorized opaque handle plus authorized classification/purpose and transfer constraints and never receives or interprets a run grant.

## Acceptance criteria

- [ ] The parent integration artifact and every leaf-owned boundary artifact exist at the named boundary, and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Required leaf tickets

This integration ticket is blocked until every hard dependency below is complete:

- [`B-DB-026`](b-db-026-implement-object-backed-runs-and-run-access-grants.md)
- [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md)
- [`B-API-008`](b-api-008-implement-run-grant-result-event-and-artifact-resources.md)
- [`B-096`](b-096-implement-grant-filtered-run-artifact-transfer-adapter.md)
- [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md)

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/family-4.integration.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-087 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-087 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
