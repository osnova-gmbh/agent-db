---
id: G-002
phase: G
stage: 7
executionPhase: G
kind: contract
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-083
  - A-084
  - A-085
  - G-001
unlocks:
  - G-012
  - G-072
  - G-QA-001
  - G-QA-002
  - G-QA-003
  - G-QA-004
  - G-QA-005
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources:
  - contract:json-schema
  - contract:openapi
migrationSlot: null
---

# G-002: Publish contract fixtures for every required error class, idempotency behavior, status, time, and additive field

**Phase:** G — Hosted migration and hardening  
**Track:** G.1 Full HTTP/SDK contract and Cogit compatibility  
**Kind:** `contract`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-083`](../phase-a/a-083-implement-the-stable-error-envelope-with-code-safe-message-correlation-i.md), [`A-084`](../phase-a/a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md), [`A-085`](../phase-a/a-085-enforce-camelcase-http-json-rfc-3339-utc-additive-response-tolerance-and.md), [`G-001`](g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-012`](g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md), [`G-QA-001`](g-qa-001-verify-sdk-camelcase-payloads-round-trip-against-generated-openapi.md), [`G-QA-002`](g-qa-002-verify-datetimes-additive-fields-status-values-errors-and-idempotency-ar.md), [`G-QA-003`](g-qa-003-verify-legacy-cogit-clients-retain-documented-basic-case-execution-behav.md), [`G-QA-004`](g-qa-004-verify-legacy-cases-check-batch-remains-read-only-and-tenant-scoped.md), [`G-QA-005`](g-qa-005-verify-token-capable-clients-demonstrate-park-heartbeat-and-stale-attemp.md)  
**Canonical source:** `§§24.1, 24.3, 33.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Publish contract fixtures for every required error class, idempotency behavior, status, time, and additive field. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L2866: ### 24.3 Errors
> L2867:
> L2868: Errors include stable code, message, correlation ID, retryability, and structured
> L2869: details. Required classes include:
> L2870:
> L2871: - `authentication_required`;
> L2872: - `permission_denied`;
> L2873: - `tenant_scope_violation`;
> L2874: - `not_found`;
> L2875: - `version_conflict`;
> L2876: - `idempotency_conflict`;
> L2877: - `stale_attempt`;
> L2878: - `invalid_transition`;
> L2879: - `policy_denied`;
> L2880: - `approval_required`;
> L2881: - `completion_requirements_unmet`;
> L2882: - `action_reconciliation_required`;
> L2883: - `capability_not_installed`;
> L2884: - `validation_failed`;
> L2885: - `rate_limited`.
> L2886:
> L2887: Authorization failures must not leak cross-tenant existence.
> L2888:
> L3439: ### 33.1 Contract tests
> L3440:
> L3441: - SDK camelCase payloads round-trip against generated OpenAPI.
> L3442: - Datetimes, additive fields, status values, errors, and idempotency are fixed
> L3443: by fixtures.
> L3444: - Legacy Cogit clients retain documented basic case/execution behavior.
> L3445: - Legacy `cases.check_batch` remains read-only and tenant-scoped.
> L3446: - Token-capable clients demonstrate park, heartbeat, and stale-attempt errors.
> L3447:

## Scope

### In scope

- Publish contract fixtures for every required error class, idempotency behavior, status, time, and additive field.
- The focused validation needed to prove: SDK JSON Schema, OpenAPI, server, and clients round-trip all fixtures.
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

1. Read `§§24.1, 24.3, 33.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the exact request, response, error, and compatibility behavior for: Publish contract fixtures for every required error class, idempotency behavior, status, time, and additive field.
4. Route mutations through the canonical command boundary; do not add direct table DML, hidden workflow, or a second writer.
5. Apply authentication, transaction-local request context, effective-access filtering, idempotency, and stable error mapping.
6. Regenerate committed schemas/contracts/clients and inspect the diff for unintended breaking changes.
7. Add round-trip, authorization-negative, additive-field, and stable-error fixtures.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Same-key replay and different-payload conflict.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] SDK JSON Schema, OpenAPI, server, and clients round-trip all fixtures.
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
