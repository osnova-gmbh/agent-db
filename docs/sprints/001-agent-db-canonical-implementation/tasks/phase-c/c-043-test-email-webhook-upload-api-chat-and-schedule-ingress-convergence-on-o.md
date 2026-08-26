---
id: C-043
phase: C
stage: 4
executionPhase: C
kind: coordination
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - C-004
  - C-015
  - C-023
  - C-046
unlocks:
  - C-048
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-043: Test email, webhook, upload, API, chat, and schedule ingress convergence on one canonical case

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-004`](c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md), [`C-015`](c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md), [`C-023`](c-023-implement-record-communication-and-inbound-deduplication.md), [`C-046`](c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-048`](c-048-run-and-record-the-phase-c-gate.md)  
**Canonical source:** `§§10.6, 33.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Test email, webhook, upload, API, chat, and schedule ingress convergence on one canonical case. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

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
> L3475: ### 33.3 Object and case tests
> L3476:
> L3477: - A case and typed domain object share stable object identity without storing
> L3478: domain state in the registry.
> L3479: - A subtype row with the wrong object type/class/storage target is rejected.
> L3480: - One case links to multiple customers/orders/invoices and one object may relate
> L3481: to multiple cases according to policy.
> L3482: - Scope/owner/assignment reads have one normalized authoritative source.
> L3483: - Concurrent case commands produce one winner and a structured conflict.
> L3484: - Event order and state version remain atomic with projection updates.
> L3485: - Task or execution success does not close a case.
> L3486: - Owner/accountable overlap is rejected when the active case/task contract is
> L3487: singular. When plural responsibility is explicitly enabled, overlap is
> L3488: bounded by policy and the singular projection is unavailable rather than
> L3489: choosing arbitrarily.
> L3490: - Completion fails until every deterministic requirement passes.
> L3491: - Reopen preserves and supersedes prior outcome.
> L3492: - A six-month virtual-time case waits without active process or lease and resumes
> L3493: with a reproducible timeline.
> L3494: - Email, webhook, upload, API, and schedule ingress for one source/object
> L3495: lifecycle converge on one case; ambiguous matching creates attention.
> L3496:

## Scope

### In scope

- Coordinate and verify: Test email, webhook, upload, API, chat, and schedule ingress convergence on one canonical case.
- The focused validation needed to prove: Same source/object lifecycle resolves once; ambiguity is quarantined or creates attention.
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

1. Read `§§10.6, 33.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Same source/object lifecycle resolves once; ambiguity is quarantined or creates attention.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-QA-002`](c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md)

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
