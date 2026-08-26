---
id: G-053
phase: G
stage: 7
executionPhase: G
kind: spike
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - G-038
unlocks:
  - G-054
  - G-066
  - G-069
  - G-071
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-053: Benchmark tenant/case/queue/time access paths, command bounds, and large-body externalization

**Phase:** G — Hosted migration and hardening  
**Track:** G.4 Deployment profiles, operations, recovery, performance, and compliance  
**Kind:** `spike`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-038`](g-038-add-standalone-hosted-shared-local-single-tenant-and-regulated-dedicated.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-054`](g-054-benchmark-event-audit-partitioning-and-implement-it-only-when-measured-t.md), [`G-069`](g-069-publish-backup-restore-upgrade-verification-runbooks-compatibility-horiz.md), [`G-071`](g-071-benchmark-integrity-anchor-cadence-independently-from-event-partitioning.md)  
**Canonical source:** `§§18.3, 32 NFR-005`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Benchmark tenant/case/queue/time access paths, command bounds, and large-body externalization. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L3411: ## 32. Nonfunctional requirements
> L3412:
> L3413: - **NFR-001 Security:** least privilege, fail-closed authorization, audited
> L3414: privilege use, secret redaction, and tenant-negative tests.
> L3415: - **NFR-002 Durability:** committed canonical state survives process, worker,
> L3416: queue, runtime, and deployment restart.
> L3417: - **NFR-003 Integrity:** constraints, hashes, idempotency, fencing, and
> L3418: reconciliation prevent silent contradiction.
> L3419: - **NFR-004 Availability:** no long-running case requires one long-lived process
> L3420: or lease.
> L3421: - **NFR-005 Scalability:** indexes and bounded commands support tenant, case,
> L3422: queue, and time access paths; large bodies are externalized.
> L3423: - **NFR-006 Reproducibility:** agent, model, tool, policy, schema, context,
> L3424: evidence, and code versions are attributable.
> L3425: - **NFR-007 Explainability:** accepted outcomes can be traced through events,
> L3426: evidence, decisions, and policies.
> L3427: - **NFR-008 Privacy:** purpose, classification, retention, redaction, export, and
> L3428: deletion are explicit and testable.
> L3429: - **NFR-009 Portability:** the HTTP/SDK contract is language-neutral; PostgreSQL
> L3430: is the canonical shared backend.
> L3431: - **NFR-010 Maintainability:** forward-only checksummed migrations and generated
> L3432: contracts prevent schema/API drift.
> L3433: - **NFR-011 Observability:** failures, waits, stale work, ambiguity, security,
> L3434: and migration drift are measurable.
> L3435: - **NFR-012 Recovery:** documented RPO/RTO and tested restore/reconciliation.
> L3436:

## Scope

### In scope

- Benchmark tenant/case/queue/time access paths, command bounds, and large-body externalization.
- The focused validation needed to prove: Published targets pass at expected scale without unbounded scans.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A small executable probe or benchmark using production-representative versions.
- Raw results and a concise decision record with constraints and rejected alternatives.
- Pinned versions/defaults or an explicit blocking result.

## Implementation steps

1. Read `§§18.3, 32 NFR-005` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. State the exact decision question and pass/fail criteria for: Benchmark tenant/case/queue/time access paths, command bounds, and large-body externalization.
4. Build the smallest executable probe using the exact candidate versions and production-relevant permissions/load.
5. Exercise happy path, unsupported behavior, failure/recovery, privilege, and version-drift cases.
6. Capture reproducible commands, environment, raw measurements, and limitations.
7. Record the selected default or a blocking result; update no normative identity or invariant without canonical change control.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Published targets pass at expected scale without unbounded scans.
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
