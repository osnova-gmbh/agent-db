---
id: B-DB-030
phase: B
stage: 2
executionPhase: B
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-001
  - B-087
  - B-088
unlocks:
  - A-CMD-024
  - B-083
  - B-091
  - B-100
  - B-109
  - B-CMD-041
parent: B-091
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-030: Implement Stage 2 result artifacts and basic context evidence

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-088`](b-088-integrate-independent-run-and-model-call-reservations.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md), [`B-100`](b-100-implement-object-store-evidence-and-restart-adapter.md), [`B-109`](b-109-test-result-artifact-model-settlement-and-restart-reconstruction.md), [`B-CMD-041`](b-cmd-041-implement-execution-context-and-result-evidence-commands.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 12.1, 12.3, 13.4-13.7, 21.5, 23.7, 25.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-091`](b-091-integrate-result-artifacts-context-model-settlement-and-restart.md)

## Objective

Implement the database schema boundary for result artifacts, minimal context evidence, model settlement, and restart.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 8: Result artifacts, minimal context evidence, model settlement, and restart.
- Stage 2 stores immutable result artifacts and links them to run/work/attempt/execution with hashes, classification, retention, purpose, creator, and source event. Raw bodies live in object storage and queue payloads contain no result truth.
- A basic immutable context manifest records authorized selected items/references and versions; the compiled snapshot records exactly what was sent. Neither prompt/session/runtime-local storage replaces canonical context or evidence.
- Execution/model evidence, actual usage settlement, run/work projections, generic events, and artifact links are durable. Restart reconstructs from PostgreSQL, immutable artifacts, streams, attempts, and outbox, not queue state or process memory.
- `artifact_upload_leases` is canonical fenced staging state keyed by uploader, operation, and upload idempotency key. It records staging key, expected byte/hash/content constraints, token hash, generation, status, immutable object version, expiry, finalization, consumption, and cleanup evidence.
- Finalized staging may be consumed exactly once by the matching result/event command. Stale lease tokens or generations cannot finalize, abort, consume, or clean replacement state; expired abandoned staging is discoverable for bounded orphan cleanup without exposing a canonical artifact.

## Owned artifacts

- `packages/db-core/migrations/phase-b/030_stage2_result_context_evidence.sql`
- minimal `core.artifact_upload_leases`, `core.artifacts`, `core.artifact_links`, `core.context_manifests`, `core.context_manifest_items`, and `core.compiled_context_snapshots` Stage 2 slice
- fenced staging/finalization, consume-once, expiry, and orphan-cleanup constraints for `artifact_upload_leases`
- `tests/stage2/result-evidence.schema.test.ts`
- `tests/stage2/artifact-upload-leases.schema.test.ts`

## Implementation requirements

1. Create one forward-only checksummed migration containing only the named tables, constraints, indexes, RLS/security-barrier policies, ownership, and grants.
2. Use direct tenant keys, tenant-preserving composite foreign keys, immutable-version pins, status checks, and the global lock order where assigned.
3. Enforce monotonic upload generation, legal allocated/finalized/consumed/aborted/expired-cleaned transitions, one immutable object version per finalized lease, and at-most-once consumption by the matching canonical command.
4. Grant runtime roles only named command/query execution; deny base-table DML, ownership, `BYPASSRLS`, and cross-tenant inference.
5. Test the migration independently with direct SQL and catalog introspection through the least-privileged database role; no object-store network call, HTTP router, execution command, or complete restart fixture belongs in this schema leaf.

## Required test cases

- [ ] Direct-SQL positive: create a lease, advance its generation, record one finalized immutable object version with matching bounds/hash, consume it once into valid artifact/link rows, and persist valid manifest/snapshot references under the least-privileged schema-test role.
- [ ] Lease negatives: reject duplicate active idempotency keys, stale/wrong token hash or generation, expired finalization, bounds/hash mismatch, finalization after abort, second consumption, cross-tenant/result linkage, and cleanup of a current or consumed lease.
- [ ] Orphan cleanup: select only expired unconsumed staging rows, fence the cleanup claim, record cleanup outcome, and leave no canonical artifact/link for abandoned bytes.
- [ ] Concurrency: finalize/abort and consume/cleanup races permit exactly one legal terminal lease transition and one artifact identity.
- [ ] Catalog/privilege assertions cover tables, composite keys, status checks, indexes, RLS, owners, grants, and denial of runtime base-table DML.

## Acceptance criteria

- [ ] Every owned artifact exists at the named boundary and all required leaves are hard dependencies.
- [ ] The family semantics above are enforced at the lowest canonical layer and are observable through stable typed results.
- [ ] Focused tests fail when each negative, concurrency, idempotency, grant, reservation, or fencing protection is deliberately removed.
- [ ] No production SQL, OpenAPI output, SDK output, or provider table shape is duplicated outside its owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/result-evidence.schema.test.ts" "tests/stage2/artifact-upload-leases.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-030 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-030 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, generated-contract drift, positive/negative/concurrency/idempotency evidence, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
