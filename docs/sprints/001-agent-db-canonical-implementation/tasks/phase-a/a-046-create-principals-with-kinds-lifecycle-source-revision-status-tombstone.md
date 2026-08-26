---
id: A-046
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
  - A-031
unlocks:
  - A-047
  - A-048
  - A-049
  - A-053
  - A-106
  - A-CMD-008
  - A-CMD-009
  - A-DB-006
  - A-DB-007
  - A-DB-008
  - A-DB-009
  - A-DB-010
  - A-DB-014
  - A-DB-015
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-046: Create `principals` with kinds, lifecycle source revision, status, tombstone, and bounded attributes

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-047`](a-047-create-tenant-memberships-organization-memberships-and-workspace-members.md), [`A-048`](a-048-create-teams-and-team-memberships-with-tenant-preserving-constraints.md), [`A-049`](a-049-implement-register-principal-and-transition-principal.md), [`A-053`](a-053-create-stable-capabilities-and-scoped-capability-grants.md), [`A-CMD-008`](a-cmd-008-implement-database-command-register-principal.md), [`A-CMD-009`](a-cmd-009-implement-database-command-transition-principal.md), [`A-DB-006`](a-db-006-implement-canonical-schema-object-tenant-memberships-tenant-role-and-lif.md), [`A-DB-007`](a-db-007-implement-canonical-schema-object-organization-memberships-organization.md), [`A-DB-008`](a-db-008-implement-canonical-schema-object-workspace-memberships-workspace-scoped.md), [`A-DB-009`](a-db-009-implement-canonical-schema-object-teams-group-assignment.md), [`A-DB-010`](a-db-010-implement-canonical-schema-object-team-memberships-group-assignment.md), [`A-DB-014`](a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md), [`A-DB-015`](a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md), [`B-012`](../phase-b/b-012-create-temporal-case-participants-with-canonical-roles-constraints-and-a.md), [`B-085`](../phase-b/b-085-integrate-tenant-installations-deployments-pools-and-workers.md), [`B-DB-003`](../phase-b/b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md)
**Canonical source:** `§7.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create `principals` with kinds, lifecycle source revision, status, tombstone, and bounded attributes. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L425: ### 7.4 Principals and memberships
> L426:
> L427: `principals` represents authenticated or attributed users, agents, and services:
> L428:
> L429: - `id`, `tenant_id`;
> L430: - `kind`: `user`, `agent`, `service`;
> L431: - `external_ref`, `display_name`, `status`;
> L432: - lifecycle revision and tombstone;
> L433: - bounded attributes.
> L434:
> L435: Membership tables are explicit:
> L436:
> L437: - `tenant_memberships`;
> L438: - `organization_memberships`;
> L439: - `workspace_memberships`;
> L440: - `teams`;
> L441: - `team_memberships`.
> L442:
> L443: Each membership records role, validity interval, grantor, policy version, and
> L444: revocation. A principal's statement that it belongs to an organization or case
> L445: is not authorization.
> L446:

Compatibility classification: principal kind `agent` is an
authentication/attribution kind. Tenant operational identity is the
installation plus this same-tenant principal, never a second logical-agent row.

## Scope

### In scope

- Coordinate and verify: Create `principals` with kinds, lifecycle source revision, status, tombstone, and bounded attributes.
- The focused validation needed to prove: Principal kind is constrained and stale lifecycle revisions fail.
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

1. Read `§7.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Principal kind is constrained and stale lifecycle revisions fail.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-005`](a-db-005-implement-canonical-schema-object-principals-users-agents-and-services.md)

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
