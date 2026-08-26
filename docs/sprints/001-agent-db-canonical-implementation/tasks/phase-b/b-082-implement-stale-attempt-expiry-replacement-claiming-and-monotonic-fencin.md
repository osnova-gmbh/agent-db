---
id: B-082
phase: B
stage: 2
executionPhase: B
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
  - B-049
  - B-056
unlocks:
  - B-075
  - B-083
  - B-QA-016
  - B-QA-017
  - B-QA-018
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-082: Implement stale-attempt expiry, replacement claiming, and monotonic fencing-generation advance

**Phase:** B — Cases and shared work  
**Track:** B.4 Phase B verification  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-056`](b-056-implement-heartbeat-attempt-with-transport-touch-followed-by-locked-doma.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-075`](b-075-test-replacement-heartbeat-park-and-settlement-crash-boundaries.md), [`B-083`](b-083-run-and-record-the-phase-b-gate.md), [`B-QA-016`](b-qa-016-verify-heartbeat-never-revives-a-replaced-attempt.md), [`B-QA-017`](b-qa-017-verify-queue-core-heartbeat-and-settlement-interruption-converges-throug.md), [`B-QA-018`](b-qa-018-verify-crash-between-semantic-park-and-transport-completion-redelivers-a.md)  
**Canonical source:** `§§5.4, 11.5, 25.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement stale-attempt expiry, replacement claiming, and monotonic fencing-generation advance. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L251: ### 5.4 Coordinator owns
> L252:
> L253: - `pg-boss` startup, schedules, retries, dead letters, and redrive;
> L254: - due timer and continuation dispatch;
> L255: - outbox publication and inbox/dispatch reconciliation;
> L256: - stale-attempt detection;
> L257: - queue/domain consistency checks;
> L258: - retention, archival, and projection rebuild jobs;
> L259: - bounded cross-tenant maintenance.
> L260:
> L261: The coordinator does not execute agent work.
> L262:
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
> L2989: ### 25.3 Recovery matrix
> L2990:
> L2991: | Failure | Required behavior |
> L2992: | --- | --- |
> L2993: | Crash before intent commit | No external action or queue send occurred |
> L2994: | Crash after outbox commit | Coordinator publishes idempotently |
> L2995: | Crash after queue fetch before attempt | Reconcile/expire dispatch; no false active attempt |
> L2996: | Worker loses lease | Replacement may claim; old token is fenced |
> L2997: | External timeout after dispatch | Action becomes `unknown`; reconcile before retry |
> L2998: | Provider callback repeated | Inbox/source ID deduplicates |
> L2999: | Queue job missing | Reconcile from semantic dispatch and redrive safely |
> L3000: | Agent version retired | Case/tasks remain; compatible version resumes |
> L3001: | No runnable work | Explicit wait/attention or invariant signal |
> L3002: | Poison work exhausted | Dead letter plus attention; case policy decides outcome |
> L3003: | Database restart | Recover from durable projections, streams, attempts, and outbox |
> L3004:

## Scope

### In scope

- Implement stale-attempt expiry, replacement claiming, and monotonic fencing-generation advance.
- The focused validation needed to prove: Expired attempts cannot revive; one replacement claim wins and every prior token/generation is rejected.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§§5.4, 11.5, 25.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Expired attempts cannot revive; one replacement claim wins and every prior token/generation is rejected.
4. Implement only this behavior: Implement stale-attempt expiry, replacement claiming, and monotonic fencing-generation advance.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] Expired attempts cannot revive; one replacement claim wins and every prior token/generation is rejected.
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
