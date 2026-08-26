---
id: A-077
phase: A
stage: 1
executionPhase: A
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-024
unlocks:
  - A-106
  - C-004
  - C-015
  - C-023
  - C-046
  - C-049
  - C-API-001
  - C-CMD-001
  - C-CMD-019
  - D-037
  - G-015
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-077: Create `inbox_messages` with source identity, payload commitment, processing status, result, and deduplication

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-024`](a-024-create-a-forced-rls-policy-template-with-both-using-and-with-check.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`C-004`](../phase-c/c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md), [`C-015`](../phase-c/c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md), [`C-023`](../phase-c/c-023-implement-record-communication-and-inbound-deduplication.md), [`C-API-001`](../phase-c/c-api-001-implement-http-resource-v1-communications.md), [`C-CMD-001`](../phase-c/c-cmd-001-implement-database-command-ingest-signal.md), [`C-CMD-006`](../phase-c/c-cmd-006-implement-database-command-request-attention.md), [`C-CMD-007`](../phase-c/c-cmd-007-implement-database-command-resolve-attention.md), [`C-CMD-009`](../phase-c/c-cmd-009-implement-database-command-create-handoff.md), [`C-CMD-010`](../phase-c/c-cmd-010-implement-database-command-accept-handoff.md), [`C-CMD-011`](../phase-c/c-cmd-011-implement-database-command-reject-handoff.md), [`C-CMD-012`](../phase-c/c-cmd-012-implement-database-command-create-proposal.md), [`C-CMD-013`](../phase-c/c-cmd-013-implement-database-command-revise-proposal.md), [`C-CMD-014`](../phase-c/c-cmd-014-implement-database-command-submit-proposal.md), [`C-CMD-015`](../phase-c/c-cmd-015-implement-database-command-request-proposal-revision.md), [`C-CMD-016`](../phase-c/c-cmd-016-implement-database-command-accept-proposal.md), [`C-CMD-017`](../phase-c/c-cmd-017-implement-database-command-reject-proposal.md), [`C-CMD-018`](../phase-c/c-cmd-018-implement-database-command-withdraw-proposal.md), [`C-CMD-019`](../phase-c/c-cmd-019-implement-database-command-record-communication.md), [`D-037`](../phase-d/d-037-implement-signed-provider-callback-ingestion-through-inbox-and-unique-pr.md), [`G-015`](../phase-g/g-015-implement-atomic-source-outbox-lifecycle-synchronization-with-stable-ids.md)  
**Canonical source:** `§§10.6, 20.9`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create `inbox_messages` with source identity, payload commitment, processing status, result, and deduplication. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1003: ### 10.6 Event ingestion
> L1004:
> L1005: At-least-once submission is deduplicated by
> L1006: `(tenant_id, source_system, source_event_id)` or a scoped idempotency key.
> L1007: External clients do not receive a general ability to append arbitrary case
> L1008: facts. They invoke typed commands or `ingest_signal`; those operations validate
> L1009: authority and emit attributed events.
> L1010:
> L1011: Email, upload, API, webhook, chat, schedule, provider callback, and human UI
> L1012: entry points use the same versioned case-resolution rules and source/object
> L1013: identity map. They update one existing canonical case when they concern the same
> L1014: business lifecycle; they must not create channel-specific realities. Ambiguous
> L1015: resolution is quarantined or sent to attention rather than silently creating a
> L1016: second case.
> L1017:
> L2386: ### 20.9 Action and integration tables
> L2387:
> L2388: | Table | Purpose |
> L2389: | --- | --- |
> L2390: | `actions` | External-effect identity and current lifecycle projection |
> L2391: | `action_intents` | Immutable provider/tool intent and safety contract |
> L2392: | `action_provider_operations` | Stable external-effect/provider identity |
> L2393: | `action_attempts` | Provider dispatch/reconciliation attempts |
> L2394: | `inbox_messages` | Inbound deduplication |
> L2395: | `outbox_messages` | Transactional publication |
> L2396: | `idempotency_records` | API command retry results |
> L2397: | `maintenance_claims` | Fenced bounded coordinator work |
> L2398: | `migration_cutovers` | Per-tenant authoritative-writer and rollback boundary |
> L2399:

## Scope

### In scope

- Coordinate and verify: Create `inbox_messages` with source identity, payload commitment, processing status, result, and deduplication.
- The focused validation needed to prove: Duplicate source delivery produces one accepted semantic result.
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

1. Read `§§10.6, 20.9` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Same-key replay and different-payload conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Duplicate source delivery produces one accepted semantic result.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-035`](a-db-035-implement-canonical-schema-object-inbox-messages-inbound-deduplication.md)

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
