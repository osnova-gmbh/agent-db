---
id: G-QA-002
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
  - G-002
  - G-003
  - G-004
  - G-005
  - G-006
  - G-007
  - G-008
  - G-009
  - G-010
  - G-011
unlocks:
  - G-070
  - G-072
parent: G-012
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-QA-002: Verify: Datetimes, additive fields, status values, errors, and idempotency are fixed by fixtures

**Phase:** G — Hosted migration and hardening  
**Track:** Canonical acceptance: 33.1 Contract tests  
**Kind:** `acceptance-test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-002`](g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md), [`G-003`](g-003-implement-legacy-context-as-immutable-request-metadata-without-using-it.md), [`G-004`](g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md), [`G-005`](g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md), [`G-006`](g-006-retain-exact-legacy-kernel-routes-through-canonical-commands-queries.md), [`G-007`](g-007-map-legacy-logical-queue-name-to-authorized-internal-routing.md), [`G-008`](g-008-implement-hosted-ai-org-compatibility-facades-for-auth-shape-translation.md), [`G-009`](g-009-implement-constrained-legacy-check-batch-find-or-create-claim-release-co.md), [`G-010`](g-010-publish-support-horizons-replacements-release-notes-and-deprecation-tele.md), [`G-011`](g-011-refuse-to-advertise-old-non-token-queue-clients-as-safe-for-concurrent-w.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-012`](g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md)  
**Canonical source:** `§33.1`; canonical lines 3442–3443  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-012`](g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md)

## Objective

Verify: Datetimes, additive fields, status values, errors, and idempotency are fixed by fixtures. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3442: - Datetimes, additive fields, status values, errors, and idempotency are fixed
> L3443: by fixtures.

## Scope

### In scope

- Verify: Datetimes, additive fields, status values, errors, and idempotency are fixed by fixtures.
- The focused validation needed to prove: Datetimes, additive fields, status values, errors, and idempotency are fixed by fixtures.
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

1. Read `§33.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Datetimes, additive fields, status values, errors, and idempotency are fixed by fixtures.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: Datetimes, additive fields, status values, errors, and idempotency are fixed by fixtures.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Same-key replay and different-payload conflict.

## Acceptance criteria

- [ ] Datetimes, additive fields, status values, errors, and idempotency are fixed by fixtures.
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
