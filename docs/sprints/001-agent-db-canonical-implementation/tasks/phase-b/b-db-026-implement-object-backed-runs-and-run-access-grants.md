---
id: B-DB-026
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
  - B-084
  - B-085
unlocks:
  - B-083
  - B-087
  - B-096
  - B-CMD-037
  - B-DB-032
parent: B-087
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-026: Implement object-backed runs and `run_access_grants`

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Canonical Stage 2 family
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`A-001`](../phase-a/a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md), [`B-084`](b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md), [`B-085`](b-085-integrate-tenant-installations-deployments-pools-and-workers.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md), [`B-096`](b-096-implement-grant-filtered-run-artifact-transfer-adapter.md), [`B-105`](b-105-test-run-grant-isolation-and-nonleaking-disclosure.md), [`B-CMD-037`](b-cmd-037-implement-run-grant-and-grant-filtered-read-commands.md), [`B-DB-031`](b-db-031-implement-stage-2-security-barrier-http-read-projections.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 8.6-8.7, 20.4, 22.4, 23.3, 24.2-24.4, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)
**Parent verification:** [`B-087`](b-087-integrate-object-backed-runs-and-exclusive-run-access-grants.md)

## Objective

Implement the database schema boundary for object-backed runs and exclusive run grants.

## Canonical semantics

- Specification 1.1 is the sole authority; no 1.0-draft excerpt or case-first identity may define implementation behavior.
- The stable external definition identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; a shared-pool claim additionally binds `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation` from canonical state.
- `accept_query` performs idempotency lookup before mutable route or policy resolution and atomically creates the accepted commitments, pinned route and policy versions, usage and occupancy reservations, object-backed run, submitter grant, run-only work, preidentified dispatch, generic events/required positions, and outbox row. It creates no execution.
- `run_access_grants` is the only writable run ACL. Usage-window, active-run occupancy, and model-call budget reservations remain independent lifecycles. Production execution is impossible until a current fenced attempt exists, and pool workers never supply tenant or installation context.
- Family 4: Object-backed runs and exclusive run grants.
- A run is an `objects` row of class `control` plus `runs`, distinct from case, task, work, dispatch, attempt, execution, and session; it may be case-less, case-linked, or task-linked and pins all admission/routing versions.
- `run_access_grants` is the exclusive physical run ACL for stable permissions `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`; generic object/capability/temporary grants cannot target runs.
- Status, event, result, and artifact reads require a current grant plus event-link/payload redaction or artifact classification/purpose checks. Authorization failures do not reveal run existence, and the gateway stores no duplicate ACL.
- This leaf owns the physical ACL shape and least-privilege SQL surface only. `B-CMD-037` and `B-API-008` own grantor authorization and interpretation of each permission.

## Owned artifacts

- `packages/db-core/migrations/phase-b/026_runs_and_grants.sql`
- object-backed `core.runs` and `core.run_access_grants`
- `tests/stage2/runs.schema.test.ts`

## Implementation requirements

1. Create one forward-only checksummed migration for the run subtype, grant rows, constraints, indexes, forced RLS, ownership, and grants; do not add command, HTTP, or artifact-store behavior.
2. Enforce the control-object subtype, tenant-preserving route/object foreign keys, run status checks, permission-key checks, validity/revocation shape, and the prohibition on targeting runs from generic grant tables.
3. Grant the least-privileged runtime role only named command/query execution. Deny base-table DML, ownership, `BYPASSRLS`, and cross-tenant inference.
4. Test the migration with direct SQL as the least-privileged database role, using owner-only setup helpers solely to seed prerequisite rows.

## Required test cases

- [ ] Direct SQL creates a valid control `objects` row plus matching `core.runs` row and inserts one row for each of `run.read`, `run.events`, `run.result`, `run.artifacts`, and `run.cancel`.
- [ ] Direct SQL rejects mismatched tenant/object type/version/class, invalid status or permission keys, invalid validity intervals, and duplicate current grant commitments.
- [ ] Generic object, capability, and temporary grant tables reject run targets at the database constraint boundary.
- [ ] The least-privileged role cannot select or mutate either base table, bypass RLS, infer a foreign-tenant run, or create/revoke a grant outside the named command surface.
- [ ] PostgreSQL catalog assertions prove all expected foreign keys, checks, indexes, forced-RLS settings, owners, and grants exist after a fresh migration and repeat migration.

## Acceptance criteria

- [ ] The named migration owns only the object-backed run and exclusive run-grant schema.
- [ ] `runs.schema.test.ts` executes direct least-privileged SQL and fails when any subtype, tenant, permission, exclusivity, RLS, ownership, or grant constraint is removed.
- [ ] No grantor decision, permission-to-endpoint mapping, HTTP behavior, event encoding, or artifact transfer is implemented in this leaf.
- [ ] No production SQL is duplicated outside the migration owner.
- [ ] Specification 1.1 remains the only semantic authority.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/runs.schema.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-DB-026 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-DB-026 typecheck failed.' }
```

## Handoff

Record the exact migration checksum, schema objects, least-privileged role used, direct-SQL assertions, command exit codes, and any blocked downstream dependency. A prose-only or skipped-test handoff is incomplete.
