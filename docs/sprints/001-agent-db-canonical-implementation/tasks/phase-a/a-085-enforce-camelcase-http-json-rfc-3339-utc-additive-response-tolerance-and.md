---
id: A-085
phase: A
stage: 0
executionPhase: A
kind: contract
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-084
unlocks:
  - A-091
  - G-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-091
resources:
  - contract:json-schema
  - contract:openapi
migrationSlot: null
---

# A-085: Enforce camelCase HTTP JSON, RFC 3339 UTC, additive response tolerance, and versioned breaking semantics

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `contract`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-084`](a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md)
**requiredLeaves:** []
**gateMemberships:** ["A-091"]
**Unlocks:** [`G-002`](../phase-g/g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md)  
**Canonical source:** `§24.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Enforce camelCase HTTP JSON, RFC 3339 UTC, additive response tolerance, and versioned breaking semantics. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2833: ### 24.1 Contract generation
> L2834:
> L2835: This document owns semantic meaning and invariants. SDK-exported JSON Schema and
> L2836: generated, committed OpenAPI are the executable release contracts for exact
> L2837: payload shapes, methods, headers, status codes, and errors; they are subordinate
> L2838: to this specification and may not silently change its semantics. Every release
> L2839: records their versions and checksums. Contract tests require all three to agree.
> L2840:
> L2841: HTTP JSON is camelCase. Database and Python internals may use snake_case.
> L2842: Datetimes use RFC 3339 UTC. Unknown additive response fields are tolerated.
> L2843: Breaking semantics require a versioned contract.
> L2844:

## Scope

### In scope

- Enforce camelCase HTTP JSON, RFC 3339 UTC, additive response tolerance, and versioned breaking semantics.
- The focused validation needed to prove: Round-trip fixtures cover names, times, additive fields, and version errors.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Source model or route implementation in the package established by A-001.
- Regenerated committed OpenAPI/JSON Schema/client fixtures affected by this task.
- Focused contract and authorization tests.

## Implementation steps

1. Read `§24.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the exact request, response, error, and compatibility behavior for: Enforce camelCase HTTP JSON, RFC 3339 UTC, additive response tolerance, and versioned breaking semantics.
4. Route mutations through the canonical command boundary; do not add direct table DML, hidden workflow, or a second writer.
5. Apply authentication, transaction-local request context, effective-access filtering, idempotency, and stable error mapping.
6. Regenerate committed schemas/contracts/clients and inspect the diff for unintended breaking changes.
7. Add round-trip, authorization-negative, additive-field, and stable-error fixtures.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Round-trip fixtures cover names, times, additive fields, and version errors.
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
