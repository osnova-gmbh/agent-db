---
id: C-QA-001
phase: C
stage: 4
executionPhase: C
kind: acceptance-test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - C-003
  - C-004
  - C-005
  - C-006
  - C-007
  - C-008
  - C-009
  - C-010
  - C-011
  - C-012
  - C-013
  - C-014
  - C-015
  - C-016
  - C-017
  - C-018
  - C-019
  - C-020
  - C-021
  - C-022
  - C-023
  - C-024
  - C-025
  - C-026
  - C-027
  - C-028
  - C-029
  - C-030
  - C-031
  - C-032
  - C-033
  - C-034
  - C-035
  - C-036
  - C-037
  - C-038
  - C-039
  - C-040
  - C-041
unlocks:
  - C-048
  - G-070
parent: C-042
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-QA-001: Verify: A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline

**Phase:** C — Long-running coordination  
**Track:** Canonical acceptance: 33.3 Object and case tests  
**Kind:** `acceptance-test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-003`](c-003-implement-human-approval-wait-expiry-as-explicit-expiry-escalation-never.md), [`C-004`](c-004-implement-event-external-status-wait-matching-with-typed-correlation-key.md), [`C-005`](c-005-create-versioned-schedules-with-timezone-misfire-template-validity-and-d.md), [`C-006`](c-006-create-durable-one-occurrence-timers.md), [`C-007`](c-007-implement-create-revise-disable-schedule-commands.md), [`C-008`](c-008-implement-create-cancel-timer-commands.md), [`C-009`](c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md), [`C-010`](c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md), [`C-011`](c-011-create-signal-types-and-immutable-signal-type-versions.md), [`C-012`](c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md), [`C-013`](c-013-implement-bounded-normalizers-for-constraint-permission-policy-provider.md), [`C-014`](c-014-implement-controller-routing-for-all-five-recoverability-classes.md), [`C-015`](c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md), [`C-016`](c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md), [`C-017`](c-017-implement-request-resolve-attention-commands.md), [`C-018`](c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md), [`C-019`](c-019-implement-record-decision-and-supersession.md), [`C-020`](c-020-create-object-backed-handoffs-with-source-destination-scope-evidence-man.md), [`C-021`](c-021-implement-create-accept-reject-expire-complete-handoff-commands.md), [`C-022`](c-022-create-object-backed-communications-with-channel-participants-external-i.md), [`C-023`](c-023-implement-record-communication-and-inbound-deduplication.md), [`C-024`](c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md), [`C-025`](c-025-implement-create-revise-submit-withdraw-and-expiry-proposal-commands.md), [`C-026`](c-026-implement-request-revision-accept-and-reject-proposal-commands.md), [`C-027`](c-027-implement-competing-proposal-closure-according-to-a-versioned-selection.md), [`C-028`](c-028-create-preferences-and-preference-bindings-with-version-scope-priority-v.md), [`C-029`](c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md), [`C-030`](c-030-spike-and-select-the-bounded-deterministic-policy-guard-expression-engin.md), [`C-031`](c-031-implement-policy-publication-checksum-test-vector-validation-and-signed.md), [`C-032`](c-032-implement-deterministic-policy-binding-collection-and-conflict-resolutio.md), [`C-033`](c-033-create-state-machines-immutable-state-machine-versions-state-machine-sta.md), [`C-034`](c-034-implement-state-machine-publication-and-deterministic-validation.md), [`C-035`](c-035-implement-the-generic-atomic-transition-command.md), [`C-036`](c-036-bind-canonical-case-task-work-action-and-governance-lifecycles-to-exact.md), [`C-037`](c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md), [`C-038`](c-038-implement-create-checkpoint-with-current-attempt-fencing.md), [`C-039`](c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md), [`C-040`](c-040-implement-safe-resume-orchestration-from-checkpoint-and-current-canonica.md), [`C-041`](c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md)  
**Canonical source:** `§33.3`; canonical lines 3492–3493  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md)

## Objective

Verify: A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3492: - A six-month virtual-time case waits without active process or lease and resumes
> L3493: with a reproducible timeline.

## Scope

### In scope

- Verify: A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline.
- The focused validation needed to prove: A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One focused automated test file or one narrowly scoped case in the owning suite.
- Minimal fixtures that expose the exact positive and negative behavior.
- Recorded test command and result in the task handoff.

## Implementation steps

1. Read `§33.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] A six-month virtual-time case waits without active process or lease and resumes with a reproducible timeline.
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
