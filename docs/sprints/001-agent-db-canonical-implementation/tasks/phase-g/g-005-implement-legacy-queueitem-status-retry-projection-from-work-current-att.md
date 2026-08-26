---
id: G-005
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
  - B-027
  - B-028
  - B-029
unlocks:
  - G-006
  - G-009
  - G-012
  - G-072
  - G-QA-001
  - G-QA-002
  - G-QA-003
  - G-QA-004
  - G-QA-005
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-005: Implement legacy `QueueItem` status/retry projection from work/current attempt/dispatch

**Phase:** G — Hosted migration and hardening  
**Track:** G.1 Full HTTP/SDK contract and Cogit compatibility  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-027`](../phase-b/b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md), [`B-028`](../phase-b/b-028-create-queue-dispatches-with-deterministic-transport-uuid-dispatch-numbe.md), [`B-029`](../phase-b/b-029-create-object-backed-work-attempts-with-token-hash-generation-exact-disp.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-006`](g-006-retain-exact-legacy-kernel-routes-through-canonical-commands-queries.md), [`G-009`](g-009-implement-constrained-legacy-check-batch-find-or-create-claim-release-co.md), [`G-012`](g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md), [`G-QA-001`](g-qa-001-verify-sdk-camelcase-payloads-round-trip-against-generated-openapi.md), [`G-QA-002`](g-qa-002-verify-datetimes-additive-fields-status-values-errors-and-idempotency-ar.md), [`G-QA-003`](g-qa-003-verify-legacy-cogit-clients-retain-documented-basic-case-execution-behav.md), [`G-QA-004`](g-qa-004-verify-legacy-cases-check-batch-remains-read-only-and-tenant-scoped.md), [`G-QA-005`](g-qa-005-verify-token-capable-clients-demonstrate-park-heartbeat-and-stale-attemp.md)  
**Canonical source:** `§24.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement legacy `QueueItem` status/retry projection from work/current attempt/dispatch. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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

- Implement legacy `QueueItem` status/retry projection from work/current attempt/dispatch.
- The focused validation needed to prove: Mapping including cancelled-as-dead structured error matches the canonical table.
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

1. Read `§24.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Mapping including cancelled-as-dead structured error matches the canonical table.
4. Implement only this behavior: Implement legacy `QueueItem` status/retry projection from work/current attempt/dispatch.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Mapping including cancelled-as-dead structured error matches the canonical table.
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
