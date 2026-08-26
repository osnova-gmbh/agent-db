---
id: E-003
phase: E
stage: 6
executionPhase: E
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-064
  - A-069
  - C-011
  - C-029
  - E-001
unlocks:
  - E-005
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-003: Expose `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`, `policy_catalog`, and `module_catalog` as read-only views over authoritative tables

**Phase:** E — Domain platform  
**Track:** E.1 Semantic catalog, reference data, and signed modules  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-001`](e-001-populate-and-govern-semantic-schema-metadata-over-the-phase-a-catalog-fo.md), [`A-064`](../phase-a/a-064-create-object-relationship-types-with-direction-inverse-label-allowed-ty.md), [`A-069`](../phase-a/a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md), [`C-011`](../phase-c/c-011-create-signal-types-and-immutable-signal-type-versions.md), [`C-029`](../phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-005`](e-005-implement-one-bounded-versioned-catalog-bundle-artifact-for-tenant-works.md)  
**Canonical source:** `§18.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Expose `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`, `policy_catalog`, and `module_catalog` as read-only views over authoritative tables. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1885: ### 18.1 Semantic catalog
> L1886:
> L1887: Agents must not discover an entire database by repeatedly querying raw
> L1888: `information_schema`. AgentDb maintains a versioned, agent-readable semantic
> L1889: catalog synchronized with installed schemas.
> L1890:
> L1891: `schema_catalog` records approved schemas, tables, views, materialized views,
> L1892: functions, and object types:
> L1893:
> L1894: - physical qualified name and stable semantic ID;
> L1895: - owning tenant/module and version;
> L1896: - business purpose and authoritative/derived classification;
> L1897: - mutability class;
> L1898: - object-registration policy;
> L1899: - access and retention classification;
> L1900: - expected row scale and query guidance;
> L1901: - status, checksum, and timestamps.
> L1902:
> L1903: `column_catalog` records:
> L1904:
> L1905: - stable column semantic ID;
> L1906: - data type, nullability, units, format, and sensitivity;
> L1907: - business meaning, examples, and quality rules;
> L1908: - natural-key and relationship semantics;
> L1909: - whether safe for context, search, export, or aggregation;
> L1910: - deprecation and replacement metadata.
> L1911:
> L1912: `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`,
> L1913: `policy_catalog`, and `module_catalog` expose corresponding versioned semantics.
> L1914: These names are catalog views over the authoritative relationship, event type,
> L1915: signal type, policy, and module tables; they are not duplicate writable stores.
> L1916:
> L1917: Catalog records combine introspected facts with reviewed semantic annotations.
> L1918: They are refreshed and validated in the same migration workflow that changes the
> L1919: schema. An upgrade is not complete while physical schema and semantic catalog
> L1920: disagree.
> L1921:
> L1922: The catalog service exposes one bounded, versioned **catalog bundle** for a
> L1923: tenant/workspace/module scope. It returns the relevant objects, tables, columns,
> L1924: relationships, event/signal types, commands, policies, examples, checksums, and
> L1925: compatibility versions in one artifact/reference. Agents must not require
> L1926: hundreds of metadata round trips to understand an authorized domain.
> L1927:

## Scope

### In scope

- Expose `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`, `policy_catalog`, and `module_catalog` as read-only views over authoritative tables.
- The focused validation needed to prove: No duplicate writable semantic store exists.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§18.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: No duplicate writable semantic store exists.
4. Implement only this behavior: Expose `relationship_catalog`, `event_type_catalog`, `signal_type_catalog`, `policy_catalog`, and `module_catalog` as read-only views over authoritative tables.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Same-key replay and different-payload conflict.

## Acceptance criteria

- [ ] No duplicate writable semantic store exists.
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
