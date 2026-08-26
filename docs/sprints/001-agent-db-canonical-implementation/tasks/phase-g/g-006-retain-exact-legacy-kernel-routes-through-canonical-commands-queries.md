---
id: G-006
phase: G
stage: 7
executionPhase: G
kind: contract
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - G-003
  - G-004
  - G-005
unlocks:
  - G-007
  - G-008
  - G-009
  - G-010
  - G-011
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
resources:
  - contract:json-schema
  - contract:openapi
migrationSlot: null
---

# G-006: Retain exact legacy kernel routes through canonical commands/queries

**Phase:** G — Hosted migration and hardening  
**Track:** G.1 Full HTTP/SDK contract and Cogit compatibility  
**Kind:** `contract`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`G-003`](g-003-implement-legacy-context-as-immutable-request-metadata-without-using-it.md), [`G-004`](g-004-implement-legacy-case-and-assignedagentids-projections-from-canonical-ca.md), [`G-005`](g-005-implement-legacy-queueitem-status-retry-projection-from-work-current-att.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-007`](g-007-map-legacy-logical-queue-name-to-authorized-internal-routing.md), [`G-008`](g-008-implement-hosted-ai-org-compatibility-facades-for-auth-shape-translation.md), [`G-009`](g-009-implement-constrained-legacy-check-batch-find-or-create-claim-release-co.md), [`G-010`](g-010-publish-support-horizons-replacements-release-notes-and-deprecation-tele.md), [`G-011`](g-011-refuse-to-advertise-old-non-token-queue-clients-as-safe-for-concurrent-w.md), [`G-012`](g-012-run-legacy-contract-tests-for-camelcase-cases-executions-read-only-batch.md), [`G-QA-001`](g-qa-001-verify-sdk-camelcase-payloads-round-trip-against-generated-openapi.md), [`G-QA-002`](g-qa-002-verify-datetimes-additive-fields-status-values-errors-and-idempotency-ar.md), [`G-QA-003`](g-qa-003-verify-legacy-cogit-clients-retain-documented-basic-case-execution-behav.md), [`G-QA-004`](g-qa-004-verify-legacy-cases-check-batch-remains-read-only-and-tenant-scoped.md), [`G-QA-005`](g-qa-005-verify-token-capable-clients-demonstrate-park-heartbeat-and-stale-attemp.md)  
**Canonical source:** `§24.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Retain exact legacy kernel routes through canonical commands/queries. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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

- Retain exact legacy kernel routes through canonical commands/queries.
- The focused validation needed to prove: Existing client fixtures pass and no route performs a second write.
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

1. Read `§24.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the exact request, response, error, and compatibility behavior for: Retain exact legacy kernel routes through canonical commands/queries.
4. Route mutations through the canonical command boundary; do not add direct table DML, hidden workflow, or a second writer.
5. Apply authentication, transaction-local request context, effective-access filtering, idempotency, and stable error mapping.
6. Regenerate committed schemas/contracts/clients and inspect the diff for unintended breaking changes.
7. Add round-trip, authorization-negative, additive-field, and stable-error fixtures.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Generated contract round-trip and drift check.

## Acceptance criteria

- [ ] Existing client fixtures pass and no route performs a second write.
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
