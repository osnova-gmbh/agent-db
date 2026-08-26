---
id: G-035
phase: G
stage: 7
executionPhase: G
kind: implementation
optional: true
profile: hosted-factory
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-040
  - E-043
  - G-034
unlocks:
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-035: Add optional derived Factory repository retrieval and process-mining projections

**Phase:** G — Hosted migration and hardening  
**Track:** G.3 Factory integration  
**Kind:** `implementation`  
**Optional:** `yes`  
**Status:** `ready when selected` and dependencies are complete  
**Dependencies:** [`G-034`](g-034-verify-both-supported-factory-integration-profiles-against-the-same-cano.md), [`E-040`](../phase-e/e-040-add-optional-authorized-hybrid-full-text-vector-retrieval-as-a-rebuildab.md), [`E-043`](../phase-e/e-043-add-optional-graph-projection-for-relationship-exploration-process-minin.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§§27.5, 30`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Add optional derived Factory repository retrieval and process-mining projections. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L3121: ### 27.5 Factory integration
> L3122:
> L3123: Factory DB is a specialized module or peer, not a competing AgentDb core:
> L3124:
> L3125: - AgentDb provides generic object, case, task, work, attempt, execution, event,
> L3126: action, context, policy, and evidence identities;
> L3127: - Factory retains repository, objective/task group, sprint and self-sprint, run,
> L3128: session, branch, commit, merge, worktree, evaluator/verdict, and
> L3129: software-delivery tables;
> L3130: - cohosted Factory tables live in the tenant domain schema as a versioned module;
> L3131: - separate Factory deployments integrate through AgentDb APIs and resource refs;
> L3132: - Factory transport rows never become business truth;
> L3133: - a Factory run/objective may link to a case;
> L3134: - Factory tasks and executions map to generic identities without duplicate
> L3135: independently authored facts;
> L3136: - vector indexes and graph projections may support Factory repository retrieval
> L3137: and process mining, but remain derived/rebuildable rather than canonical
> L3138: ownership or event history.
> L3139:
> L3140: A legacy `factory` schema may coexist only as a migration source or temporary
> L3141: compatibility surface. New cohosted installations never create it as a second
> L3142: canonical namespace: its typed tables install into the tenant's opaque domain
> L3143: schema, and cutover records the sole writer and source-to-object mappings.
> L3144:
> L3310: ## 30. Advanced optional capabilities
> L3311:
> L3312: These capabilities extend the canonical model without changing its authority:
> L3313:
> L3314: - hybrid full-text/vector context retrieval over authorized context and
> L3315: artifacts;
> L3316: - safe text-to-SQL through read-only, tenant-bound, cost-limited query plans;
> L3317: - dynamic interface descriptors generated from semantic catalog and policy;
> L3318: - graph projections for relationship exploration and process mining;
> L3319: - automated derived-dataset design under analytics-only permissions;
> L3320: - experiments comparing agent/model/tool/policy/schema versions;
> L3321: - knowledge and learning modules behind stable capability errors when absent.
> L3322:
> L3323: Text-to-SQL never receives write authority or unbounded query execution.
> L3324: Generated interfaces do not define authorization. Vector and graph indexes are
> L3325: rebuildable projections and never become canonical truth.
> L3326:

## Scope

### In scope

- Add optional derived Factory repository retrieval and process-mining projections.
- The focused validation needed to prove: When selected, vector/graph data is rebuildable and not canonical ownership/history; omission does not block the core release.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.
- Implementation starts only after the release profile explicitly selects this optional ticket.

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

1. Read `§§27.5, 30` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: When selected, vector/graph data is rebuildable and not canonical ownership/history; omission does not block the core release.
4. Implement only this behavior: Add optional derived Factory repository retrieval and process-mining projections.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] When selected, vector/graph data is rebuildable and not canonical ownership/history; omission does not block the core release.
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
