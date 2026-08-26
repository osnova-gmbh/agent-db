---
id: D-DB-005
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
  - C-029
unlocks:
  - D-064
parent: D-010
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - D-064
resources:
  - migration-sequence:core
  - migration-slot:core/000078
migrationSlot: core/000078
---

# D-DB-005: Implement canonical schema object `context_policy_versions`: Versioned selection/ranking/redaction/budget contracts

**Phase:** D — Safe effects, context, and evidence  
**Track:** Canonical logical schema: §20.7  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`C-029`](../phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-010`](d-010-create-stable-context-policies-and-immutable-context-policy-versions.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§13.3; §20.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`D-010`](d-010-create-stable-context-policies-and-immutable-context-policy-versions.md)

## Objective

Implement canonical schema object `context_policy_versions`: Versioned selection/ranking/redaction/budget contracts. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1335: ### 13.3 Context policies
> L1336:
> L1337: `context_policies` provides stable identity and immutable
> L1338: `context_policy_versions` define:
> L1339:
> L1340: - mandatory and excluded authority classes;
> L1341: - selection, ranking, recency, and diversity rules;
> L1342: - redaction and classification rules;
> L1343: - token/byte budgets and reserved sections;
> L1344: - live-reference and historical-mode behavior;
> L1345: - required unresolved signals, decisions, instructions, and evidence;
> L1346: - compiler compatibility and tests.
> L1347:
> L1348: `context_policy_bindings` scopes an exact version to tenants, organizations,
> L1349: workspaces, case/task/object types and instances, agents/agent versions, tools,
> L1350: or execution triggers. A binding records priority, validity, mandatory/overlay
> L1351: mode, and provenance.
> L1352:
> L1353: Primary binding scope order is explicit:
> L1354:
> L1355: 1. exact execution trigger;
> L1356: 2. task instance;
> L1357: 3. case instance;
> L1358: 4. object instance;
> L1359: 5. agent version;
> L1360: 6. agent;
> L1361: 7. task type;
> L1362: 8. case type;
> L1363: 9. object type;
> L1364: 10. workspace;
> L1365: 11. organization;
> L1366: 12. tenant;
> L1367: 13. platform.
> L1368:
> L1369: The first rank containing a valid primary binding wins; highest explicit
> L1370: priority applies only among bindings at that identical rank. Different primary
> L1371: versions tied at the same rank and priority fail closed—binding ID never chooses
> L1372: security-affecting behavior. Module-defined scope kinds must declare their rank
> L1373: in the signed module.
> L1374:
> L1375: All applicable mandatory overlays compose: classification/redaction takes the
> L1376: most restrictive result, budgets take the minimum, mandatory inclusions union,
> L1377: and an exclusion cannot remove a mandatory authority item. An unresolved hard
> L1378: conflict fails closed and creates attention. Published versions are immutable
> L1379: and cataloged. Every manifest and compiled snapshot records the complete ordered
> L1380: set of resolved context-policy/binding versions and the resolution hash.
> L1381:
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

- Implement canonical schema object `context_policy_versions`: Versioned selection/ranking/redaction/budget contracts.
- The focused validation needed to prove: `context_policy_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§13.3; §20.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `context_policy_versions`: Versioned selection/ranking/redaction/budget contracts.
4. Define primary keys, tenant-preserving foreign keys, natural-key uniqueness, status/check constraints, versions, and UTC timestamps required by the cited source.
5. For tenant-scoped rows, add direct `tenant_id`, forced RLS with `USING` and `WITH CHECK`, policy indexes, no-login ownership, and least-privilege grants.
6. Add immutability, compare-and-set, or protected trigger behavior only where the canonical source assigns it to the database.
7. Add migration introspection tests that fail when a required column, key, policy, index, owner, or grant is missing.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] `context_policy_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
