---
id: B-DB-010
phase: B
stage: 3
executionPhase: B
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
  - B-031
unlocks:
  - B-111
parent: B-034
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-111
resources:
  - migration-sequence:core
  - migration-slot:core/000041
migrationSlot: core/000041
---

# B-DB-010: Implement canonical schema object `model_calls`: Normalized model-call projection

**Phase:** B — Cases and shared work  
**Track:** Canonical logical schema: §20.5  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§10.5, 12.3; §20.5`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md)

## Objective

Implement canonical schema object `model_calls`: Normalized model-call projection. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L971: ### 10.5 Immutable execution trace
> L972:
> L973: The immutable trace consists of:
> L974:
> L975: - execution lifecycle events;
> L976: - model-call request/response artifact hashes and usage metadata;
> L977: - tool-call intent, arguments artifact, result artifact, and status events;
> L978: - state transitions and signals;
> L979: - context manifest and exact compiled-input snapshot;
> L980: - checkpoints;
> L981: - action intent/attempt/reconciliation events;
> L982: - actor, agent version, code digest, policy versions, and correlation IDs.
> L983:
> L984: Executions, events, model calls, tool calls, and action attempts carry normalized
> L985: telemetry references where available:
> L986:
> L987: - provider and project/tenant-safe project reference;
> L988: - trace ID, span ID, and parent span ID;
> L989: - capture level: `none`, `metadata`, `redacted`, or `full`;
> L990: - capture status: `complete`, `truncated`, `redacted`, or `unavailable`;
> L991: - capture-policy version and dropped-attribute count.
> L992:
> L993: AgentDb stores stable provider identifiers, never a brittle observability UI
> L994: URL. Missing or policy-suppressed telemetry is represented explicitly rather
> L995: than appearing complete.
> L996:
> L997: Mutable execution or step rows are convenience projections. The trace remains
> L998: append-only and can explain every projection transition.
> L999:
> L1000: AgentDb records model inputs, outputs, concise decision summaries, evidence, and
> L1001: policy results. It must not require or expose hidden chain-of-thought.
> L1002:
> L1245: ### 12.3 Steps, model calls, and tool calls
> L1246:
> L1247: `execution_steps` is an ordered convenience projection with:
> L1248:
> L1249: - tenant, execution, unique step order;
> L1250: - kind, status, timing;
> L1251: - input/output artifact references;
> L1252: - error and usage summaries.
> L1253:
> L1254: `model_calls` and `tool_calls` provide specialized normalized records for
> L1255: queryability. Their lifecycle events and immutable evidence remain in the event
> L1256: ledger. Tool calls reference the exact tool version and grant used. Secret
> L1257: values are never stored in call arguments or trace payloads.
> L1258:
> L2310: ### 20.5 Event, trace, and audit tables
> L2311:
> L2312: | Table | Purpose |
> L2313: | --- | --- |
> L2314: | `event_types` | Namespaced event schemas |
> L2315: | `events` | Immutable event envelope |
> L2316: | `event_objects` | Immutable multi-object attribution assertions |
> L2317: | `event_attribution_heads` | Effective attribution-chain projection |
> L2318: | `event_relationships` | Non-causal/derived event relationships |
> L2319: | `case_event_stream` | Authoritative per-case ordering/hash chain |
> L2320: | `execution_event_stream` | Authoritative per-execution ordering/hash chain |
> L2321: | `tenant_audit_stream` | Tenant security/governance ordering/hash chain |
> L2322: | `execution_steps` | Queryable ordered execution projection |
> L2323: | `model_calls` | Normalized model-call projection |
> L2324: | `tool_calls` | Normalized tool-call projection |
> L2325: | `audit_events` | Immutable security/administration ledger |
> L2326: | `integrity_anchors` | External hash-chain anchors and verification |
> L2327:

## Scope

### In scope

- Implement canonical schema object `model_calls`: Normalized model-call projection.
- The focused validation needed to prove: `model_calls` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§§10.5, 12.3; §20.5` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `model_calls`: Normalized model-call projection.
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

- [ ] `model_calls` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
