---
id: A-004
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
  - A-001
unlocks:
  - A-005
  - A-091
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources: []
migrationSlot: null
---

# A-004: Add formatting, type, export, and dependency/source-boundary checks for every AgentDb package

**Phase:** A — Executable foundation  
**Track:** A.1 Repository, toolchain, images, and migration foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-001`](a-001-create-top-level-agentdb-package-boundaries-for-database-migrations-api.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`A-005`](a-005-add-unit-database-integration-contract-and-end-to-end-ci-jobs.md)  
**Canonical source:** `§32 NFR-010`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add formatting, linting, type-checking, public-export validation, and dependency-boundary commands for every AgentDb package. The ticket is complete only when CI can detect both ordinary code defects and architecture-contract violations.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Add formatting, linting, type-checking, export-map validation, and dependency-graph checks for every AgentDb package.
- Enforce no cycles, forbidden dependency directions, cross-package deep imports, server imports from SDK/runtime, production imports from test support, concrete adapters imported by application code, protected-table DML outside database commands/migrations, vendor queue types in public contracts, or overlap among API/coordinator/artifact/migration capabilities.
- Allow the intentional API-to-contracts edge while rejecting contracts-to-API and every other reverse edge.
- The focused validation needed to prove: CI runs each check separately and rejects one fixture per forbidden dependency category.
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

1. Read `§32 NFR-010` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add independently runnable format, lint, and type-check commands for each package and the workspace root.
4. Validate every package's declared public export map and reject deep imports into another package's internal files.
5. Add a dependency-graph rule set implementing every allowed/forbidden edge in the architecture contract, including allowed API-to-contracts and forbidden contracts-to-API edges.
6. Add fixtures for a cycle, application-to-adapter import, API-to-coordinator internal import, SDK-to-server import, production-to-test-support import, and undeclared deep import.
7. Add source-boundary fixtures that attempt protected-table DML outside database migrations/commands and expose a `pg-boss` table/type through a public contract.
8. Add type/fixture assertions that API/coordinator command and queue capabilities, API artifact transfer and coordinator retention/deletion capabilities, and signed-module migrator and governed-schema executor authorities are non-overlapping; request-bound capabilities cannot be constructed without the unit-of-work scope.
9. Make each fixture fail for the expected architecture reason and make the clean scaffold pass.
10. Document the commands consumed by local development and CI.
11. Review the final diff against the non-goals and write the handoff evidence.

## Required test cases

- [ ] Clean package graph passes format, lint, type, exports, and dependency checks.
- [ ] Each forbidden-edge fixture fails with the owning rule and package names.
- [ ] A package cycle fails even when individual packages type-check.
- [ ] Undeclared/deep imports fail even when the target file exists.
- [ ] API-to-contracts passes and contracts-to-API fails.
- [ ] Protected-table DML outside database migrations/commands fails.
- [ ] A vendor queue table/type in a public contract fails.
- [ ] API/coordinator command/queue overlap, API/coordinator artifact overlap, and migrator/executor authority overlap fail.

## Acceptance criteria

- [ ] CI can run each check separately and all pass on the clean scaffold.
- [ ] Dependency checks enforce the complete allowed graph from the architecture contract.
- [ ] Export checks expose only declared public entry points.
- [ ] Architecture fixtures prove each prohibited dependency is rejected.
- [ ] Source-boundary checks reject direct protected-table DML and vendor-type leakage.
- [ ] Process-specific port checks preserve API/coordinator least privilege, separate artifact deletion, distinct migrator/executor authority, and request transaction scope.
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
