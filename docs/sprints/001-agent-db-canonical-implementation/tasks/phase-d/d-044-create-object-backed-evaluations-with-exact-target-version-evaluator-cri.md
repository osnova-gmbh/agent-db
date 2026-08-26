---
id: D-044
phase: D
stage: 5
executionPhase: D
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - B-084
  - D-003
unlocks:
  - D-045
  - D-046
  - D-061
  - D-064
  - D-CMD-013
  - E-035
  - E-045
  - E-API-006
  - E-DB-001
  - F-FR-040
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-044: Create object-backed `evaluations` with exact target/version, evaluator, criteria, scores, verdict, confidence, evidence, lifecycle, and supersession

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.4 Evaluation, integrity, retention, and Phase D verification  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`D-003`](d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md), [`B-084`](../phase-b/b-084-integrate-governed-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-045`](d-045-implement-record-evaluation-at-component-task-workflow-and-complete-case.md), [`D-046`](d-046-define-the-golden-case-dataset-format-for-state-inputs-documents-tasks-d.md), [`D-061`](d-061-implement-decision-replay-against-recorded-inputs-as-a-new-experiment-ev.md), [`D-CMD-013`](d-cmd-013-implement-database-command-record-evaluation.md), [`E-035`](../phase-e/e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md), [`E-045`](../phase-e/e-045-add-optional-experiments-comparing-exact-agent-model-tool-policy-schema.md), [`E-API-006`](../phase-e/e-api-006-implement-http-resource-v1-experiments.md), [`E-DB-001`](../phase-e/e-db-001-implement-canonical-schema-object-learnings-governed-improvement-proposa.md)  
**Canonical source:** `§19.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create object-backed `evaluations` with exact target/version, evaluator, criteria, scores, verdict, confidence, evidence, lifecycle, and supersession. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2140: ### 19.3 Evaluations
> L2141:
> L2142: `evaluations` is an evidence object containing:
> L2143:
> L2144: - target object/case/task/execution/action/artifact and exact version;
> L2145: - evaluation type and versioned evaluator;
> L2146: - deterministic and/or model-based method;
> L2147: - criteria, scores, verdict, and confidence;
> L2148: - evidence artifact links;
> L2149: - evaluator agent/model/policy versions;
> L2150: - status, finalization, supersession, and timestamps.
> L2151:
> L2152: Evaluation levels include component, task, workflow, and complete case. Case
> L2153: evaluation is the production outcome measure; a correct model response does not
> L2154: prove that the complete case succeeded.
> L2155:
> L2156: Finalized evaluations are immutable. A reevaluation creates a new record and
> L2157: links the prior version.
> L2158:

## Scope

### In scope

- Coordinate and verify: Create object-backed `evaluations` with exact target/version, evaluator, criteria, scores, verdict, confidence, evidence, lifecycle, and supersession.
- The focused validation needed to prove: Finalized evaluation is immutable and reevaluation creates a linked new record.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§19.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Concurrent writer or stale expected-version conflict.

## Acceptance criteria

- [ ] Finalized evaluation is immutable and reevaluation creates a linked new record.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-DB-012`](d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
