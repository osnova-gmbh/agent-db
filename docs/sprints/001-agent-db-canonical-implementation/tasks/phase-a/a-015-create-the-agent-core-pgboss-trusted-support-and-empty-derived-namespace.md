---
id: A-015
phase: A
stage: 0
executionPhase: A
kind: schema
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-013
unlocks:
  - A-016
  - A-018
  - A-091
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources:
  - migration-sequence:core
  - migration-slot:core/000001
migrationSlot: core/000001
---

# A-015: Create the `core`, `pgboss`, trusted support, and empty derived namespace ownership boundaries

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `schema`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-013`](a-013-implement-the-one-shot-migrator-s-advisory-lock-and-version-checksum-pre.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-016`](a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md), [`A-018`](a-018-add-common-sql-domains-helpers-for-uuids-utc-timestamptz-bounded-jsonb-v.md)  
**Canonical source:** `§§6.1–6.4, 20.1`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Create the `core`, `pgboss`, trusted support, and empty derived namespace ownership boundaries. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L280: ## 6. Physical data layout
> L281:
> L282: ### 6.1 `core`
> L283:
> L284: There is one shared platform schema per AgentDb installation. It contains every
> L285: standardized identity, object registry, case, task, work, event, execution,
> L286: action, context, evidence, policy, coordination, audit, catalog, and governance
> L287: table.
> L288:
> L289: Every tenant-scoped row contains `tenant_id` directly and is protected by forced
> L290: RLS.
> L291:
> L292: ### 6.2 `tenant_t_<opaque>`
> L293:
> L294: Every tenant receives one opaque domain schema. It contains:
> L295:
> L296: - customers, contacts, orders, invoices, projects, products, and other typed
> L297: business entities;
> L298: - typed state and projections for installed case types;
> L299: - reusable domain modules;
> L300: - tenant-defined governed extensions;
> L301: - approved command/query functions and views.
> L302:
> L303: The schema name is generated and immutable. It never contains an unsanitized
> L304: tenant or organization name. There is no schema per agent. Workspaces are logical
> L305: scopes inside the tenant; they do not receive separate schemas by default.
> L306:
> L307: The opaque schema name is not a security mechanism. The API role receives no
> L308: general tenant-table DML. Approved module functions pin `search_path`,
> L309: schema-qualify dynamic access, validate that the module installation belongs to
> L310: the authenticated tenant, and expose only cataloged commands/queries.
> L311:
> L312: ### 6.3 Support namespaces
> L313:
> L314: - `pgboss` is vendor-managed transport state and is not a public contract.
> L315: - `public` contains only approved extensions or temporary compatibility views.
> L316: - scratch schemas are isolated, time-limited environments created by the schema
> L317: governance service.
> L318: - derived analytical schemas contain rebuildable non-authoritative projections.
> L319:
> L320: The old conceptual planes—control, runtime, context, governance, integration,
> L321: workspace, scratch, and derived—remain design responsibilities. They are not
> L322: required to be separate physical PostgreSQL schemas.
> L323:

## Scope

### In scope

- Create the `core`, `pgboss`, trusted support, and empty derived namespace ownership boundaries.
- The focused validation needed to prove: Ownership and grants match the canonical physical layout; `public` has no accidental application objects.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One forward-only, checksummed migration in the owning database component.
- Focused schema/constraint/RLS/grant tests for the created or changed objects.
- Catalog or schema-inventory updates only when the task explicitly requires them.

## Implementation steps

1. Read `§6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Create the `core`, `pgboss`, trusted support, and empty derived namespace ownership boundaries.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Ownership and grants match the canonical physical layout; `public` has no accidental application objects.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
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
