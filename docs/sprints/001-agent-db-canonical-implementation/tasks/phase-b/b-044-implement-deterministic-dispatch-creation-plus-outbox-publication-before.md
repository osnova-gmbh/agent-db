# B-044: Implement deterministic dispatch creation plus outbox publication before queue send

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-028`](b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`A-081`](../phase-a/a-081-implement-bounded-outbox-claim-publish-acknowledge-fail-and-retry-operat.md), [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md)  
**Unlocks:** [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md), [`B-064`](b-064-implement-policy-authorized-redrive-using-a-new-semantic-dispatch-and-st.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-CMD-015`](b-cmd-015-implement-database-command-dispatch-work.md), [`C-009`](../phase-c/c-009-implement-fenced-due-timer-claim-and-one-continuation-dispatch.md)  
**Canonical source:** `§§11.4, 21.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Implement deterministic dispatch creation plus outbox publication before queue send. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1079: ### 11.4 Queue dispatch
> L1080: 
> L1081: `queue_dispatches` maps semantic work to transport:
> L1082: 
> L1083: - `id`, tenant, work item;
> L1084: - provider, server-derived internal route, and routing-policy version;
> L1085: - preassigned transport UUID and vendor job ID;
> L1086: - dispatch number;
> L1087: - optional `supersedes_dispatch_id`;
> L1088: - status and provider timestamps;
> L1089: - request hash, reconciliation state, error;
> L1090: - creation event and timestamps.
> L1091: 
> L1092: `pg-boss` owns atomic delivery, transport retries, schedules, priority, and dead
> L1093: letters. AgentDb owns semantic attempt limits, business status, fencing, evidence,
> L1094: and reconciliation.
> L1095: 
> L1096: `(provider, transport_job_id)` and `(tenant_id, work_item_id, dispatch_no)` are
> L1097: unique. The deterministic transport UUID is persisted with the semantic
> L1098: dispatch and outbox before send, then supplied as the vendor job ID. A duplicate
> L1099: send therefore resolves to the same transport identity.
> L1100: 
> L2485: ### 21.3 Command-event-outbox atomicity
> L2486: 
> L2487: Every accepted state-changing command atomically records:
> L2488: 
> L2489: 1. immutable input/decision evidence where required;
> L2490: 2. new immutable version or attempt record;
> L2491: 3. current projection update;
> L2492: 4. event and stream position;
> L2493: 5. policy/signal/decision result;
> L2494: 6. outbox or timer records.
> L2495: 
> L2496: The database must never commit a business state transition and then perform a
> L2497: best-effort queue send outside a durable outbox/dispatch protocol.
> L2498: 

## Scope

### In scope

- Implement deterministic dispatch creation plus outbox publication before queue send.
- The focused validation needed to prove: Crash after commit publishes one stable vendor job; duplicate send resolves to the same ID.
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

1. Read `§§11.4, 21.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Crash after commit publishes one stable vendor job; duplicate send resolves to the same ID.
4. Implement only this behavior: Implement deterministic dispatch creation plus outbox publication before queue send.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Crash after commit publishes one stable vendor job; duplicate send resolves to the same ID.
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
