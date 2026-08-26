---
id: D-DB-012
phase: D
stage: 5
executionPhase: D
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
  - B-DB-023
  - D-003
unlocks:
  - D-064
parent: D-044
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - D-064
resources:
  - migration-sequence:core
  - migration-slot:core/000085
migrationSlot: core/000085
---

# D-DB-012: Implement canonical schema object `evaluations`: Versioned evidence-based assessment

**Phase:** D — Safe effects, context, and evidence  
**Track:** Canonical logical schema: §20.7  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-003`](d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md), [`B-DB-023`](../phase-b/b-db-023-implement-publishers-definitions-and-immutable-agent-versions.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-044`](d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§19.3; §20.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`D-044`](d-044-create-object-backed-evaluations-with-exact-target-version-evaluator-cri.md)

## Objective

Implement canonical schema object `evaluations`: Versioned evidence-based assessment. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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

- Implement canonical schema object `evaluations`: Versioned evidence-based assessment.
- The focused validation needed to prove: `evaluations` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§19.3; §20.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `evaluations`: Versioned evidence-based assessment.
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

- [ ] `evaluations` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
