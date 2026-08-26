---
id: A-059
phase: A
stage: 1
executionPhase: A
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
  - A-058
unlocks:
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - seed:platform-object-types
migrationSlot: null
---

# A-059: Seed the canonical always-object-backed platform object types

**Phase:** A — Executable foundation  
**Track:** A.4 Selective object registry and relationships  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-058`](a-058-create-versioned-object-types-with-class-module-storage-natural-key-poli.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§8.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Seed the canonical always-object-backed platform object types. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L498: ### 8.1 Decision
> L499:
> L500: AgentDb uses a selective common object registry.
> L501:
> L502: Important entities share event-addressable identity, but ordinary child, join,
> L503: line-item, and telemetry rows do not become objects merely because they exist.
> L504: The registry is not EAV and does not store arbitrary object state.
> L505:
> L506: An entity must be object-backed when at least one of these is true:
> L507:
> L508: - it has an independent durable lifecycle;
> L509: - users or agents address it directly;
> L510: - it is a permission or retention boundary;
> L511: - events, decisions, artifacts, or relationships target it;
> L512: - it must retain identity across schema or service boundaries.
> L513:
> L514: Registration is explicit:
> L515:
> L516: | Registration | Entities |
> L517: | --- | --- |
> L518: | Always object-backed | organizations, workspaces, cases, tasks, work items, work attempts, executions, actions, artifacts, attention items, decisions, handoffs, waits, communications, evaluations, learnings |
> L519: | Object-backed when independently addressable | tenant-domain customers, contacts, orders, invoices, products, projects, shipments, Factory runs/sprints/evaluator targets |
> L520: | Never object-backed by default | membership rows, task dependencies, event stream positions, queue dispatch internals, line items, join rows, staging records, telemetry spans, derived aggregates |
> L521:
> L522: A module may add an object-backed type only through its cataloged registration
> L523: policy. Exempting an entity from an “always” class requires a canonical-spec
> L524: change, not a local module decision.
> L525:

## Scope

### In scope

- Seed the canonical always-object-backed platform object types.
- The focused validation needed to prove: Every required business, control, runtime, and evidence type is cataloged without registering ordinary join rows.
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

1. Read `§8.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every required business, control, runtime, and evidence type is cataloged without registering ordinary join rows.
4. Implement only this behavior: Seed the canonical always-object-backed platform object types.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Every required business, control, runtime, and evidence type is cataloged without registering ordinary join rows.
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
