---
id: C-DB-008
phase: C
stage: 4
executionPhase: C
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-027
  - C-016
unlocks:
  - C-048
parent: C-018
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources:
  - migration-sequence:core
  - migration-slot:core/000058
migrationSlot: core/000058
---

# C-DB-008: Implement canonical schema object `decisions`: Immutable governed decisions

**Phase:** C — Long-running coordination  
**Track:** Canonical logical schema: §20.7  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-016`](c-016-create-object-backed-attention-items-with-severity-owner-due-time-relati.md), [`A-027`](../phase-a/a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-018`](c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§14.3; §20.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-018`](c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md)

## Objective

Implement canonical schema object `decisions`: Immutable governed decisions. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1540: ### 14.3 Attention and decisions
> L1541:
> L1542: `attention_items` records a durable request for judgment with severity, owner,
> L1543: due time, related objects, and resolution state.
> L1544:
> L1545: `decisions` is append-only and records:
> L1546:
> L1547: - decision type and outcome;
> L1548: - deciding principal or policy;
> L1549: - authority and policy version;
> L1550: - considered evidence and alternatives;
> L1551: - concise rationale;
> L1552: - effective interval;
> L1553: - superseded decision;
> L1554: - source and resulting events.
> L1555:
> L1556: No decision record contains hidden chain-of-thought. It contains the reviewable
> L1557: rationale necessary for governance.
> L1558:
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

- Implement canonical schema object `decisions`: Immutable governed decisions.
- The focused validation needed to prove: `decisions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§14.3; §20.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `decisions`: Immutable governed decisions.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `decisions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
