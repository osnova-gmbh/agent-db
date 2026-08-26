---
id: C-DB-005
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
  - A-069
unlocks:
  - C-048
parent: C-011
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - C-048
resources:
  - migration-sequence:core
  - migration-slot:core/000055
migrationSlot: core/000055
---

# C-DB-005: Implement canonical schema object `signal_type_versions`: Versioned normalization contracts

**Phase:** C — Long-running coordination  
**Track:** Canonical logical schema: §20.7  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-069`](../phase-a/a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md)
**requiredLeaves:** []
**gateMemberships:** ["C-048"]
**Unlocks:** [`C-011`](c-011-create-signal-types-and-immutable-signal-type-versions.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§14.2; §20.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`C-011`](c-011-create-signal-types-and-immutable-signal-type-versions.md)

## Objective

Implement canonical schema object `signal_type_versions`: Versioned normalization contracts. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1503: ### 14.2 Signals
> L1504:
> L1505: A signal is structured deterministic feedback or an inbound condition. `signals`
> L1506: contains:
> L1507:
> L1508: - ID, tenant, source, immutable signal-type version, severity;
> L1509: - recoverability: `automatic_retry`, `agent_replan`, `requires_user_input`,
> L1510: `requires_operator`, or `nonrecoverable`;
> L1511: - related objects, case, task, attempt, execution, action, and event;
> L1512: - normalized code and schema-validated details;
> L1513: - source input hash, normalizer/version/configuration digest, and output hash;
> L1514: - status and resolution event;
> L1515: - optional superseded signal;
> L1516: - timestamps.
> L1517:
> L1518: `signal_types` and immutable `signal_type_versions` define namespaced identity,
> L1519: input/output schemas, default severity/recoverability, owning normalizer, and
> L1520: compatibility. Re-normalizing old source evidence creates a new superseding
> L1521: signal; it never reinterprets or mutates the historical signal.
> L1522:
> L1523: Signals do not replace events. The event records that a signal was observed;
> L1524: the signal projection supports routing and resolution.
> L1525:
> L1526: Sources include constraints, permission failures, policy evaluations, provider
> L1527: errors, validation results, deadlines, schema checks, and external webhooks.
> L1528:
> L1529: | Recoverability | Allowed controller response |
> L1530: | --- | --- |
> L1531: | `automatic_retry` | Retry under bounded attempt/backoff policy |
> L1532: | `agent_replan` | Create revised plan/work without repeating unsafe effects |
> L1533: | `requires_user_input` | Create input wait and attention request |
> L1534: | `requires_operator` | Escalate to authorized operator/supervisor |
> L1535: | `nonrecoverable` | Fail affected attempt/task or block case per policy |
> L1536:
> L1537: The controller uses this mapping; agents do not parse raw PostgreSQL/provider
> L1538: error strings to invent recovery behavior.
> L1539:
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

- Implement canonical schema object `signal_type_versions`: Versioned normalization contracts.
- The focused validation needed to prove: `signal_type_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§14.2; §20.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `signal_type_versions`: Versioned normalization contracts.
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

- [ ] `signal_type_versions` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
