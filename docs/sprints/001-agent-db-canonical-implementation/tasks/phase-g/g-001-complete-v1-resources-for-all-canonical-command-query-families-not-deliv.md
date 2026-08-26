---
id: G-001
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
  - A-086
  - B-066
  - C-023
  - D-022
  - D-042
  - E-039
  - F-029
unlocks:
  - A-NFR-010
  - G-002
  - G-003
  - G-031
  - G-037
  - G-072
  - G-DEC-020
  - G-DEC-021
  - G-DEC-028
  - G-DEC-029
  - G-DEC-030
  - G-DEC-031
  - G-FR-042
  - G-FR-043
  - G-FR-044
  - G-FR-045
  - G-FR-046
  - G-FR-047
  - G-FR-048
  - G-FR-062
  - G-FR-063
  - G-FR-064
  - G-FR-065
  - G-NFR-008
  - G-NFR-009
  - G-NFR-011
  - G-NFR-012
  - G-NFR-013
  - G-NFR-014
  - G-NFR-015
  - G-NFR-016
  - G-NFR-017
  - G-QA-015
  - G-QA-030
  - G-QA-031
  - G-QA-032
  - G-QA-033
  - G-QA-034
  - G-QA-035
  - G-QA-036
  - G-QA-037
  - G-QA-038
  - G-QA-039
  - G-QA-040
  - G-QA-041
  - G-QA-042
  - G-QA-043
  - G-QA-044
  - G-QA-045
  - G-QA-046
  - G-QA-047
  - G-QA-048
  - G-QA-049
  - G-QA-050
  - G-QA-051
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-001: Complete `/v1` resources for all canonical command/query families not delivered in earlier phases

**Phase:** G — Hosted migration and hardening  
**Track:** G.1 Full HTTP/SDK contract and Cogit compatibility  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-086`](../phase-a/a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md), [`B-066`](../phase-b/b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md), [`C-023`](../phase-c/c-023-implement-record-communication-and-inbound-deduplication.md), [`D-022`](../phase-d/d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md), [`D-042`](../phase-d/d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md), [`E-039`](../phase-e/e-039-add-v1-evals-v1-learnings-and-installed-module-routes.md), [`F-029`](../phase-f/f-029-add-schema-change-request-revision-validation-approval-routes.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-002`](g-002-publish-contract-fixtures-for-every-required-error-class-idempotency-beh.md), [`G-003`](g-003-implement-legacy-context-as-immutable-request-metadata-without-using-it.md), [`G-031`](g-031-define-the-factory-module-api-mapping-to-generic-agentdb-object-case-tas.md), [`G-037`](g-037-publish-the-complete-versioned-release-bundle-with-images-migrations-pin.md)  
**Canonical source:** `§24.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Complete `/v1` resources for all canonical command/query families not delivered in earlier phases. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2845: ### 24.2 Required `/v1` resources
> L2846:
> L2847: - `/v1/tenants` for standalone administration;
> L2848: - `/v1/organizations`;
> L2849: - `/v1/workspaces`;
> L2850: - `/v1/objects` and relationships;
> L2851: - `/v1/cases`, participants, transitions, state, completion, and timeline;
> L2852: - `/v1/tasks`, dependencies, work, attempts, waits, signals, and decisions;
> L2853: - `/v1/events`;
> L2854: - `/v1/executions`, steps, calls, checkpoints, and trace;
> L2855: - `/v1/context/items`, manifests, and compiled snapshots;
> L2856: - `/v1/artifacts`;
> L2857: - `/v1/communications`;
> L2858: - `/v1/actions`;
> L2859: - `/v1/queue/items`, claim, heartbeat, park, settlement, and watermarks;
> L2860: - `/v1/evals` and `/v1/learnings`;
> L2861: - `/v1/catalog`, `/v1/catalog/bundle`, modules, and schema-change requests;
> L2862: - `/v1/agents`, tools, capabilities, policies, and state machines;
> L2863: - `/v1/access-requests` and temporary grants;
> L2864: - `/v1/knowledge/query` and `/v1/experiments` when installed.
> L2865:

## Scope

### In scope

- Complete `/v1` resources for all canonical command/query families not delivered in earlier phases.
- The focused validation needed to prove: Every resource listed in §24.2 is implemented or returns the specified installed-capability error.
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

1. Read `§24.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Every resource listed in §24.2 is implemented or returns the specified installed-capability error.
4. Implement only this behavior: Complete `/v1` resources for all canonical command/query families not delivered in earlier phases.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.

## Acceptance criteria

- [ ] Every resource listed in §24.2 is implemented or returns the specified installed-capability error.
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
