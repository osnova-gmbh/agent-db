---
id: C-015
phase: C
stage: 4
executionPhase: C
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
  - A-077
  - C-012
unlocks:
  - C-042
  - C-043
  - C-046
  - C-048
  - C-API-003
  - C-QA-001
  - C-QA-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-015: Implement `ingest_signal` through inbox deduplication and typed event emission

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-077`](../phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md), [`C-012`](c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-043`](c-043-test-email-webhook-upload-api-chat-and-schedule-ingress-convergence-on-o.md), [`C-046`](c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`C-QA-002`](c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md)  
**Canonical source:** `§§10.6, 23.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement `ingest_signal` through inbox deduplication and typed event emission. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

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
> L2753: ### 23.3 Events and signals
> L2754:
> L2755: - `ingest_signal`;
> L2756: - internal typed `emit_event`;
> L2757: - `correct_event_attribution`;
> L2758: - event/timeline queries;
> L2759: - projection rebuild through coordinator-only functions.
> L2760:
> L2761: There is no public unattributed `append_case_event` command.
> L2762:

## Scope

### In scope

- Coordinate and verify: Implement `ingest_signal` through inbox deduplication and typed event emission.
- The focused validation needed to prove: Duplicate source IDs return one signal/event result and arbitrary case facts remain impossible.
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

1. Read `§§10.6, 23.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Same-key replay and different-payload conflict.

## Acceptance criteria

- [ ] Duplicate source IDs return one signal/event result and arbitrary case facts remain impossible.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-CMD-001`](c-cmd-001-implement-database-command-ingest-signal.md)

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
