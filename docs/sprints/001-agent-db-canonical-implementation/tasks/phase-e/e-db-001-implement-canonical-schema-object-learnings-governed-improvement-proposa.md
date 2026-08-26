---
id: E-DB-001
phase: E
stage: 6
executionPhase: E
kind: schema-leaf
optional: true
profile: learning
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-044
  - D-047
  - E-053
unlocks:
  - F-034
parent: E-035
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - F-034
resources:
  - migration-sequence:core
  - migration-slot:core/000090
migrationSlot: core/000090
---

# E-DB-001: Implement canonical schema object `learnings`: Governed improvement proposals

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `learning`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** Canonical logical schema: §20.7  
**Kind:** `schema-leaf`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-044`](../phase-d/d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md), [`D-047`](../phase-d/d-047-select-and-record-the-first-production-domain-module-then-seed-its-golde.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-035`](e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§19.4; §20.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`E-035`](e-035-create-object-backed-learnings-with-evidence-hypothesis-scope-proposal-p.md)

## Capability-profile boundary

This is optional `learning` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Implement canonical schema object `learnings`: Governed improvement proposals. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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
> L2345: ### 20.7 Context, evidence, and collaboration tables
> L2346:
> L2347: | Table | Purpose |
> L2348: | --- | --- |
> L2349: | `context_items` | Durable versioned context units |
> L2350: | `context_links` | Typed context relationships |
> L2351: | `context_policies`, `context_policy_versions` | Versioned selection/ranking/redaction/budget contracts |
> L2352: | `context_policy_bindings` | Scoped primary/mandatory context-policy selection |
> L2353: | `context_manifests` | Immutable authorized selections |
> L2354: | `context_manifest_items` | Ordered exact item versions |
> L2355: | `compiled_context_snapshots` | Exact rendered model/tool inputs |
> L2356: | `artifacts` | Immutable external content metadata |
> L2357: | `artifact_links` | Evidence relationships |
> L2358: | `communications` | Structured inbound/outbound case history |
> L2359: | `wait_conditions` | Durable waits |
> L2360: | `signal_types`, `signal_type_versions` | Versioned normalization contracts |
> L2361: | `signals` | Structured deterministic feedback |
> L2362: | `attention_items` | Requests for judgment |
> L2363: | `decisions` | Immutable governed decisions |
> L2364: | `handoffs` | Responsibility transfer |
> L2365: | `proposals`, `proposal_versions`, `proposal_operations` | Version-bound multi-agent change proposals |
> L2366: | `evaluations` | Versioned evidence-based assessment |
> L2367: | `learnings` | Governed improvement proposals |
> L2368:

## Scope

### In scope

- Implement canonical schema object `learnings`: Governed improvement proposals.
- The focused validation needed to prove: `learnings` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- One forward-only, checksummed migration in the owning database component.
- Focused schema/constraint/RLS/grant tests for the created or changed objects.
- Catalog or schema-inventory updates only when the task explicitly requires them.

## Implementation steps

1. Read `§19.4; §20.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `learnings`: Governed improvement proposals.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `learnings` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
