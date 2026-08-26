---
id: C-040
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
  - B-031
  - B-049
  - C-038
  - C-039
unlocks:
  - B-111
  - C-042
  - C-QA-001
  - D-062
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# C-040: Implement safe resume orchestration from checkpoint and current canonical truth

**Phase:** C — Long-running coordination  
**Track:** C.3 Checkpoints, resume, and Phase C verification  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-038`](c-038-implement-create-checkpoint-with-current-attempt-fencing.md), [`C-039`](c-039-implement-resume-format-and-runtime-model-tool-policy-module-catalog-sch.md), [`B-049`](../phase-b/b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-031`](../phase-b/b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`C-042`](c-042-build-a-six-month-virtual-time-scenario-covering-time-event-human-waits.md), [`C-FR-022`](c-fr-022-trace-and-prove-fr-022-resume-from-checkpoints-and-current-canonical-sta.md), [`C-QA-001`](c-qa-001-verify-a-six-month-virtual-time-case-waits-without-active-process-or-lea.md), [`D-062`](../phase-d/d-062-test-historical-query-projection-rebuild-decision-replay-and-execution-r.md)  
**Canonical source:** `§12.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement safe resume orchestration from checkpoint and current canonical truth. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1282: ### 12.5 Resume
> L1283:
> L1284: Resume:
> L1285:
> L1286: 1. verifies the checkpoint and compatibility;
> L1287: 2. rereads current case, task, object, policy, and action state;
> L1288: 3. rejects or migrates an incompatible resume format;
> L1289: 4. reconciles uncertain actions before dispatch;
> L1290: 5. reconstructs bounded current context;
> L1291: 6. creates a new attempt/execution as required;
> L1292: 7. links the new execution to the checkpoint and prior execution.
> L1293:
> L1294: Resume does not promise identical model output. It promises safe continuation
> L1295: from canonical current truth and recorded evidence.
> L1296:

## Scope

Resume accepts a nullable context-manifest link until Phase D. It must preserve the checkpoint's
immutable provenance while rebuilding bounded context from current canonical case, task, object,
policy, action, event, and authorization truth; it must never treat the historical context snapshot
as current authority. `D-062` owns the full-resume proof for both absent and present manifests.

### In scope

- Implement safe resume orchestration from checkpoint and current canonical truth.
- The focused validation needed to prove: Resume rereads state, reconciles uncertain effects, reconstructs context hook, and links new attempt/execution.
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

1. Read `§12.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Resume rereads state, reconciles uncertain effects, reconstructs context hook, and links new attempt/execution.
4. Implement only this behavior: Implement safe resume orchestration from checkpoint and current canonical truth.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Resume rereads state, reconciles uncertain effects, reconstructs context hook, and links new attempt/execution.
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
