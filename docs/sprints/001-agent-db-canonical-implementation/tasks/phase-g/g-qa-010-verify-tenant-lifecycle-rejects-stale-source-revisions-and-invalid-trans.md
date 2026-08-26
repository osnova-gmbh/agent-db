---
id: G-QA-010
phase: G
stage: 7
executionPhase: G
kind: acceptance-test
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-091
  - G-042
unlocks:
  - G-070
  - G-072
parent: G-057
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-QA-010: Verify: Tenant lifecycle rejects stale source revisions and invalid transitions; restore requires a higher revision and successful reprovision checks

**Phase:** G — Hosted migration and hardening  
**Track:** Canonical acceptance: 33.2 Tenant and authorization tests  
**Kind:** `acceptance-test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-091`](../phase-a/a-091-add-the-complete-phase-a-two-tenant-isolation-suite.md), [`G-042`](g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-057`](g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md)  
**Canonical source:** `§33.2`; canonical lines 3455–3456  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-057`](g-057-run-the-full-tenant-authorization-negative-matrix-including-lifecycle-de.md)

## Objective

Verify: Tenant lifecycle rejects stale source revisions and invalid transitions; restore requires a higher revision and successful reprovision checks. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3455: - Tenant lifecycle rejects stale source revisions and invalid transitions;
> L3456: restore requires a higher revision and successful reprovision checks.

## Scope

### In scope

- Verify: Tenant lifecycle rejects stale source revisions and invalid transitions; restore requires a higher revision and successful reprovision checks.
- The focused validation needed to prove: Tenant lifecycle rejects stale source revisions and invalid transitions; restore requires a higher revision and successful reprovision checks.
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

1. Read `§33.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Tenant lifecycle rejects stale source revisions and invalid transitions; restore requires a higher revision and successful reprovision checks.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: Tenant lifecycle rejects stale source revisions and invalid transitions; restore requires a higher revision and successful reprovision checks.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Tenant lifecycle rejects stale source revisions and invalid transitions; restore requires a higher revision and successful reprovision checks.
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
