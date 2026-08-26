---
id: C-CMD-004
phase: C
stage: 4
executionPhase: C
kind: command-leaf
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
  - C-001
unlocks:
  - C-048
parent: C-002
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-CMD-004: Implement database command `satisfy_wait`

**Phase:** C — Long-running coordination  
**Track:** Database command boundary: §23.6  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-001`](c-001-implement-wait-condition-lifecycle-behavior-over-the-foundational-wait-c.md), [`B-030`](../phase-b/b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-002`](c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§23.6; §14`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-002`](c-002-implement-create-wait-satisfy-wait-and-cancel-wait.md)

## Objective

Implement database command `satisfy_wait`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1475: ## 14. Waits, signals, attention, decisions, and handoffs
> L1476:
> L1477: ### 14.1 Wait conditions
> L1478:
> L1479: `wait_conditions` contains:
> L1480:
> L1481: - ID, tenant, case, optional task/work;
> L1482: - kind: `time`, `event`, `human`, `external_status`;
> L1483: - status: `pending`, `satisfied`, `expired`, `cancelled`;
> L1484: - due time or schema-validated match predicate;
> L1485: - expected event/signal type and correlation keys;
> L1486: - satisfaction event/decision;
> L1487: - continuation work template and idempotency key;
> L1488: - version and timestamps.
> L1489:
> L1490: No active queue lease, process, or model invocation remains alive during a long
> L1491: wait.
> L1492:
> L1493: Expiry of a human approval wait never means approval. It produces an explicit
> L1494: expired/escalated state and signal/attention item according to policy. Only an
> L1495: authorized decision can satisfy an approval wait.
> L1496:
> L1497: `schedules` defines versioned recurring wakeup policy, timezone, misfire
> L1498: behavior, target template, validity, and deduplication key. `timers` represents
> L1499: one durable due occurrence. The coordinator converts a due timer into one
> L1500: idempotent continuation dispatch; vendor schedules are transport optimization,
> L1501: not the canonical schedule.
> L1502:
> L1503: ### 14.2 Signals
> L1504:
> L1505: A signal is structured deterministic feedback or an inbound condition. `signals`
> L1506: contains:
> L1507:
> L1508: - ID, tenant, source, immutable signal-type version, severity;
> L1509: - recoverability: `automatic_retry`, `agent_replan`, `requires_user_input`,
> L1510: `requires_operator`, or `nonrecoverable`;
> L1511: - related objects, case, task, attempt, execution, action, and event;
> L1512: - normalized code and schema-validated details;
> L1513: - source input hash, normalizer/version/configuration digest, and output hash;
> L1514: - status and resolution event;
> L1515: - optional superseded signal;
> L1516: - timestamps.
> L1517:
> L1518: `signal_types` and immutable `signal_type_versions` define namespaced identity,
> L1519: input/output schemas, default severity/recoverability, owning normalizer, and
> L1520: compatibility. Re-normalizing old source evidence creates a new superseding
> L1521: signal; it never reinterprets or mutates the historical signal.
> L1522:
> L1523: Signals do not replace events. The event records that a signal was observed;
> L1524: the signal projection supports routing and resolution.
> L1525:
> L1526: Sources include constraints, permission failures, policy evaluations, provider
> L1527: errors, validation results, deadlines, schema checks, and external webhooks.
> L1528:
> L1529: | Recoverability | Allowed controller response |
> L1530: | --- | --- |
> L1531: | `automatic_retry` | Retry under bounded attempt/backoff policy |
> L1532: | `agent_replan` | Create revised plan/work without repeating unsafe effects |
> L1533: | `requires_user_input` | Create input wait and attention request |
> L1534: | `requires_operator` | Escalate to authorized operator/supervisor |
> L1535: | `nonrecoverable` | Fail affected attempt/task or block case per policy |
> L1536:
> L1537: The controller uses this mapping; agents do not parse raw PostgreSQL/provider
> L1538: error strings to invent recovery behavior.
> L1539:
> L1540: ### 14.3 Attention and decisions
> L1541:
> L1542: `attention_items` records a durable request for judgment with severity, owner,
> L1543: due time, related objects, and resolution state.
> L1544:
> L1545: `decisions` is append-only and records:
> L1546:
> L1547: - decision type and outcome;
> L1548: - deciding principal or policy;
> L1549: - authority and policy version;
> L1550: - considered evidence and alternatives;
> L1551: - concise rationale;
> L1552: - effective interval;
> L1553: - superseded decision;
> L1554: - source and resulting events.
> L1555:
> L1556: No decision record contains hidden chain-of-thought. It contains the reviewable
> L1557: rationale necessary for governance.
> L1558:
> L1559: ### 14.4 Handoffs
> L1560:
> L1561: A handoff records transfer or delegation of responsibility:
> L1562:
> L1563: - source and destination principal/agent/team/capability;
> L1564: - case, task, work, and object scope;
> L1565: - reason and expected result;
> L1566: - evidence/context manifest;
> L1567: - acceptance, rejection, expiry, and completion events.
> L1568:
> L1569: Direct agent chat may exist as communication history, but durable objects,
> L1570: handoffs, tasks, events, and evidence remain the coordination authority.
> L1571:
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

- Implement database command `satisfy_wait`.
- The focused validation needed to prove: `satisfy_wait` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§23.6; §14` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `satisfy_wait`.
4. Start one database transaction and establish the trusted platform-administrator or tenant/principal/request/correlation/attempt context assigned to this command. Never trust a caller-supplied tenant identifier.
5. Acquire only locks or compare-and-set versions required by the cited lifecycle; validate tenant-preserving identity, capability, policy, state-machine guard, evidence, and current fencing token only where the canonical command requires them.
6. Write every immutable input/decision/version/attempt record, projection change, event/stream position, policy/signal result, and outbox/timer row assigned by the cited source in that same transaction.
7. Map idempotent replay and every rejection to a stable typed result without leaking cross-tenant existence.
8. Add direct database-function tests plus API-boundary integration tests using the least-privileged command role.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] `satisfy_wait` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
