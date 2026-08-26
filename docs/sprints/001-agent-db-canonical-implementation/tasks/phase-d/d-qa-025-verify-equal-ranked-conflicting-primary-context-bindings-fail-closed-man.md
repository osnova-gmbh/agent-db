---
id: D-QA-025
phase: D
stage: 5
executionPhase: D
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
  - D-008–D-022
unlocks:
  - D-064
  - G-070
parent: D-056
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-QA-025: Verify: Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest

**Phase:** D — Safe effects, context, and evidence  
**Track:** Canonical acceptance: 33.7 Context tests  
**Kind:** `acceptance-test`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-008`](d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md)–[`D-022`](d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-056`](d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md)  
**Canonical source:** `§33.7`; canonical lines 3566–3568  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`D-056`](d-056-test-context-access-classification-precedence-budget-binding-conflict-ov.md)

## Objective

Verify: Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3566: - Equal-ranked conflicting primary context bindings fail closed; mandatory
> L3567: overlays compose to the most restrictive result and the complete resolved set
> L3568: is present in the manifest.

## Scope

### In scope

- Verify: Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest.
- The focused validation needed to prove: Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest.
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

1. Read `§33.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Translate this exact statement into one focused test: Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Equal-ranked conflicting primary context bindings fail closed; mandatory overlays compose to the most restrictive result and the complete resolved set is present in the manifest.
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
