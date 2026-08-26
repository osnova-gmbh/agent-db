---
id: A-031
phase: A
stage: 1
executionPhase: A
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
  - A-018
  - A-024
unlocks:
  - A-032
  - A-033
  - A-039
  - A-042
  - A-046
  - A-057
  - A-058
  - A-094
  - A-096
  - A-098
  - A-101
  - A-102
  - A-106
  - A-CMD-001
  - A-DB-003
  - A-DB-004
  - A-DB-005
  - A-DB-013
  - A-DB-019
  - A-DB-031
  - A-DB-033
  - A-DB-041
  - A-DB-042
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-031: Create the `tenants` table, statuses, isolation profiles, lifecycle version, source revision, tombstone, settings, and retention-profile reference

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-018`](a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md), [`A-024`](a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-032`](a-032-implement-opaque-immutable-tenant-schema-name-generation.md), [`A-033`](a-033-implement-idempotent-provision-tenant-through-schema-baseline-modules-ca.md), [`A-039`](a-039-create-organizations-with-same-tenant-parent-hierarchy-effective-dates-a.md), [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md), [`A-046`](a-046-create-principals-with-kinds-lifecycle-source-revision-status-tombstone.md), [`A-057`](a-057-create-resource-refs-with-the-canonical-external-identity-unique-key-and.md), [`A-058`](a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md), [`A-094`](a-094-create-classification-profiles-with-tenant-ownership-stable-identity-sta.md), [`A-096`](a-096-create-retention-profiles-with-tenant-ownership-stable-identity-status-a.md), [`A-098`](a-098-bind-tenant-and-workspace-profile-version-references-after-profile-table.md), [`A-101`](a-101-create-tenant-modules-with-exact-installed-version-status-configuration.md), [`A-102`](a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md), [`A-CMD-001`](a-cmd-001-implement-database-command-provision-tenant.md), [`A-DB-003`](a-db-003-implement-canonical-schema-object-organizations-business-hierarchy-insid.md), [`A-DB-004`](a-db-004-implement-canonical-schema-object-workspaces-collaboration-domain-scopes.md), [`A-DB-005`](a-db-005-implement-canonical-schema-object-principals-users-agents-and-services.md), [`A-DB-013`](a-db-013-implement-canonical-schema-object-resource-refs-external-to-canonical-id.md), [`A-DB-019`](a-db-019-implement-canonical-schema-object-object-types-versioned-first-class-obj.md), [`A-DB-031`](a-db-031-implement-canonical-schema-object-classification-profiles-versioned-data.md), [`A-DB-033`](a-db-033-implement-canonical-schema-object-retention-profiles-versioned-retention.md), [`A-DB-041`](a-db-041-implement-canonical-schema-object-tenant-modules-installed-signed-module.md), [`A-DB-042`](a-db-042-implement-canonical-schema-object-schema-catalog-agent-facing-schema-sem.md), [`G-013`](../phase-g/g-013-create-migration-cutovers-with-tenant-resource-family-source-target-auth.md), [`G-DB-003`](../phase-g/g-db-003-implement-canonical-schema-object-migration-cutovers-per-tenant-authorit.md)  
**Canonical source:** `§7.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create the `tenants` table, statuses, isolation profiles, lifecycle version, source revision, tombstone, settings, and retention-profile reference. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L326: ### 7.1 Tenant
> L327:
> L328: A tenant is the hard isolation, ownership, encryption, retention, quota, and
> L329: administrative boundary.
> L330:
> L331: `tenants` contains:
> L332:
> L333: - `id uuid`;
> L334: - `external_ref text`;
> L335: - `slug text`;
> L336: - `display_name text`;
> L337: - `schema_name name`;
> L338: - `isolation_profile`: `shared_cluster` or `dedicated_database`;
> L339: - `default_workspace_id uuid`;
> L340: - `status`: `provisioning`, `active`, `suspended`, `deleting`, `deleted`;
> L341: - `settings jsonb`;
> L342: - `retention_profile_version_id`;
> L343: - `external_source_revision bigint`;
> L344: - `tombstoned_at`;
> L345: - audit timestamps.
> L346:
> L347: Tenant slugs are not authorization keys. Deletion creates a tombstone before
> L348: physical retention processing. Delayed lifecycle messages cannot resurrect a
> L349: newer suspension or deletion.
> L350:
> L351: `shared_cluster` uses the canonical per-tenant domain schema plus tenant columns,
> L352: forced RLS, and command authorization. `dedicated_database` deploys the same
> L353: logical contracts on an isolated database for regulatory or scale needs; it
> L354: does not change API, event, or module semantics. A tenant cannot be `active`
> L355: without one tenant-preserving default workspace.
> L356:
> L357: A tenant remains `provisioning` until its opaque schema, baseline modules,
> L358: catalog, grants, RLS/security checks, and seed checks complete idempotently.
> L359: Provisioning, suspended, deleting, and deleted tenants cannot claim or execute
> L360: agent work. Only bounded provisioning/recovery commands are allowed before
> L361: activation.
> L362:
> L363: Allowed tenant transitions are:
> L364:
> L365: - `provisioning → active | deleting`;
> L366: - `active → suspended | deleting`;
> L367: - `suspended → active | deleting`;
> L368: - `deleting → deleted`;
> L369: - `deleted → provisioning` only through `restore_tenant`.
> L370:
> L371: Every transition compare-and-sets tenant version and source revision. Restore
> L372: requires an explicitly authorized source revision greater than the tombstone,
> L373: proof that required data is still retained or has been restored, and a complete
> L374: rerun of provisioning checks. If retained data cannot be restored, a new tenant
> L375: identity is provisioned instead. No delayed or equal-revision message can restore
> L376: a suspended/deleted tenant.
> L377:

## Scope

### In scope

- Coordinate and verify: Create the `tenants` table, statuses, isolation profiles, lifecycle version, source revision, tombstone, settings, and retention-profile reference.
- The focused validation needed to prove: Constraints reject invalid profiles/statuses and duplicate external references/slugs.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§7.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Same-key replay and different-payload conflict.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Constraints reject invalid profiles/statuses and duplicate external references/slugs.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-002`](a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
- Before editing, claim the smallest owning migration/module/route/test files in the coordination system.
- Do not run in parallel with another ticket editing the same migration, generated contract source, state-machine definition, or golden fixture.
- Prefer adding a new focused migration/test file over editing a broad shared file.

## Validation and handoff

The implementing agent must leave:

1. exact files changed;
2. migration or contract identifiers added;
3. focused test commands and results;
4. lint/type-check commands and results;
5. generated-artifact drift result when applicable;
6. security/concurrency/idempotency cases exercised;
7. any remaining risk or explicitly blocked dependent ticket.

A handoff without executable evidence is incomplete.
