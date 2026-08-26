---
id: A-018
phase: A
stage: 0
executionPhase: A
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
  - A-015
unlocks:
  - A-028
  - A-031
  - A-091
  - A-094
  - A-096
  - A-099
  - A-102
  - A-DB-002
  - A-DB-031
  - A-DB-033
  - A-DB-039
  - A-DB-042
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-018: Add common SQL domains/helpers for UUIDs, UTC `timestamptz`, bounded JSONB, versions, and canonical status checks

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-015`](a-015-create-the-agent-core-pgboss-trusted-support-and-empty-derived-namespace.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-028`](a-028-implement-reusable-audit-timestamp-handling-without-hidden-business-writ.md), [`A-031`](a-031-create-the-tenants-table-statuses-isolation-profiles-lifecycle-version-s.md), [`A-094`](a-094-create-classification-profiles-with-tenant-ownership-stable-identity-sta.md), [`A-096`](a-096-create-retention-profiles-with-tenant-ownership-stable-identity-status-a.md), [`A-099`](a-099-create-the-modules-registry-with-stable-identity-signing-authority-statu.md), [`A-102`](a-102-create-tenant-bound-schema-catalog-roots-with-exact-module-and-schema-ve.md), [`A-DB-002`](a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md), [`A-DB-031`](a-db-031-implement-canonical-schema-object-classification-profiles-versioned-data.md), [`A-DB-033`](a-db-033-implement-canonical-schema-object-retention-profiles-versioned-retention.md), [`A-DB-039`](a-db-039-implement-canonical-schema-object-modules-installed-signed-modules.md), [`A-DB-042`](a-db-042-implement-canonical-schema-object-schema-catalog-agent-facing-schema-sem.md)  
**Canonical source:** `§§20.1, 32`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add common SQL domains/helpers for UUIDs, UTC `timestamptz`, bounded JSONB, versions, and canonical status checks. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2223: ### 20.1 Common conventions
> L2224:
> L2225: - Canonical IDs are PostgreSQL-generated UUIDs.
> L2226: - All timestamps are `timestamptz` in UTC.
> L2227: - Mutable projections have `version bigint`, `created_at`, and `updated_at`.
> L2228: - Tenant rows carry `tenant_id` directly.
> L2229: - Cross-tenant accidents are prevented with composite foreign keys containing
> L2230: `tenant_id`.
> L2231: - State values use text plus check/catalog constraints for additive evolution.
> L2232: - Natural keys are explicitly unique inside their tenant/source scope.
> L2233: - JSONB is bounded and schema-validated.
> L2234: - Large bodies are artifacts.
> L2235: - Business closure uses state; evidence is not cascade-deleted.
> L2236:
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

- Add common SQL domains/helpers for UUIDs, UTC `timestamptz`, bounded JSONB, versions, and canonical status checks.
- The focused validation needed to prove: Migration tests reject naive timestamps, unbounded extension payloads, and invalid statuses.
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

1. Read `§§20.1, 32` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Migration tests reject naive timestamps, unbounded extension payloads, and invalid statuses.
4. Implement only this behavior: Add common SQL domains/helpers for UUIDs, UTC `timestamptz`, bounded JSONB, versions, and canonical status checks.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Migration tests reject naive timestamps, unbounded extension payloads, and invalid statuses.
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
