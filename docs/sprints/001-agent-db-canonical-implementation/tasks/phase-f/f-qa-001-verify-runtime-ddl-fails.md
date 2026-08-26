---
id: F-QA-001
phase: F
stage: 6
executionPhase: F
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
  - F-001
  - F-002
  - F-021
unlocks:
  - F-030
  - F-034
  - F-035
  - G-070
parent: F-030
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# F-QA-001: Verify: Runtime DDL fails

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `baseline`  
**Optional:** `no`  
**Owning Stage gate:** `F-034`

**Phase:** F — Governed evolution  
**Track:** Canonical acceptance: 33.8 Schema-governance tests  
**Kind:** `acceptance-test`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`F-001`](f-001-enforce-immutable-execution-mode-execution-or-schema-planning-and-exact.md), [`F-002`](f-002-separate-execution-mode-schema-planning-judge-approver-and-migration-exe.md), [`F-021`](f-021-implement-restricted-executor-allowlist-and-one-approved-revision-scope.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`F-030`](f-030-test-runtime-ddl-denial-and-execution-schema-planning-capability-separat.md)  
**Canonical source:** `§33.8`; canonical lines 3578–3578  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`F-030`](f-030-test-runtime-ddl-denial-and-execution-schema-planning-capability-separat.md)

## Objective

Verify: Runtime DDL fails. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3578: - Runtime DDL fails.

## Scope

### In scope

- Verify: Runtime DDL fails.
- The focused validation needed to prove: Runtime DDL fails.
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

1. Read `§33.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Runtime DDL fails.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: Runtime DDL fails.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.

## Acceptance criteria

- [ ] Runtime DDL fails.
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

## Capability-profile contract

This is mandatory baseline evidence and does not activate optional physical contracts. Baseline migrations and schema snapshots omit ingestion/analytics, learning, reference and domain modules, advanced capabilities, and all six governed-evolution table families: `schema_change_requests`, `schema_change_revisions`, `schema_change_operations`, `schema_validation_runs`, `schema_migration_runs`, and `scratch_environments`. Tests use database introspection to prove physical absence, prove runtime DDL denial, and assert exactly `capability_not_installed` from every affected command and HTTP route before signed profile acceptance.
