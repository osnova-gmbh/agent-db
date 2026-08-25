# B-DB-002: Implement canonical schema object `cases`: Current case projection and stream pointer

**Phase:** B — Cases and shared work  
**Track:** Canonical logical schema: §20.4  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-060`](../phase-a/a-060-create-objects-as-identity-governance-metadata-with-composite-tenant-typ.md), [`B-001`](b-001-create-versioned-case-types-with-object-type-state-schema-state-machine.md)  
**Unlocks:** [`B-002`](b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§8.5, 9.2; §20.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-002`](b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md)  

## Objective

Implement canonical schema object `cases`: Current case projection and stream pointer. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L630: ### 8.5 Cases as business objects
> L631: 
> L632: A case is always an `objects` row with `object_class = 'business'`, plus one
> L633: `cases` row using the same UUID as its primary key. `cases` carries the matching
> L634: `object_type_id`; a composite foreign key and protected constraint trigger
> L635: require it to equal both the object row type and the `case_types.object_type_id`.
> L636: 
> L637: A case may itself be the main business object—for example, a request, claim,
> L638: review, engagement, or project. It may also coordinate work around other objects,
> L639: such as a customer, order, invoice, product, shipment, or installation. Those
> L640: links use typed foreign keys and/or `object_relationships`.
> L641: 
> L642: The case is not automatically identical to its final product. It is the durable
> L643: operational lifecycle connecting the work, evidence, decisions, and effects
> L644: that produce or change business outcomes.
> L645: 
> L666: ### 9.2 Case projection
> L667: 
> L668: `cases` contains the current operational projection:
> L669: 
> L670: - `id uuid`, primary/foreign key to `objects`;
> L671: - `tenant_id`, `case_type_id`, `object_type_id`;
> L672: - `source_type`, `source_id`;
> L673: - `status`;
> L674: - optional `current_stage`;
> L675: - `current_goal`;
> L676: - optional `process_id`, `process_version`;
> L677: - `priority`;
> L678: - `current_state_version`;
> L679: - `next_event_sequence`;
> L680: - `current_stream_hash`;
> L681: - `opened_at`, `completed_at`;
> L682: - `final_outcome`;
> L683: - SDK-compatible `error` and structured `error_details`;
> L684: - bounded metadata;
> L685: - mutable-row `version` and timestamps.
> L686: 
> L687: Unique source key: `(tenant_id, source_type, source_id)`.
> L688: 
> L689: The `objects` row is authoritative for organization/workspace scope. The active
> L690: `case_participants` row with role `owner` is authoritative for ownership.
> L691: Convenience views may expose `organization_id`, `workspace_id`, and
> L692: `owner_principal_id` on a case response, but no independently writable duplicate
> L693: exists in `cases`.
> L694: 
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

- Implement canonical schema object `cases`: Current case projection and stream pointer.
- The focused validation needed to prove: `cases` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§§8.5, 9.2; §20.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `cases`: Current case projection and stream pointer.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `cases` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
