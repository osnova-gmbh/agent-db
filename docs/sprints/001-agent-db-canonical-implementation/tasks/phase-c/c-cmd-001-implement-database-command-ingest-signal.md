---
id: C-CMD-001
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
  - A-077
  - C-012
unlocks:
  - C-048
parent: C-015
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources: []
migrationSlot: null
---

# C-CMD-001: Implement database command `ingest_signal`

**Phase:** C — Long-running coordination  
**Track:** Database command boundary: §23.3  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-077`](../phase-a/a-077-create-inbox-messages-with-source-identity-payload-commitment-processing.md), [`C-012`](c-012-create-object-backed-signals-with-source-recoverability-relationships-no.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-015`](c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§10.6, 23.3; §§10.6, 14.2; §23.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-015`](c-015-implement-ingest-signal-through-inbox-deduplication-and-typed-event-emis.md)

## Objective

Implement database command `ingest_signal`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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
> L2753: ### 23.3 Events and signals
> L2754:
> L2755: - `ingest_signal`;
> L2756: - internal typed `emit_event`;
> L2757: - `correct_event_attribution`;
> L2758: - event/timeline queries;
> L2759: - projection rebuild through coordinator-only functions.
> L2760:
> L2761: There is no public unattributed `append_case_event` command.
> L2762:

## Scope

### In scope

- Implement database command `ingest_signal`.
- The focused validation needed to prove: `ingest_signal` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§§10.6, 23.3; §§10.6, 14.2; §23.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `ingest_signal`.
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

- [ ] `ingest_signal` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
