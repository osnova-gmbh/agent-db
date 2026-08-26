---
id: G-DB-001
phase: G
stage: 7
executionPhase: G
kind: schema-leaf
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-053
  - C-019
unlocks:
  - G-072
parent: G-041
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - G-072
resources:
  - migration-sequence:core
  - migration-slot:core/000104
migrationSlot: core/000104
---

# G-DB-001: Implement canonical schema object `access_requests`: Purpose-bound requests for additional authority

**Phase:** G — Hosted migration and hardening  
**Track:** Canonical logical schema: §20.3  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-053`](../phase-a/a-053-create-stable-capabilities-and-scoped-capability-grants.md), [`C-019`](../phase-c/c-019-implement-record-decision-and-supersession.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-041`](g-041-create-access-requests-and-object-backed-temporary-grants.md), [`G-INV-001`](g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§22.5; §20.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-041`](g-041-create-access-requests-and-object-backed-temporary-grants.md)

## Objective

Implement canonical schema object `access_requests`: Purpose-bound requests for additional authority. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2835: ### 20.3 Platform and identity tables
>
> L2860: | `resource_refs` | External-to-canonical identity mapping |
> L2861: | `capabilities` | Namespaced operation capabilities |
> L2862: | `capability_grants` | Scoped principal/installation authority |
> L2863: | `tools`, `tool_versions` | Tool identity and immutable manifests |
> L2864: | `installation_tool_grants` | Scoped, versioned installation tool authority |
> L2865: | `access_requests` | Purpose-bound requests for additional authority |
> L2866: | `temporary_grants` | Approved expiring least-privilege grants |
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

## Scope

### In scope

- Implement canonical schema object `access_requests`: Purpose-bound requests for additional authority.
- The focused validation needed to prove: `access_requests` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§22.5; §20.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `access_requests`: Purpose-bound requests for additional authority.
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

- [ ] `access_requests` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
