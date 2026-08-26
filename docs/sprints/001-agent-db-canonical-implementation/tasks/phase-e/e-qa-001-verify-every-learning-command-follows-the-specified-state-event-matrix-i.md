---
id: E-QA-001
phase: E
stage: 6
executionPhase: E
kind: acceptance-test
optional: true
profile: learning
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-035
  - E-036
  - E-037
  - E-038
  - E-053
unlocks:
  - F-034
  - G-070
parent: E-050
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-QA-001: Verify: Every learning command follows the specified state/event matrix, including failed experiment, rollout pause/resume, and failed rollout paths

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `learning`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** Canonical acceptance: 33.8 Schema-governance tests  
**Kind:** `acceptance-test`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-035`](e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md), [`E-036`](e-036-implement-propose-review-accept-reject-and-supersede-learning-commands.md), [`E-037`](e-037-implement-experiment-start-completion-failure-transitions.md), [`E-038`](e-038-implement-rollout-start-pause-resume-failure-and-completion-transitions.md), [`E-053`](e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-050`](e-050-test-every-learning-state-event-edge-including-failed-experiment-and-pau.md)  
**Canonical source:** `§33.8`; canonical lines 3587–3588  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`E-050`](e-050-test-every-learning-state-event-edge-including-failed-experiment-and-pau.md)

## Capability-profile boundary

This is optional `learning` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Verify: Every learning command follows the specified state/event matrix, including failed experiment, rollout pause/resume, and failed rollout paths. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3587: - Every learning command follows the specified state/event matrix, including
> L3588: failed experiment, rollout pause/resume, and failed rollout paths.

## Scope

### In scope

- Verify: Every learning command follows the specified state/event matrix, including failed experiment, rollout pause/resume, and failed rollout paths.
- The focused validation needed to prove: Every learning command follows the specified state/event matrix, including failed experiment, rollout pause/resume, and failed rollout paths.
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
3. Translate this exact statement into one focused test: Every learning command follows the specified state/event matrix, including failed experiment, rollout pause/resume, and failed rollout paths.
4. Create the smallest valid fixture that proves the positive control before exercising the failure or edge case.
5. Run the behavior through the public command/query/adapter boundary and the least-privileged role named by the specification.
6. Assert durable database state, immutable events/evidence, returned error/result, and absence of forbidden side effects.
7. Where the statement concerns concurrency, crash, retry, fencing, or restart, inject the boundary explicitly and repeat the test deterministically.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Exact canonical assertion: Every learning command follows the specified state/event matrix, including failed experiment, rollout pause/resume, and failed rollout paths.
- [ ] A control fixture proving the test harness can observe the relevant state, error, event, or side effect.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Every learning command follows the specified state/event matrix, including failed experiment, rollout pause/resume, and failed rollout paths.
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

This is positive optional work for the signed `learning` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `learning` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
