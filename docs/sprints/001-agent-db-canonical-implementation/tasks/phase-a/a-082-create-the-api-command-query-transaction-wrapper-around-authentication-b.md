---
id: A-082
phase: A
stage: 1
executionPhase: A
kind: schema
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-021
  - A-022
unlocks:
  - A-083
  - A-086
  - A-106
  - A-DB-001
  - A-API-001
  - A-API-002
  - A-API-003
  - A-API-004
  - A-API-006
  - B-079
  - B-API-004
  - B-CMD-014
  - B-CMD-022
  - B-CMD-023
  - D-005
  - D-022
  - D-042
  - D-API-001
  - D-API-002
  - D-API-003
  - D-CMD-004
  - D-CMD-005
  - E-006
  - E-039
  - E-API-001
  - E-API-002
  - E-API-003
  - E-API-004
  - F-029
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - migration-sequence:core
  - migration-slot:core/000004
migrationSlot: core/000004
---

# A-082: Create the API command/query transaction wrapper around authentication, `begin_request`, authorization, command execution, and commit

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `schema`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-021`](a-021-implement-trusted-authentication-to-tenant-principal-resolution-at-the-a.md), [`A-022`](a-022-implement-begin-request-with-transaction-local-tenant-principal-request.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-083`](a-083-implement-the-stable-error-envelope-with-code-safe-message-correlation-i.md), [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md), [`A-API-001`](a-api-001-implement-http-resource-v1-tenants.md), [`A-API-002`](a-api-002-implement-http-resource-v1-organizations.md), [`A-API-003`](a-api-003-implement-http-resource-v1-workspaces.md), [`A-API-004`](a-api-004-implement-http-resource-v1-objects.md), [`A-API-005`](a-api-005-implement-http-resource-v1-events.md), [`A-API-006`](a-api-006-implement-http-resource-v1-agents.md), [`B-018`](../phase-b/b-018-add-v1-cases-participant-transition-state-completion-reopen-and-timeline.md), [`B-066`](../phase-b/b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md), [`B-079`](../phase-b/b-079-implement-authorized-queue-watermark-read-update-queries-and-v1-queue-wa.md), [`B-API-001`](../phase-b/b-api-001-implement-http-resource-v1-cases.md), [`B-API-002`](../phase-b/b-api-002-implement-http-resource-v1-tasks.md), [`B-API-004`](../phase-b/b-api-004-implement-http-resource-v1-queue-items.md), [`B-CMD-002`](../phase-b/b-cmd-002-implement-database-command-transition-case.md), [`B-CMD-005`](../phase-b/b-cmd-005-implement-database-command-add-case-participant.md), [`B-CMD-006`](../phase-b/b-cmd-006-implement-database-command-remove-case-participant.md), [`B-CMD-011`](../phase-b/b-cmd-011-implement-database-command-assign-task.md), [`B-CMD-012`](../phase-b/b-cmd-012-implement-database-command-accept-task-assignment.md), [`B-CMD-013`](../phase-b/b-cmd-013-implement-database-command-release-task-assignment.md), [`B-CMD-014`](../phase-b/b-cmd-014-implement-database-command-create-work-item.md), [`B-CMD-022`](../phase-b/b-cmd-022-implement-database-command-inspect-dead-letters.md), [`B-CMD-023`](../phase-b/b-cmd-023-implement-database-command-authorize-redrive.md), [`B-CMD-024`](../phase-b/b-cmd-024-implement-database-command-create-schedule.md), [`B-CMD-025`](../phase-b/b-cmd-025-implement-database-command-revise-schedule.md), [`B-CMD-026`](../phase-b/b-cmd-026-implement-database-command-disable-schedule.md), [`B-CMD-027`](../phase-b/b-cmd-027-implement-database-command-create-timer.md), [`B-CMD-028`](../phase-b/b-cmd-028-implement-database-command-cancel-timer.md), [`D-005`](../phase-d/d-005-implement-bounded-artifact-upload-finalize-download-commands.md), [`D-022`](../phase-d/d-022-add-v1-context-items-manifest-compiled-snapshot-and-authorized-context-a.md), [`D-042`](../phase-d/d-042-add-v1-actions-prepare-approve-reject-attempt-result-unknown-reconcile-c.md), [`D-API-001`](../phase-d/d-api-001-implement-http-resource-v1-context-items.md), [`D-API-002`](../phase-d/d-api-002-implement-http-resource-v1-artifacts.md), [`D-API-003`](../phase-d/d-api-003-implement-http-resource-v1-actions.md), [`D-CMD-004`](../phase-d/d-cmd-004-implement-database-command-approve-action.md), [`D-CMD-005`](../phase-d/d-cmd-005-implement-database-command-reject-action.md), [`E-006`](../phase-e/e-006-add-v1-catalog-and-v1-catalog-bundle-routes-with-bounded-authorization.md), [`E-039`](../phase-e/e-039-add-v1-evals-v1-learnings-and-installed-module-routes.md), [`E-API-001`](../phase-e/e-api-001-implement-http-resource-v1-evals.md), [`E-API-002`](../phase-e/e-api-002-implement-http-resource-v1-learnings.md), [`E-API-003`](../phase-e/e-api-003-implement-http-resource-v1-catalog.md), [`E-API-004`](../phase-e/e-api-004-implement-http-resource-v1-catalog-bundle.md), [`F-029`](../phase-f/f-029-add-schema-change-request-revision-validation-approval-routes.md), [`G-FR-043`](../phase-g/g-fr-043-trace-and-prove-fr-043-derive-request-tenant-principal-from-trusted-auth.md)  
**Canonical source:** `§§5.3, 21.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Create the API command/query transaction wrapper around authentication, `begin_request`, authorization, command execution, and commit. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L235: ### 5.3 API owns
> L236:
> L237: - authentication and principal resolution;
> L238: - request validation and versioned HTTP contracts;
> L239: - external-to-canonical identity mapping;
> L240: - transaction-local tenant, principal, correlation, and attempt context;
> L241: - business authorization beyond tenant RLS;
> L242: - command/query invocation;
> L243: - queue brokering through a separate queue-only connection;
> L244: - bounded artifact upload and download;
> L245: - normalized errors and idempotency headers;
> L246: - generated OpenAPI.
> L247:
> L248: The API must contain no agent loop, tenant-specific hidden workflow, long-running
> L249: in-process job, duplicated retry scheduler, or post-response hidden write.
> L250:
> L2428: ### 21.1 Request context
> L2429:
> L2430: Every API command starts a transaction and invokes a trusted
> L2431: `begin_request(...)` function with:
> L2432:
> L2433: - tenant;
> L2434: - principal;
> L2435: - request and correlation IDs;
> L2436: - optional current attempt ID and token.
> L2437:
> L2438: The function validates active identity and membership, verifies the attempt, and
> L2439: sets transaction-local context. Missing or invalid context fails closed.
> L2440:

## Scope

### In scope

- Create the API command/query transaction wrapper around authentication, `begin_request`, authorization, command execution, and commit.
- The focused validation needed to prove: No command performs a post-response hidden write or leaves transaction context in the pool.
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

1. Read `§§5.3, 21.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Create the API command/query transaction wrapper around authentication, `begin_request`, authorization, command execution, and commit.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] No command performs a post-response hidden write or leaves transaction context in the pool.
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
