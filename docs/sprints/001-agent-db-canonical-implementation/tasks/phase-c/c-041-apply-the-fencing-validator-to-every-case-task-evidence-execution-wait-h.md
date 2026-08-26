---
id: C-041
phase: C
stage: 3
executionPhase: C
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
  - B-030
  - C-002
  - C-017
  - C-021
  - C-038
unlocks:
  - B-111
  - C-042
  - C-FR-019
  - C-QA-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# C-041: Apply fencing to every current Stage 4 worker mutation

**Phase:** C — Long-running coordination
**Track:** C.3 Checkpoints, resume, and Phase C verification
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** [`B-030`](../phase-b/b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`C-002`](c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md), [`C-017`](c-017-implement-request-resolve-attention-commands.md), [`C-021`](c-021-implement-create-accept-reject-expire-complete-handoff-commands.md), [`C-038`](c-038-implement-create-checkpoint-with-current-attempt-fencing.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`C-FR-019`](c-fr-019-reject-every-stale-worker-originated-mutation.md), [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-048`](c-048-run-and-record-the-phase-c-gate.md), [`C-DEC-015`](c-dec-015-guard-resolved-decision-15-state-machines-define-control-envelopes-not-a.md), [`C-NFR-004`](c-nfr-004-measure-and-prove-nfr-004-availability-no-long-running-case-requires-one.md), [`C-PRO-012`](c-pro-012-enforce-prohibition-12-agentdb-must-not-use-prompts-as-security-or-polic.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md)
**Canonical source:** `§§11.5, 33.5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Apply the fencing validator to every current Stage 4 case, task, evidence-link, execution,
wait, handoff, attention, decision, checkpoint, and attempt worker mutation. Action preparation
and mutation are excluded and handed to Phase D, where the action contract exists.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1101: ### 11.5 Work attempt
> L1102:
> L1103: `work_attempts` records one claimed effort:
> L1104:
> L1105: - `id`, registered as a runtime object;
> L1106: - tenant, work item, exact queue dispatch, routing-policy version, attempt number;
> L1107: - claimant principal/agent and agent version;
> L1108: - hashed attempt token and fencing generation;
> L1109: - status: `claimed`, `running`, `parked`, `succeeded`, `failed`, `expired`,
> L1110: `cancelled`;
> L1111: - claim, lease-expiry, heartbeat, start, and finish timestamps;
> L1112: - checkpoint, result, and error references;
> L1113: - settlement idempotency key.
> L1114:
> L1115: Unique: `(tenant_id, work_item_id, attempt_no)`.
> L1116:
> L1117: Claim returns the plaintext token once. AgentDb stores only a secure hash. Every
> L1118: worker-originated mutation revalidates tenant, claimant, active status, current
> L1119: attempt pointer, token, and fencing generation. This includes case/task changes,
> L1120: evidence links, execution writes, waits, handoffs, attention requests, and
> L1121: action preparation—not only heartbeat and settlement.
> L1122:
> L1123: An expired worker may continue running remotely, but it cannot commit through
> L1124: AgentDb. Queue expiration is not remote process termination.
> L1125:
> L3514: ### 33.5 Queue and recovery tests
> L3515:
> L3516: - Concurrent claim returns one current attempt.
> L3517: - Tenant A cannot fetch, infer, delay, dead-letter, or starve tenant B transport
> L3518: work.
> L3519: - Every deterministic post-fetch rejection reaches its specified complete,
> L3520: quarantine, reschedule, or dead disposition without creating an attempt.
> L3521: - Crash at every replacement-dispatch/old-job-completion boundary leaves either
> L3522: the old job or one committed deterministic replacement.
> L3523: - An expired worker is fenced from every command, not only settlement.
> L3524: - Heartbeat never revives a replaced attempt.
> L3525: - Queue/core heartbeat and settlement interruption converges through the
> L3526: documented reconciliation protocol.
> L3527: - Crash between semantic park and transport completion redelivers as
> L3528: `already_parked` without executing work.
> L3529: - An expired coordinator claim cannot acknowledge a newer outbox, timer,
> L3530: retention, or reconciliation claim.
> L3531: - Crash at every dispatch/outbox/action boundary preserves durable recovery
> L3532: evidence and never blindly redispatches a non-idempotent effect. Where the
> L3533: provider offers neither idempotency nor status lookup, the action remains
> L3534: `unknown`/requires attention rather than claiming automatic convergence.
> L3535: - Missing/duplicate vendor jobs reconcile to semantic dispatch state.
> L3536: - Dead-letter creates attention and does not silently fail a case.
> L3537: - Restart of every service reconstructs the complete timeline.
> L3538:

## Scope

### In scope

- Apply the fencing validator to every current Stage 4 case, task, evidence-link, execution, wait,
  handoff, attention, decision, checkpoint, and attempt worker mutation.
- Maintain an executable matrix crossing each command path with stale token, replaced attempt,
  wrong tenant, wrong claimant, inactive status, pointer mismatch, and generation mismatch.
- The focused validation needed to prove: A stale-token matrix proves no worker endpoint is omitted.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- Action preparation or action mutation; Phase D owns that fencing integration and its provider
  ambiguity tests.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§11.5, 33.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: A stale-token matrix proves no worker endpoint is omitted.
4. Implement the complete Stage 4 decision/attempt-path fencing matrix; hand action mutation to
   Phase D without creating an action implementation in Phase C.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.

## Acceptance criteria

- [ ] A stale-token matrix proves no current Stage 4 decision or attempt mutation path is omitted.
- [ ] The Phase D handoff lists action preparation/mutation as excluded Stage 5 work.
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
