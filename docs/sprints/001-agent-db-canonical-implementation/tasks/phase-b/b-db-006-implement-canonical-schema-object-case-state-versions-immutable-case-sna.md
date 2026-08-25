# B-DB-006: Implement canonical schema object `case_state_versions`: Immutable case snapshots

**Phase:** B — Cases and shared work  
**Track:** Canonical logical schema: §20.4  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-002`](b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md), [`A-027`](../phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md)  
**Unlocks:** [`B-004`](b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§9.5; §20.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-004`](b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md)  

## Objective

Implement canonical schema object `case_state_versions`: Immutable case snapshots. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L778: ### 9.5 State versions
> L779: 
> L780: `case_state_versions` is immutable:
> L781: 
> L782: - `tenant_id`, `case_id`, `version`;
> L783: - schema-validated `state jsonb`;
> L784: - state-schema version;
> L785: - creator principal;
> L786: - cause event ID and case sequence;
> L787: - state hash;
> L788: - timestamp.
> L789: 
> L790: Unique: `(tenant_id, case_id, version)`.
> L791: 
> L792: A state-changing command locks or compare-and-sets the case, inserts the next
> L793: state version, appends the event and stream position, updates the case projection,
> L794: and writes required outbox records in one transaction.
> L795: 
> L2294: ### 20.4 Object and case tables
> L2295: 
> L2296: | Table | Purpose |
> L2297: | --- | --- |
> L2298: | `object_types` | Versioned first-class object semantics |
> L2299: | `objects` | Common identity and governance envelope |
> L2300: | `object_relationship_types` | Allowed relationship semantics |
> L2301: | `object_relationships` | Temporal object graph |
> L2302: | `case_types` | Case state/lifecycle/completion contract |
> L2303: | `cases` | Current case projection and stream pointer |
> L2304: | `case_participants` | Normalized actors and roles |
> L2305: | `case_role_permissions` | Versioned role-operation map |
> L2306: | `case_access_grants` | Bounded case/field/evidence access |
> L2307: | `object_access_grants` | Bounded non-case object access |
> L2308: | `case_state_versions` | Immutable case snapshots |
> L2309: 

## Scope

### In scope

- Implement canonical schema object `case_state_versions`: Immutable case snapshots.
- The focused validation needed to prove: `case_state_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§9.5; §20.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `case_state_versions`: Immutable case snapshots.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `case_state_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
