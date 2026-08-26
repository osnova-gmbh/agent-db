---
id: C-022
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
  - B-002
unlocks:
  - C-023
  - C-042
  - C-048
  - C-API-001
  - C-CMD-019
  - C-QA-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-022: Create object-backed `communications` with channel, participants, external IDs, artifact versions, action reference, and lifecycle

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-002`](../phase-b/b-002-create-cases-as-an-object-backed-current-projection-with-source-uniquene.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-023`](c-023-implement-record-communication-and-inbound-deduplication.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-API-001`](c-api-001-implement-http-resource-v1-communications.md), [`C-CMD-006`](c-cmd-006-implement-database-command-request-attention.md), [`C-CMD-007`](c-cmd-007-implement-database-command-resolve-attention.md), [`C-CMD-009`](c-cmd-009-implement-database-command-create-handoff.md), [`C-CMD-010`](c-cmd-010-implement-database-command-accept-handoff.md), [`C-CMD-011`](c-cmd-011-implement-database-command-reject-handoff.md), [`C-CMD-012`](c-cmd-012-implement-database-command-create-proposal.md), [`C-CMD-013`](c-cmd-013-implement-database-command-revise-proposal.md), [`C-CMD-014`](c-cmd-014-implement-database-command-submit-proposal.md), [`C-CMD-015`](c-cmd-015-implement-database-command-request-proposal-revision.md), [`C-CMD-016`](c-cmd-016-implement-database-command-accept-proposal.md), [`C-CMD-017`](c-cmd-017-implement-database-command-reject-proposal.md), [`C-CMD-018`](c-cmd-018-implement-database-command-withdraw-proposal.md), [`C-CMD-019`](c-cmd-019-implement-database-command-record-communication.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)  
**Canonical source:** `§13.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create object-backed `communications` with channel, participants, external IDs, artifact versions, action reference, and lifecycle. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1459: ### 13.8 Communications
> L1460:
> L1461: Communications are first-class case history, not merely transient messages.
> L1462: `communications` contains:
> L1463:
> L1464: - ID, tenant, case and related objects;
> L1465: - direction, channel, participants, and external message/thread IDs;
> L1466: - subject and body artifact;
> L1467: - status: `draft`, `approved`, `sent`, `delivered`, `failed`, `received`;
> L1468: - action and provider-attempt references;
> L1469: - occurred/recorded timestamps and classification.
> L1470:
> L1471: Sending is an external action. A `sent` projection requires provider evidence or
> L1472: an explicit reconciled outcome. Draft content and sent content are separate
> L1473: immutable artifact versions.
> L1474:

## Scope

### In scope

- Coordinate and verify: Create object-backed `communications` with channel, participants, external IDs, artifact versions, action reference, and lifecycle.
- The focused validation needed to prove: Draft and sent bodies are separate immutable versions; `sent` requires provider/reconciliation evidence.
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

1. Read `§13.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] Draft and sent bodies are separate immutable versions; `sent` requires provider/reconciliation evidence.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-DB-003`](c-db-003-implement-canonical-schema-object-communications-structured-inbound-outb.md)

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
