---
id: G-012
phase: G
stage: 7
executionPhase: G
kind: coordination
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - G-002
  - G-003
  - G-004
  - G-005
  - G-006
  - G-007
  - G-008
  - G-009
  - G-010
  - G-011
unlocks:
  - G-030
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-012: Run legacy contract tests for camelCase, cases, executions, read-only batch check, park, heartbeat, and stale attempt

**Phase:** G — Hosted migration and hardening  
**Track:** G.1 Full HTTP/SDK contract and Cogit compatibility  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-002`](g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md), [`G-003`](g-003-implement-legacy-context-as-immutable-request-metadata-without-using-it.md), [`G-004`](g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md), [`G-005`](g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md), [`G-006`](g-006-retain-exact-legacy-kernel-routes-through-canonical-commands-queries.md), [`G-007`](g-007-map-legacy-logical-queue-name-to-authorized-internal-routing.md), [`G-008`](g-008-implement-hosted-ai-org-compatibility-facades-for-auth-shape-translation.md), [`G-009`](g-009-implement-constrained-legacy-check-batch-find-or-create-claim-release-co.md), [`G-010`](g-010-publish-support-horizons-replacements-release-notes-and-deprecation-tele.md), [`G-011`](g-011-refuse-to-advertise-old-non-token-queue-clients-as-safe-for-concurrent-w.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-030`](g-030-execute-contract-hardening-foundation-backfill-shadow-per-tenant-cutover.md), [`G-FR-046`](g-fr-046-trace-and-prove-fr-046-preserve-compatible-cogit-sdk-serialization-and-l.md)  
**Canonical source:** `§33.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Run legacy contract tests for camelCase, cases, executions, read-only batch check, park, heartbeat, and stale attempt. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Coordinate and verify: Run legacy contract tests for camelCase, cases, executions, read-only batch check, park, heartbeat, and stale attempt.
- The focused validation needed to prove: Every §33.1 contract test passes.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§33.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Every §33.1 contract test passes.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`G-QA-001`](g-qa-001-verify-sdk-camelcase-payloads-round-trip-against-generated-openapi.md)
- [`G-QA-002`](g-qa-002-verify-datetimes-additive-fields-status-values-errors-and-idempotency-ar.md)
- [`G-QA-003`](g-qa-003-verify-legacy-cogit-clients-retain-documented-basic-case-execution-behav.md)
- [`G-QA-004`](g-qa-004-verify-legacy-cases-check-batch-remains-read-only-and-tenant-scoped.md)
- [`G-QA-005`](g-qa-005-verify-token-capable-clients-demonstrate-park-heartbeat-and-stale-attemp.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
