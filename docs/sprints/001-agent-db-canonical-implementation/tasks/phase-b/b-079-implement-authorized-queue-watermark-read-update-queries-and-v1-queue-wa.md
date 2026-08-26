---
id: B-079
phase: B
stage: 3
executionPhase: B
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-082
  - B-078
unlocks:
  - B-111
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-079: Implement authorized queue-watermark read/update queries and `/v1/queue/watermarks`

**Phase:** B — Cases and shared work  
**Track:** B.4 Phase B verification  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-078`](b-078-create-queue-watermarks-as-tenant-scoped-optimistic-cursors-with-stable.md), [`A-082`](../phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-083`](b-083-run-and-record-the-phase-b-gate.md)  
**Canonical source:** `§§24.2, 24.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement authorized queue-watermark read/update queries and `/v1/queue/watermarks`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L2889: ### 24.4 Existing Cogit SDK compatibility
> L2890:
> L2891: Existing routes and models remain supported:
> L2892:
> L2893: - `Context` remains immutable request metadata;
> L2894: - `Case` projects from `cases` plus active participants;
> L2895: - `QueueItem` projects from work plus current attempt/dispatch state;
> L2896: - execution and step records remain serializable;
> L2897: - `assignedAgentIds` projects active coordinator/worker agent participants;
> L2898: - legacy retry fields are read-only projections from work attempts;
> L2899: - current case and queue status vocabularies remain wire-compatible.
> L2900:
> L2901: The exact existing kernel routes retained are:
> L2902:
> L2903: - `/v1/executions`;
> L2904: - `/v1/execution-steps`;
> L2905: - `/v1/agents`;
> L2906: - `/v1/cases`;
> L2907: - `/v1/knowledge/query`;
> L2908: - `/v1/queue/items`;
> L2909: - `/v1/queue/{queue_name}/claim`;
> L2910: - `/v1/queue/watermarks`;
> L2911: - `/v1/evals`;
> L2912: - `/v1/learnings`;
> L2913: - `/v1/experiments`.
> L2914:
> L2915: On the legacy claim route, `queue_name` is a logical SDK name. The server maps it
> L2916: to an authorized internal tenant/capability route; it is never accepted as a
> L2917: physical vendor queue name.
> L2918:
> L2919: Internal work status projects to existing `QueueItem.status` as follows:
> L2920:
> L2921: | Internal | Existing wire status |
> L2922: | --- | --- |
> L2923: | `pending`, `available` | `pending` |
> L2924: | `claimed` | `processing` |
> L2925: | `parked` | `parked` |
> L2926: | `succeeded` | `processed` |
> L2927: | `failed` | `failed` |
> L2928: | `dead`, `cancelled` | `dead` |
> L2929:
> L2930: Until the SDK adds `cancelled`, cancellation projects as `dead` with a structured
> L2931: cancellation error.
> L2932:
> L2933: Hosted compatibility facades may retain `/ai-org/executions`,
> L2934: `/ai-org/execution-steps`, `/ai-org/agents`, and `/ai-org/cases`. They translate
> L2935: authentication and shape, invoke canonical `/v1` commands, emit deprecation
> L2936: telemetry, and perform no second write.
> L2937:
> L2938: Every compatibility route/field has a published support horizon and replacement.
> L2939: Removal requires release-note notice, deprecation telemetry, migration fixtures,
> L2940: and proof that supported clients no longer depend on it. Shadow comparison is
> L2941: read-only and never constitutes a second canonical writer.
> L2942:
> L2943: Legacy case helpers are constrained:
> L2944:
> L2945: - `check_batch` is a read-only, tenant-authorized source-key
> L2946: existence/status lookup;
> L2947: - `find_or_create` is idempotent by source key;
> L2948: - `claim`/`release` uses a compatibility task and is allowed only in documented
> L2949: legacy mode;
> L2950: - `complete` closes only a legacy single-task case whose completion policy
> L2951: passes;
> L2952: - `set_status` invokes the transition matrix rather than arbitrary patching.
> L2953:
> L2954: Shared concurrent workers require the token-capable SDK. An old queue client
> L2955: without fencing must not be advertised as safe for multi-worker coordination.
> L2956:

## Scope

### In scope

- Implement authorized queue-watermark read/update queries and `/v1/queue/watermarks`.
- The focused validation needed to prove: Generated contract passes and a caller cannot infer or advance another tenant's cursor.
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

1. Read `§§24.2, 24.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Generated contract passes and a caller cannot infer or advance another tenant's cursor.
4. Implement only this behavior: Implement authorized queue-watermark read/update queries and `/v1/queue/watermarks`.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Generated contract passes and a caller cannot infer or advance another tenant's cursor.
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
