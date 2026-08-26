---
id: C-023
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
  - C-022
unlocks:
  - C-042
  - C-043
  - C-047
  - C-048
  - C-QA-001
  - C-QA-002
  - G-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-023: Implement `record_communication` and inbound deduplication

**Phase:** C — Long-running coordination  
**Track:** C.1 Waits, schedules, signals, and collaboration  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`C-022`](c-022-create-object-backed-communications-with-channel-participants-external-i.md), [`A-077`](../phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-043`](c-043-test-email-webhook-upload-api-chat-and-schedule-ingress-convergence-on-o.md), [`C-046`](c-046-implement-one-shared-tenant-bound-ingress-resolver-for-email-upload-api.md), [`C-047`](c-047-register-wait-communication-decision-attention-and-checkpoint-completion.md), [`C-FR-026`](c-fr-026-trace-and-prove-fr-026-store-structured-communications-waits-signals-dec.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`C-QA-002`](c-qa-002-verify-email-webhook-upload-api-and-schedule-ingress-for-one-source-obje.md), [`G-001`](../phase-g/g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)  
**Canonical source:** `§23.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement `record_communication` and inbound deduplication. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2782: ### 23.6 Waits and collaboration
> L2783:
> L2784: - `create_wait`, `satisfy_wait`, `cancel_wait`;
> L2785: - `request_attention`, `resolve_attention`;
> L2786: - `record_decision`;
> L2787: - `create_handoff`, `accept_handoff`, `reject_handoff`;
> L2788: - `create_proposal`, `revise_proposal`, `submit_proposal`,
> L2789: `request_proposal_revision`, `accept_proposal`, `reject_proposal`,
> L2790: `withdraw_proposal`;
> L2791: - `record_communication`.
> L2792:

## Scope

### In scope

- Coordinate and verify: Implement `record_communication` and inbound deduplication.
- The focused validation needed to prove: Repeated external message ID creates one communication and accepted event.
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

1. Read `§23.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Repeated external message ID creates one communication and accepted event.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`C-CMD-006`](c-cmd-006-implement-database-command-request-attention.md)
- [`C-CMD-007`](c-cmd-007-implement-database-command-resolve-attention.md)
- [`C-CMD-009`](c-cmd-009-implement-database-command-create-handoff.md)
- [`C-CMD-010`](c-cmd-010-implement-database-command-accept-handoff.md)
- [`C-CMD-011`](c-cmd-011-implement-database-command-reject-handoff.md)
- [`C-CMD-012`](c-cmd-012-implement-database-command-create-proposal.md)
- [`C-CMD-013`](c-cmd-013-implement-database-command-revise-proposal.md)
- [`C-CMD-014`](c-cmd-014-implement-database-command-submit-proposal.md)
- [`C-CMD-015`](c-cmd-015-implement-database-command-request-proposal-revision.md)
- [`C-CMD-016`](c-cmd-016-implement-database-command-accept-proposal.md)
- [`C-CMD-017`](c-cmd-017-implement-database-command-reject-proposal.md)
- [`C-CMD-018`](c-cmd-018-implement-database-command-withdraw-proposal.md)
- [`C-CMD-019`](c-cmd-019-implement-database-command-record-communication.md)
- [`C-API-001`](c-api-001-implement-http-resource-v1-communications.md)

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
