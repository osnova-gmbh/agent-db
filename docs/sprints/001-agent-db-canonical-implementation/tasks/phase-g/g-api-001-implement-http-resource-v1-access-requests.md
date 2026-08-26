---
id: G-API-001
phase: G
stage: 7
executionPhase: G
kind: api-resource
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-084
  - G-041
unlocks:
  - G-072
parent: G-042
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - G-072
resources:
  - contract:json-schema
  - contract:openapi
migrationSlot: null
---

# G-API-001: Implement HTTP resource `/v1/access-requests`

**Phase:** G — Hosted migration and hardening  
**Track:** Required HTTP /v1 resources  
**Kind:** `api-resource`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-041`](g-041-create-access-requests-and-object-backed-temporary-grants.md); [`A-084`](../phase-a/a-084-define-sdk-owned-json-schema-generation-and-generated-committed-openapi.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-042`](g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md), [`G-INV-001`](g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§22.5, 23.8; §24.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-042`](g-042-implement-request-approve-issue-use-audit-expire-and-revoke-access-comma.md)

## Objective

Implement HTTP resource `/v1/access-requests`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2643: ### 22.5 Access requests and temporary grants
> L2644:
> L2645: When a principal lacks required access, it may create an `access_request`
> L2646: identifying:
> L2647:
> L2648: - requested capability, object/case/artifact scope, and purpose;
> L2649: - requested duration and least privilege;
> L2650: - originating task, attempt, and execution;
> L2651: - data classification and policy context;
> L2652: - required approver and separation-of-duty rule.
> L2653:
> L2654: A dedicated grant broker may issue a `temporary_grant` only after approval. The
> L2655: grant records exact scope, issuer, policy version, validity, use limits, and
> L2656: revocation. It expires automatically, is checked at command time, and emits
> L2657: audit events on issue, use, expiry, and revocation.
> L2658:
> L2659: The requester, approving principal, and grant broker are distinct capabilities.
> L2660: An agent cannot approve or issue its own grant.
> L2661:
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

- Implement HTTP resource `/v1/access-requests`.
- The focused validation needed to prove: `/v1/access-requests` is represented in generated OpenAPI and SDK fixtures, authenticates and authorizes through transaction-local context, invokes only canonical commands/queries, applies effective-access filtering, and returns stable versioned errors.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Source model or route implementation in the package established by A-001.
- Regenerated committed OpenAPI/JSON Schema/client fixtures affected by this task.
- Focused contract and authorization tests.

## Implementation steps

1. Read `§§22.5, 23.8; §24.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Open the committed generated OpenAPI and enumerate every operation whose path belongs to: Implement HTTP resource `/v1/access-requests`.
4. If the generated contract does not define an exact method, request/response schema, headers, status codes, or errors, stop and complete the owning contract-definition ticket; do not invent an unversioned interface here.
5. Map each generated operation to one canonical command/query and record that mapping in the focused contract test.
6. Implement authentication, transaction-local context, effective-access filtering, idempotency headers for mutations, keyset pagination for collections, and stable error translation.
7. Regenerate OpenAPI/SDK fixtures from their source and reject any unrelated contract drift.
8. Add one positive operation fixture and authorization/not-found/version/idempotency negative fixtures for every generated operation under this resource.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] `/v1/access-requests` is represented in generated OpenAPI and SDK fixtures, authenticates and authorizes through transaction-local context, invokes only canonical commands/queries, applies effective-access filtering, and returns stable versioned errors.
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
