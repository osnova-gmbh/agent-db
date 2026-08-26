---
id: E-036
phase: E
stage: 6
executionPhase: E
kind: integration
optional: true
profile: learning
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - C-019
  - E-035
  - E-053
unlocks:
  - E-037
  - E-039
  - E-050
  - E-API-001
  - E-API-002
  - E-CMD-006
  - E-CMD-007
  - E-QA-001
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-036: Implement propose, review, accept, reject, and supersede learning commands

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `learning`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.3 Ingestion, derived analytics, evaluations, and learnings  
**Kind:** `integration`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`E-035`](e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md), [`C-019`](../phase-c/c-019-implement-record-decision-and-supersession.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-037`](e-037-implement-experiment-start-completion-failure-transitions.md), [`E-039`](e-039-add-v1-evals-v1-learnings-and-installed-module-routes.md), [`E-050`](e-050-test-every-learning-state-event-edge-including-failed-experiment-and-pau.md), [`E-API-001`](e-api-001-implement-http-resource-v1-evals.md), [`E-API-002`](e-api-002-implement-http-resource-v1-learnings.md), [`E-CMD-006`](e-cmd-006-implement-database-command-start-learning-experiment.md), [`E-CMD-007`](e-cmd-007-implement-database-command-complete-learning-experiment.md), [`E-QA-001`](e-qa-001-verify-every-learning-command-follows-the-specified-state-event-matrix-i.md)  
**Canonical source:** `§§19.4, 23.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Capability-profile boundary

This is optional `learning` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Coordinate and verify the required leaf artifacts for: Implement propose, review, accept, reject, and supersede learning commands. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2159: ### 19.4 Learnings
> L2160:
> L2161: `learnings` stores reviewable improvement proposals derived from repeated
> L2162: evidence:
> L2163:
> L2164: - scope and affected object/case/task/tool/agent/policy/module types;
> L2165: - hypothesis and supporting evaluations/events;
> L2166: - confidence, expected benefit, and risk;
> L2167: - proposed preference, policy, tool, prompt, schema, or process change;
> L2168: - validation plan and golden-case set;
> L2169: - status: `proposed`, `review_required`, `accepted`, `rejected`, `superseded`,
> L2170: `experimenting`, `experiment_failed`, `rollout_pending`, `rolling_out`,
> L2171: `rollout_paused`, `rollout_failed`, or `rolled_out`.
> L2172:
> L2173: Review moves a proposal to `review_required`; an authorized decision accepts,
> L2174: rejects, or supersedes it. Allowed post-acceptance transitions are:
> L2175:
> L2176: - `accepted → experimenting | rollout_pending`;
> L2177: - `experimenting → rollout_pending | experiment_failed`;
> L2178: - `experiment_failed → review_required | rejected | superseded`;
> L2179: - `rollout_pending → rolling_out`;
> L2180: - `rolling_out → rollout_paused | rollout_failed | rolled_out`;
> L2181: - `rollout_paused → rolling_out | rollout_failed`;
> L2182: - `rollout_failed → review_required | superseded`.
> L2183:
> L2184: Only a successful governed experiment/validation may reach `rollout_pending`
> L2185: where policy requires one. Every failed experiment/rollout records an evaluation
> L2186: and signal; it cannot silently mark success.
> L2187:
> L2188: A learning never silently changes production behavior. Accepted learnings create
> L2189: separate versioned changes through the appropriate policy, agent-version,
> L2190: module, or schema-governance workflow.
> L2191:
> L2192: Learning lifecycle changes emit namespaced signals/events:
> L2193:
> L2194: - `learning.proposed`, `learning.review_required`, and
> L2195: `learning.experiment_requested`;
> L2196: - `learning.accepted`, `learning.rejected`, and `learning.superseded`;
> L2197: - `learning.experiment_started`, `learning.experiment_completed`, and
> L2198: `learning.experiment_failed`;
> L2199: - `learning.rollout_ready`, `learning.rollout_started`,
> L2200: `learning.rollout_paused`, `learning.rollout_resumed`,
> L2201: `learning.rollout_failed`, and `learning.rollout_completed`.
> L2202:
> L2203: Each carries the learning ID, source evaluation set, affected versioned
> L2204: resources, and correlation/causation IDs. A resulting
> L2205: proposal/experiment/rollout ID is required only for a transition that creates or
> L2206: targets one. Duplicate delivery is idempotent. These signals route governed
> L2207: follow-up; they do not directly mutate prompts, tools, policies, schemas, or
> L2208: modules.
> L2209:
> L2810: ### 23.8 Governance
> L2811:
> L2812: - `submit_schema_change`, `submit_schema_revision`;
> L2813: - `record_schema_validation`;
> L2814: - `approve_schema_revision`;
> L2815: - coordinator/executor-only migration and catalog-refresh commands;
> L2816: - `record_evaluation`, `propose_learning`, `request_learning_review`,
> L2817: `accept_learning`, `reject_learning`, `supersede_learning`,
> L2818: `start_learning_experiment`, `complete_learning_experiment`,
> L2819: `start_learning_rollout`,
> L2820: `pause_learning_rollout`, `resume_learning_rollout`,
> L2821: `complete_learning_rollout`;
> L2822: - `request_access`, `approve_access`, `issue_temporary_grant`,
> L2823: `revoke_temporary_grant`;
> L2824: - `install_module`, `upgrade_module`, `disable_module`.
> L2825:
> L2826: Every lifecycle command requires expected version where applicable, idempotency,
> L2827: authorization/policy evaluation, immutable event emission, and atomic
> L2828: outbox/timer writes. Corresponding queries apply the same effective-access
> L2829: policy as commands.
> L2830:

## Scope

### In scope

- Coordinate and verify: Implement propose, review, accept, reject, and supersede learning commands.
- The focused validation needed to prove: Every transition emits the required namespaced event/signal and is idempotent.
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

1. Read `§§19.4, 23.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Same-key replay and different-payload conflict.

## Acceptance criteria

- [ ] Every transition emits the required namespaced event/signal and is idempotent.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`E-CMD-001`](e-cmd-001-implement-database-command-propose-learning.md)
- [`E-CMD-002`](e-cmd-002-implement-database-command-request-learning-review.md)
- [`E-CMD-003`](e-cmd-003-implement-database-command-accept-learning.md)
- [`E-CMD-004`](e-cmd-004-implement-database-command-reject-learning.md)
- [`E-CMD-005`](e-cmd-005-implement-database-command-supersede-learning.md)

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

## Capability-profile contract

This is positive optional work for the signed `learning` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `learning` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
