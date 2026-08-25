# A-DB-024: Implement canonical schema object `event_types`: Namespaced event schemas

**Phase:** A — Executable foundation  
**Track:** Canonical logical schema: §20.5  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-058`](a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md)  
**Unlocks:** [`A-069`](a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§10.1; §20.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-069`](a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md)  

## Objective

Implement canonical schema object `event_types`: Namespaced event schemas. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L815: ### 10.1 Event model
> L816: 
> L817: AgentDb uses one immutable event envelope with explicit stream membership.
> L818: 
> L819: `events` contains:
> L820: 
> L821: - `id uuid`;
> L822: - `tenant_id`;
> L823: - `event_type_id` and namespaced event name;
> L824: - schema version;
> L825: - category: `business`, `runtime`, `security`, `governance`, or `integration`;
> L826: - source system, source event ID, and idempotency key;
> L827: - `occurred_at` from the source and `recorded_at` from AgentDb;
> L828: - principal, agent version, and service attribution where applicable;
> L829: - correlation ID and optional causation event ID;
> L830: - bounded payload or payload artifact reference;
> L831: - canonical payload hash and record hash;
> L832: - exact classification-profile and retention-profile versions.
> L833: 
> L834: `occurred_at` is informational ordering. Source clocks are not trusted to define
> L835: case or execution order.
> L836: 
> L837: `event_types` records namespace, schema version, payload schema, owner, allowed
> L838: categories, retention class, and lifecycle.
> L839: 
> L2310: ### 20.5 Event, trace, and audit tables
> L2311: 
> L2312: | Table | Purpose |
> L2313: | --- | --- |
> L2314: | `event_types` | Namespaced event schemas |
> L2315: | `events` | Immutable event envelope |
> L2316: | `event_objects` | Immutable multi-object attribution assertions |
> L2317: | `event_attribution_heads` | Effective attribution-chain projection |
> L2318: | `event_relationships` | Non-causal/derived event relationships |
> L2319: | `case_event_stream` | Authoritative per-case ordering/hash chain |
> L2320: | `execution_event_stream` | Authoritative per-execution ordering/hash chain |
> L2321: | `tenant_audit_stream` | Tenant security/governance ordering/hash chain |
> L2322: | `execution_steps` | Queryable ordered execution projection |
> L2323: | `model_calls` | Normalized model-call projection |
> L2324: | `tool_calls` | Normalized tool-call projection |
> L2325: | `audit_events` | Immutable security/administration ledger |
> L2326: | `integrity_anchors` | External hash-chain anchors and verification |
> L2327: 

## Scope

### In scope

- Implement canonical schema object `event_types`: Namespaced event schemas.
- The focused validation needed to prove: `event_types` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§10.1; §20.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `event_types`: Namespaced event schemas.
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

- [ ] `event_types` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
