---
id: G-031
phase: G
stage: 7
executionPhase: G
kind: implementation
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - E-008
  - G-001
unlocks:
  - G-032
  - G-033
  - G-072
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-031: Define the Factory module/API mapping to generic AgentDb object, case, task, work, attempt, execution, event, action, context, policy, and evidence identities

**Phase:** G — Hosted migration and hardening  
**Track:** G.3 Factory integration  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`E-008`](../phase-e/e-008-implement-module-registry-lifecycle-and-installation-metadata-over-the-p.md), [`G-001`](g-001-complete-v1-resources-for-all-canonical-command-query-families-not-deliv.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-032`](g-032-package-the-cohosted-factory-repository-objective-sprint-run-session-bra.md), [`G-033`](g-033-implement-the-separate-factory-deployment-through-apis-and-resource-refs.md)  
**Canonical source:** `§27.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Define the Factory module/API mapping to generic AgentDb object, case, task, work, attempt, execution, event, action, context, policy, and evidence identities. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

## Scope

### In scope

- Define the Factory module/API mapping to generic AgentDb object, case, task, work, attempt, execution, event, action, context, policy, and evidence identities.
- The focused validation needed to prove: Mapping contains no competing generic core or independently authored duplicate facts.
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

1. Read `§27.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Mapping contains no competing generic core or independently authored duplicate facts.
4. Implement only this behavior: Define the Factory module/API mapping to generic AgentDb object, case, task, work, attempt, execution, event, action, context, policy, and evidence identities.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] No provider effect before committed intent; ambiguous result never becomes false success/failure.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Mapping contains no competing generic core or independently authored duplicate facts.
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
