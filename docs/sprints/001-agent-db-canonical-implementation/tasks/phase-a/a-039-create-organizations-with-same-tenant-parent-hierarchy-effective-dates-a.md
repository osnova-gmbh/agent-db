---
id: A-039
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
  - A-040
  - A-041
  - A-047
  - A-063
  - A-106
  - A-CMD-015
  - A-CMD-016
  - A-DB-006
  - A-DB-007
  - A-DB-008
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-039: Create `organizations` with same-tenant parent hierarchy, effective dates, and status

**Phase:** A — Executable foundation  
**Track:** A.3 Tenants, organizations, workspaces, principals, agents, and tools  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-040`](a-040-implement-create-organization-and-transition-organization-with-atomic-ob.md), [`A-041`](a-041-add-cycle-safe-organization-hierarchy-mutation-under-an-appropriate-lock.md), [`A-047`](a-047-create-tenant-memberships-organization-memberships-and-workspace-members.md), [`A-063`](a-063-enforce-authoritative-workspace-organization-scope-on-objects.md), [`A-CMD-015`](a-cmd-015-implement-database-command-create-organization.md), [`A-CMD-016`](a-cmd-016-implement-database-command-transition-organization.md), [`A-DB-006`](a-db-006-implement-canonical-schema-object-tenant-memberships-tenant-role-and-lif.md), [`A-DB-007`](a-db-007-implement-canonical-schema-object-organization-memberships-organization.md), [`A-DB-008`](a-db-008-implement-canonical-schema-object-workspace-memberships-workspace-scoped.md)  
**Canonical source:** `§7.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create `organizations` with same-tenant parent hierarchy, effective dates, and status. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L378: ### 7.2 Organization
> L379:
> L380: An organization is a legal entity, business unit, department, program, or other
> L381: durable organizational scope inside one tenant. It is not the security tenant
> L382: itself, although a simple deployment may have one root organization per tenant.
> L383:
> L384: `organizations` contains:
> L385:
> L386: - `id uuid`, also registered as a first-class business object;
> L387: - `tenant_id`;
> L388: - optional `parent_organization_id`;
> L389: - `kind`: `legal_entity`, `business_unit`, `department`, `program`, or approved
> L390: tenant extension;
> L391: - `name`, `external_ref`, `status`;
> L392: - effective dates and audit timestamps.
> L393:
> L394: Organization hierarchy must remain inside one tenant and must be cycle-free.
> L395: Organization membership can grant scoped authority but never bypass tenant
> L396: isolation.
> L397:

## Scope

### In scope

- Coordinate and verify: Create `organizations` with same-tenant parent hierarchy, effective dates, and status.
- The focused validation needed to prove: Cross-tenant parents and invalid dates fail.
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

1. Read `§7.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.

## Acceptance criteria

- [ ] Cross-tenant parents and invalid dates fail.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-003`](a-db-003-implement-canonical-schema-object-organizations-business-hierarchy-insid.md)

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
