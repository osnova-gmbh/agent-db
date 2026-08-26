---
id: E-015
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
  - D-021
  - E-008
unlocks:
  - E-047
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-015: Add historical-version strategy validation for every context-addressable module object

**Phase:** E — Domain platform  
**Track:** E.1 Semantic catalog, reference data, and signed modules  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-008`](e-008-implement-module-registry-lifecycle-and-installation-metadata-over-the-p.md), [`D-021`](../phase-d/d-021-add-module-historical-strategy-registration-and-historical-version-unava.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-047`](e-047-test-typed-module-installation-catalog-physical-consistency-and-tenant-o.md)  
**Canonical source:** `§§13.6, 18.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add historical-version strategy validation for every context-addressable module object. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1416: ### 13.6 Context precedence
> L1417:
> L1418: Default precedence is:
> L1419:
> L1420: 1. current typed domain state and case projection;
> L1421: 2. effective deterministic policies and requirements;
> L1422: 3. current accepted decisions;
> L1423: 4. current authenticated user request or instruction;
> L1424: 5. immutable source evidence;
> L1425: 6. versioned operating instructions;
> L1426: 7. preferences;
> L1427: 8. summaries and conversations;
> L1428: 9. hypotheses.
> L1429:
> L1430: A current user request may ask to change state or supersede a decision, but it is
> L1431: not itself canonical truth and cannot bypass policy. The corresponding command
> L1432: or new decision must be accepted before the projection changes.
> L1433:
> L1434: Historical context mode reconstructs versions valid at a requested time or event
> L1435: sequence. Hybrid mode includes historical evidence plus clearly labeled current
> L1436: policy. The two must never be silently mixed.
> L1437:
> L1438: Every tenant module declares whether and how each resource supports historical
> L1439: versions: immutable row versions, bitemporal rows, event reducer, or snapshot
> L1440: artifacts. Historical reconstruction fails explicitly with
> L1441: `historical_version_unavailable` when an exact requested version cannot be
> L1442: proved; it never substitutes a current mutable row.
> L1443:
> L1951: ### 18.3 Tenant-domain modeling norms
> L1952:
> L1953: Tenant modules must:
> L1954:
> L1955: - use typed columns, primary keys, natural-key uniqueness, foreign keys, and
> L1956: deterministic constraints for important business state;
> L1957: - use `objects` only for first-class identity, never as a substitute for typed
> L1958: tables;
> L1959: - include direct `tenant_id` on shared/cross-schema references;
> L1960: - represent monetary values with amount and currency;
> L1961: - represent effective and recorded time separately where the domain requires
> L1962: bitemporal meaning;
> L1963: - declare and implement the historical-version strategy for every
> L1964: context-addressable first-class object;
> L1965: - use explicit status/lifecycle fields and versioned transition contracts;
> L1966: - document tables and columns in the semantic catalog;
> L1967: - treat soft deletion as a domain/retention decision rather than a universal
> L1968: default;
> L1969: - keep analytical denormalization in derived views/tables;
> L1970: - bound, validate, and document every JSONB extension.
> L1971:
> L1972: SQL and query contracts also follow these norms:
> L1973:
> L1974: - every query has an explicit tenant and authorization scope;
> L1975: - keyset pagination is the default for mutable/high-volume collections;
> L1976: - `OFFSET` pagination is limited to bounded administrative views;
> L1977: - request paths prohibit unbounded scans and declare time/row/byte budgets;
> L1978: - cursors contain a stable sort tuple and version, not opaque mutable state;
> L1979: - typed set operations and prepared statements replace per-row loops;
> L1980: - query examples and indexes are cataloged with the read contract.
> L1981:
> L1982: Views expose stable read contracts. Materialized views are derived and carry
> L1983: refresh status. Partitioning is introduced from measured volume and retention
> L1984: needs, not by default.
> L1985:

## Scope

### In scope

- Add historical-version strategy validation for every context-addressable module object.
- The focused validation needed to prove: Module publication fails without immutable, bitemporal, reducer, or snapshot strategy.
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

1. Read `§§13.6, 18.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Module publication fails without immutable, bitemporal, reducer, or snapshot strategy.
4. Implement only this behavior: Add historical-version strategy validation for every context-addressable module object.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Module publication fails without immutable, bitemporal, reducer, or snapshot strategy.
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
