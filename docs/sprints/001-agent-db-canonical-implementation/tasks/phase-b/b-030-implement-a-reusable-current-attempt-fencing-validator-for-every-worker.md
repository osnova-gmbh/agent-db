# B-030: Implement a reusable current-attempt/fencing validator for every worker-originated command

**Phase:** B — Cases and shared work  
**Track:** B.2 Tasks, assignments, dependencies, work, and executions  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-029`](b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md), [`A-022`](../phase-a/a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md)  
**Unlocks:** [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-056`](b-056-implement-heartbeat-attempt-with-transport-touch-followed-by-locked-doma.md), [`B-058`](b-058-implement-park-attempt-semantic-transaction-with-checkpoint-reference-wa.md), [`B-060`](b-060-implement-complete-attempt-and-fail-attempt-semantic-settlement.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-082`](b-082-implement-stale-attempt-expiry-replacement-claiming-and-monotonic-fencin.md), [`B-API-003`](b-api-003-implement-http-resource-v1-executions.md), [`B-CMD-016`](b-cmd-016-implement-database-command-claim-work.md), [`B-CMD-017`](b-cmd-017-implement-database-command-heartbeat-attempt.md), [`B-CMD-018`](b-cmd-018-implement-database-command-park-attempt.md), [`B-CMD-019`](b-cmd-019-implement-database-command-complete-attempt.md), [`B-CMD-020`](b-cmd-020-implement-database-command-fail-attempt.md), [`B-CMD-029`](b-cmd-029-implement-database-command-start-execution.md), [`B-CMD-030`](b-cmd-030-implement-database-command-record-execution-step.md), [`B-CMD-031`](b-cmd-031-implement-database-command-finish-execution.md), [`B-CMD-032`](b-cmd-032-implement-database-command-record-model-call.md), [`B-CMD-033`](b-cmd-033-implement-database-command-record-tool-call.md), [`B-FR-019`](b-fr-019-trace-and-prove-fr-019-reject-every-stale-worker-originated-mutation.md), [`C-002`](../phase-c/c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md), [`C-038`](../phase-c/c-038-implement-create-checkpoint-with-current-attempt-fencing.md), [`C-041`](../phase-c/c-041-apply-the-fencing-validator-to-every-case-task-evidence-execution-wait-h.md), [`C-CMD-002`](../phase-c/c-cmd-002-implement-database-command-create-checkpoint.md), [`C-CMD-003`](../phase-c/c-cmd-003-implement-database-command-create-wait.md), [`C-CMD-004`](../phase-c/c-cmd-004-implement-database-command-satisfy-wait.md), [`C-CMD-005`](../phase-c/c-cmd-005-implement-database-command-cancel-wait.md), [`D-018`](../phase-d/d-018-implement-record-compiled-context.md), [`D-CMD-002`](../phase-d/d-cmd-002-implement-database-command-record-compiled-context.md), [`G-011`](../phase-g/g-011-refuse-to-advertise-old-non-token-queue-clients-as-safe-for-concurrent-w.md)  
**Canonical source:** `§§11.5, FR-019`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Implement a reusable current-attempt/fencing validator for every worker-originated command. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L1110:   `cancelled`;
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
> L3360: - **FR-019:** Reject every stale worker-originated mutation.

## Scope

### In scope

- Implement a reusable current-attempt/fencing validator for every worker-originated command.
- The focused validation needed to prove: Tenant, claimant, status, current pointer, token hash, and generation must all match.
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

1. Read `§§11.5, FR-019` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Tenant, claimant, status, current pointer, token hash, and generation must all match.
4. Implement only this behavior: Implement a reusable current-attempt/fencing validator for every worker-originated command.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] Tenant, claimant, status, current pointer, token hash, and generation must all match.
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
