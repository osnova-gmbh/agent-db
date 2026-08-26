---
id: G-INV-001
phase: G
stage: 7
executionPhase: G
kind: coordination
optional: false
profile: hosted
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - G-056
unlocks:
  - G-072
parent: G-070
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - G-072
resources: []
migrationSlot: null
---

# G-INV-001: Audit the complete canonical schema, database-command, and HTTP-resource leaf inventory

**Phase:** G — Hosted migration and hardening  
**Track:** Final canonical inventory audit  
**Kind:** `coordination`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`G-056`](g-056-add-operational-alerts-and-slos-for-stale-work-long-waits-dead-letters-a.md)
**requiredLeaves:** []
**gateMemberships:** ["G-072"]
**Unlocks:** [`G-070`](g-070-run-the-complete-empty-install-upgrade-all-tests-canary-restore-performa.md)  
**Canonical source:** `§§20, 23, 24`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`G-070`](g-070-run-the-complete-empty-install-upgrade-all-tests-canary-restore-performa.md)

## Objective

Coordinate and verify the required leaf artifacts for: Audit the complete canonical schema, database-command, and HTTP-resource leaf inventory. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2217: ## 20. Canonical logical schema
> L2218:
> L2219: This section is the authoritative table inventory. Detailed columns described in
> L2220: earlier sections are part of this schema. Implementations may add internal
> L2221: columns but may not remove an identity, invariant, or relationship defined here.
> L2222:
> L2223: ### 20.1 Common conventions
> L2224:
> L2225: - Canonical IDs are PostgreSQL-generated UUIDs.
> L2226: - All timestamps are `timestamptz` in UTC.
> L2227: - Mutable projections have `version bigint`, `created_at`, and `updated_at`.
> L2228: - Tenant rows carry `tenant_id` directly.
> L2229: - Cross-tenant accidents are prevented with composite foreign keys containing
> L2230: `tenant_id`.
> L2231: - State values use text plus check/catalog constraints for additive evolution.
> L2232: - Natural keys are explicitly unique inside their tenant/source scope.
> L2233: - JSONB is bounded and schema-validated.
> L2234: - Large bodies are artifacts.
> L2235: - Business closure uses state; evidence is not cascade-deleted.
> L2236:
> L2237: ### 20.2 Relationship spine
> L2238:
> L2239: `mermaid
L2240: erDiagram
L2241:     TENANTS ||--o{ ORGANIZATIONS : contains
L2242:     TENANTS ||--o{ WORKSPACES : contains
L2243:     TENANTS ||--o{ PRINCIPALS : contains
L2244:     ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERSHIPS : has
L2245:     WORKSPACES ||--o{ WORKSPACE_MEMBERSHIPS : has
L2246:     TENANTS ||--o{ OBJECTS : owns
L2247:     OBJECT_TYPES ||--o{ OBJECTS : types
L2248:     OBJECTS ||--o{ OBJECT_RELATIONSHIPS : source
L2249:     OBJECTS ||--o{ OBJECT_RELATIONSHIPS : target
L2250:     OBJECTS ||--o{ EVENT_OBJECTS : attributed
L2251:     EVENTS ||--o{ EVENT_OBJECTS : concerns
L2252:     OBJECTS ||--o| CASES : extends
L2253:     CASE_TYPES ||--o{ CASES : types
L2254:     CASES ||--o{ CASE_STATE_VERSIONS : snapshots
L2255:     CASES ||--o{ CASE_EVENT_STREAM : orders
L2256:     EVENTS ||--o{ CASE_EVENT_STREAM : positions
L2257:     CASES ||--o{ TASKS : contains
L2258:     TASKS ||--o{ WORK_ITEMS : dispatches
L2259:     WORK_ITEMS ||--o{ WORK_ATTEMPTS : attempts
L2260:     WORK_ITEMS ||--o{ QUEUE_DISPATCHES : transports
L2261:     WORK_ATTEMPTS ||--o{ EXECUTIONS : runs
L2262:     EXECUTIONS ||--o{ EXECUTION_EVENT_STREAM : orders
L2263:     EVENTS ||--o{ EXECUTION_EVENT_STREAM : positions
L2264:     CASES ||--o{ ACTIONS : intends
L2265:     ACTIONS ||--o{ ACTION_ATTEMPTS : performs
L2266:     CASES ||--o{ WAIT_CONDITIONS : waits
L2267:     CASES ||--o{ ATTENTION_ITEMS : escalates
L2268:     ATTENTION_ITEMS ||--o{ DECISIONS : resolves
L2269: `
> L2270:
> L2271: ### 20.3 Platform and identity tables
> L2272:
> L2273: | Table | Purpose |
> L2274: | --- | --- |
> L2275: | `schema_migrations`, `component_versions` | Separate migration-history and release-compatibility authorities |
> L2276: | `tenants` | Isolation and ownership boundary |
> L2277: | `organizations` | Business hierarchy inside a tenant |
> L2278: | `workspaces` | Collaboration/domain scopes |
> L2279: | `principals` | Users, agents, and services |
> L2280: | `tenant_memberships` | Tenant role and lifecycle |
> L2281: | `organization_memberships` | Organization-scoped role |
> L2282: | `workspace_memberships` | Workspace-scoped role |
> L2283: | `teams`, `team_memberships` | Group assignment |
> L2284: | `agents` | Stable logical agents |
> L2285: | `agent_versions` | Immutable executable/configuration versions |
> L2286: | `resource_refs` | External-to-canonical identity mapping |
> L2287: | `capabilities` | Namespaced operation capabilities |
> L2288: | `capability_grants` | Scoped principal/agent authority |
> L2289: | `tools`, `tool_versions` | Tool identity and immutable manifests |
> L2290: | `agent_tool_grants` | Scoped, versioned tool authority |
> L2291: | `access_requests` | Purpose-bound requests for additional authority |
> L2292: | `temporary_grants` | Approved expiring least-privilege grants |
> L2293:
> L2294: ### 20.4 Object and case tables
> L2295:
> L2296: | Table | Purpose |
> L2297: | --- | --- |
> L2298: | `object_types` | Versioned first-class object semantics |
> L2299: | `objects` | Common identity and governance envelope |
> L2300: | `object_relationship_types` | Allowed relationship semantics |
> L2301: | `object_relationships` | Temporal object graph |
> L2302: | `case_types` | Case state/lifecycle/completion contract |
> L2303: | `cases` | Current case projection and stream pointer |
> L2304: | `case_participants` | Normalized actors and roles |
> L2305: | `case_role_permissions` | Versioned role-operation map |
> L2306: | `case_access_grants` | Bounded case/field/evidence access |
> L2307: | `object_access_grants` | Bounded non-case object access |
> L2308: | `case_state_versions` | Immutable case snapshots |
> L2309:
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
> L2328: ### 20.6 Work and execution tables
> L2329:
> L2330: | Table | Purpose |
> L2331: | --- | --- |
> L2332: | `tasks` | Durable case objectives |
> L2333: | `task_assignments` | Normalized multi-actor assignment history |
> L2334: | `task_dependencies` | Typed dependency graph |
> L2335: | `work_items` | Semantic dispatchable work |
> L2336: | `queue_dispatches` | Vendor transport mappings |
> L2337: | `work_attempts` | Fenced claimed efforts |
> L2338: | `executions` | Agent-loop run projection |
> L2339: | `sessions` | Optional conversational continuity |
> L2340: | `checkpoints` | Immutable resumable-state records |
> L2341: | `schedules` | Versioned recurrence definitions |
> L2342: | `timers` | Durable one-time wakeups |
> L2343: | `queue_watermarks` | Tenant-scoped optimistic cursors |
> L2344:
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
> L2369: ### 20.8 Rule and lifecycle tables
> L2370:
> L2371: | Table | Purpose |
> L2372: | --- | --- |
> L2373: | `preferences` | Soft versioned guidance |
> L2374: | `preference_bindings` | Preference scope |
> L2375: | `policies`, `policy_versions` | Stable identity and immutable rules |
> L2376: | `policy_bindings` | Policy scope |
> L2377: | `policy_evaluations` | Reproducible deterministic results |
> L2378: | `classification_profiles`, `classification_profile_versions` | Versioned data-handling rules |
> L2379: | `retention_profiles`, `retention_profile_versions` | Versioned retention/legal-hold rules |
> L2380: | `state_machines`, `state_machine_versions` | Lifecycle definitions |
> L2381: | `state_machine_states` | States per immutable version |
> L2382: | `state_machine_transitions` | Allowed guarded transitions |
> L2383: | `state_machine_bindings` | Subject lifecycle selection |
> L2384: | `state_machine_instances` | Module-defined current projections when needed |
> L2385:
> L2386: ### 20.9 Action and integration tables
> L2387:
> L2388: | Table | Purpose |
> L2389: | --- | --- |
> L2390: | `actions` | External-effect identity and current lifecycle projection |
> L2391: | `action_intents` | Immutable provider/tool intent and safety contract |
> L2392: | `action_provider_operations` | Stable external-effect/provider identity |
> L2393: | `action_attempts` | Provider dispatch/reconciliation attempts |
> L2394: | `inbox_messages` | Inbound deduplication |
> L2395: | `outbox_messages` | Transactional publication |
> L2396: | `idempotency_records` | API command retry results |
> L2397: | `maintenance_claims` | Fenced bounded coordinator work |
> L2398: | `migration_cutovers` | Per-tenant authoritative-writer and rollback boundary |
> L2399:
> L2400: ### 20.10 Catalog and schema-governance tables
> L2401:
> L2402: | Table | Purpose |
> L2403: | --- | --- |
> L2404: | `modules`, `module_versions`, `tenant_modules` | Installed signed modules |
> L2405: | `reference_sets`, `reference_values` | Versioned controlled vocabularies |
> L2406: | `schema_catalog` | Agent-facing schema semantics |
> L2407: | `column_catalog` | Agent-facing field semantics |
> L2408: | `relationship_catalog` | Typed relational semantics |
> L2409: | `schema_change_requests` | Business need and lifecycle |
> L2410: | `schema_change_revisions` | Immutable proposed designs |
> L2411: | `schema_change_operations` | Ordered typed operations |
> L2412: | `schema_validation_runs` | Judge/test results |
> L2413: | `schema_migration_runs` | Restricted executor history |
> L2414: | `scratch_environments` | Isolated temporary experiments |
> L2415:
> L2416: ### 20.11 Ingestion and derived-data tables
> L2417:
> L2418: | Table | Purpose |
> L2419: | --- | --- |
> L2420: | `ingestion_sources` | Authorized source contracts |
> L2421: | `import_batches` | Idempotent ingestion units |
> L2422: | `import_records` | Raw-to-canonical reconciliation |
> L2423: | `derived_datasets` | Versioned analytical definitions |
> L2424: | `dataset_builds` | Watermark, lineage, and refresh status |
> L2425:
> L2712: ## 23. Database command boundary
> L2713:
> L2714: The API invokes versioned command/query functions. Runtime roles do not receive
> L2715: general DML on protected tables.
> L2716:
> L2717: Required command families include:
> L2718:
> L2719: ### 23.1 Identity and objects
> L2720:
> L2721: - `provision_tenant`, `activate_tenant`, `suspend_tenant`,
> L2722: `restore_tenant`, `replace_default_workspace`, `begin_tenant_deletion`,
> L2723: `complete_tenant_deletion`;
> L2724: - `register_principal`, `transition_principal`;
> L2725: - `register_agent`, `publish_agent_version`, `retire_agent_version`;
> L2726: - `grant_capability`, `revoke_capability`;
> L2727: - `create_organization`, `transition_organization`;
> L2728: - `create_workspace`, `transition_workspace`;
> L2729: - `register_object`, `relate_objects`, `end_object_relationship`;
> L2730: - object and relationship queries filtered by effective access.
> L2731:
> L2732: Tenant commands are platform-administrator commands, never ordinary tenant
> L2733: commands. Provisioning creates the tenant, opaque schema, baseline modules,
> L2734: catalog, grants, and default workspace idempotently before activation.
> L2735: `replace_default_workspace` requires an active same-tenant workspace and
> L2736: atomically changes the pointer. The prior default cannot be deleted while still
> L2737: referenced, and a workspace containing live cases/objects must be migrated or
> L2738: retained. Suspension and deletion stop new claims/dispatch before advancing
> L2739: state; deletion remains subject to legal holds and retention policy.
> L2740:
> L2741: ### 23.2 Cases
> L2742:
> L2743: - `create_case`;
> L2744: - `transition_case`;
> L2745: - `reopen_case`;
> L2746: - `evaluate_case_completion`;
> L2747: - `add_case_participant`, `remove_case_participant`;
> L2748: - `get_case`, search, and timeline.
> L2749:
> L2750: `create_case` registers the object, inserts case projection and initial state,
> L2751: appends `case.created`, and writes required outbox records atomically.
> L2752:
> L2753: ### 23.3 Events and signals
> L2754:
> L2755: - `ingest_signal`;
> L2756: - internal typed `emit_event`;
> L2757: - `correct_event_attribution`;
> L2758: - event/timeline queries;
> L2759: - projection rebuild through coordinator-only functions.
> L2760:
> L2761: There is no public unattributed `append_case_event` command.
> L2762:
> L2763: ### 23.4 Tasks and work
> L2764:
> L2765: - `create_task`, `add_task_dependency`, `transition_task`;
> L2766: - `assign_task`, `accept_task_assignment`, `release_task_assignment`;
> L2767: - `create_work_item`, `dispatch_work`;
> L2768: - `claim_work`, `heartbeat_attempt`, `park_attempt`;
> L2769: - `complete_attempt`, `fail_attempt`, `cancel_work`;
> L2770: - `inspect_dead_letters`, `authorize_redrive`;
> L2771: - `create_schedule`, `revise_schedule`, `disable_schedule`;
> L2772: - `create_timer`, `cancel_timer`.
> L2773:
> L2774: ### 23.5 Execution and context
> L2775:
> L2776: - `start_execution`, `record_execution_step`, `finish_execution`;
> L2777: - `record_model_call`, `record_tool_call`;
> L2778: - `create_checkpoint`;
> L2779: - `create_context_manifest`, `record_compiled_context`;
> L2780: - authorized artifact/context queries.
> L2781:
> L2782: ### 23.6 Waits and collaboration
> L2783:
> L2784: - `create_wait`, `satisfy_wait`, `cancel_wait`;
> L2785: - `request_attention`, `resolve_attention`;
> L2786: - `record_decision`;
> L2787: - `create_handoff`, `accept_handoff`, `reject_handoff`;
> L2788: - `create_proposal`, `revise_proposal`, `submit_proposal`,
> L2789: `request_proposal_revision`, `accept_proposal`, `reject_proposal`,
> L2790: `withdraw_proposal`;
> L2791: - `record_communication`.
> L2792:
> L2793: ### 23.7 Actions
> L2794:
> L2795: - `prepare_action`;
> L2796: - `approve_action`, `reject_action`;
> L2797: - `begin_action_attempt`;
> L2798: - `record_action_result`;
> L2799: - `mark_action_unknown`;
> L2800: - `begin_action_reconciliation`;
> L2801: - `reconcile_action`;
> L2802: - `cancel_action`;
> L2803: - `prepare_compensation`.
> L2804:
> L2805: `begin_action_reconciliation` is allowed only from `unknown` or an existing
> L2806: `reconciliation_required` state and returns its own action-attempt token.
> L2807: `reconcile_action` records the provider lookup outcome; it does not perform the
> L2808: lookup implicitly.
> L2809:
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
> L2831: ## 24. HTTP and SDK contract
> L2832:
> L2833: ### 24.1 Contract generation
> L2834:
> L2835: This document owns semantic meaning and invariants. SDK-exported JSON Schema and
> L2836: generated, committed OpenAPI are the executable release contracts for exact
> L2837: payload shapes, methods, headers, status codes, and errors; they are subordinate
> L2838: to this specification and may not silently change its semantics. Every release
> L2839: records their versions and checksums. Contract tests require all three to agree.
> L2840:
> L2841: HTTP JSON is camelCase. Database and Python internals may use snake_case.
> L2842: Datetimes use RFC 3339 UTC. Unknown additive response fields are tolerated.
> L2843: Breaking semantics require a versioned contract.
> L2844:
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
> L2866: ### 24.3 Errors
> L2867:
> L2868: Errors include stable code, message, correlation ID, retryability, and structured
> L2869: details. Required classes include:
> L2870:
> L2871: - `authentication_required`;
> L2872: - `permission_denied`;
> L2873: - `tenant_scope_violation`;
> L2874: - `not_found`;
> L2875: - `version_conflict`;
> L2876: - `idempotency_conflict`;
> L2877: - `stale_attempt`;
> L2878: - `invalid_transition`;
> L2879: - `policy_denied`;
> L2880: - `approval_required`;
> L2881: - `completion_requirements_unmet`;
> L2882: - `action_reconciliation_required`;
> L2883: - `capability_not_installed`;
> L2884: - `validation_failed`;
> L2885: - `rate_limited`.
> L2886:
> L2887: Authorization failures must not leak cross-tenant existence.
> L2888:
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

- Coordinate and verify: Audit the complete canonical schema, database-command, and HTTP-resource leaf inventory.
- The focused validation needed to prove: All 123 canonical schema-object leaves, 110 database-command leaves, and 21 HTTP-resource leaves are inventoried; every required leaf is complete, every optional leaf is either complete when selected or explicitly not selected, and all completed leaves are mutually consistent without duplicate authority.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§§20, 23, 24` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Same-key replay and different-payload conflict.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] All 123 canonical schema-object leaves, 110 database-command leaves, and 21 HTTP-resource leaves are inventoried; every required leaf is complete, every optional leaf is either complete when selected or explicitly not selected, and all completed leaves are mutually consistent without duplicate authority.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-001`](../phase-a/a-db-001-implement-canonical-schema-object-schema-migrations-applied-migration-ledger.md)
- [`A-DB-053`](../phase-a/a-db-053-implement-canonical-schema-object-component-versions-release-compatibility.md)
- [`A-DB-002`](../phase-a/a-db-002-implement-canonical-schema-object-tenants-isolation-and-ownership-bounda.md)
- [`A-DB-003`](../phase-a/a-db-003-implement-canonical-schema-object-organizations-business-hierarchy-insid.md)
- [`A-DB-004`](../phase-a/a-db-004-implement-canonical-schema-object-workspaces-collaboration-domain-scopes.md)
- [`A-DB-005`](../phase-a/a-db-005-implement-canonical-schema-object-principals-users-agents-and-services.md)
- [`A-DB-006`](../phase-a/a-db-006-implement-canonical-schema-object-tenant-memberships-tenant-role-and-lif.md)
- [`A-DB-007`](../phase-a/a-db-007-implement-canonical-schema-object-organization-memberships-organization.md)
- [`A-DB-008`](../phase-a/a-db-008-implement-canonical-schema-object-workspace-memberships-workspace-scoped.md)
- [`A-DB-009`](../phase-a/a-db-009-implement-canonical-schema-object-teams-group-assignment.md)
- [`A-DB-010`](../phase-a/a-db-010-implement-canonical-schema-object-team-memberships-group-assignment.md)
- [`A-DB-011`](../phase-a/a-db-011-implement-canonical-schema-object-agents-stable-logical-agents.md)
- [`A-DB-012`](../phase-a/a-db-012-implement-canonical-schema-object-agent-versions-immutable-executable-co.md)
- [`A-DB-013`](../phase-a/a-db-013-implement-canonical-schema-object-resource-refs-external-to-canonical-id.md)
- [`A-DB-014`](../phase-a/a-db-014-implement-canonical-schema-object-capabilities-namespaced-operation-capa.md)
- [`A-DB-015`](../phase-a/a-db-015-implement-canonical-schema-object-capability-grants-scoped-principal-age.md)
- [`A-DB-016`](../phase-a/a-db-016-implement-canonical-schema-object-tools-tool-identity-and-immutable-mani.md)
- [`A-DB-017`](../phase-a/a-db-017-implement-canonical-schema-object-tool-versions-tool-identity-and-immuta.md)
- [`A-DB-018`](../phase-a/a-db-018-implement-canonical-schema-object-agent-tool-grants-scoped-versioned-too.md)
- [`G-DB-001`](g-db-001-implement-canonical-schema-object-access-requests-purpose-bound-requests.md)
- [`G-DB-002`](g-db-002-implement-canonical-schema-object-temporary-grants-approved-expiring-lea.md)
- [`A-DB-019`](../phase-a/a-db-019-implement-canonical-schema-object-object-types-versioned-first-class-obj.md)
- [`A-DB-020`](../phase-a/a-db-020-implement-canonical-schema-object-objects-common-identity-and-governance.md)
- [`A-DB-021`](../phase-a/a-db-021-implement-canonical-schema-object-object-relationship-types-allowed-rela.md)
- [`A-DB-022`](../phase-a/a-db-022-implement-canonical-schema-object-object-relationships-temporal-object-g.md)
- [`B-DB-001`](../phase-b/b-db-001-implement-canonical-schema-object-case-types-case-state-lifecycle-comple.md)
- [`B-DB-002`](../phase-b/b-db-002-implement-canonical-schema-object-cases-current-case-projection-and-stre.md)
- [`B-DB-003`](../phase-b/b-db-003-implement-canonical-schema-object-case-participants-normalized-actors-an.md)
- [`B-DB-004`](../phase-b/b-db-004-implement-canonical-schema-object-case-role-permissions-versioned-role-o.md)
- [`B-DB-005`](../phase-b/b-db-005-implement-canonical-schema-object-case-access-grants-bounded-case-field.md)
- [`A-DB-023`](../phase-a/a-db-023-implement-canonical-schema-object-object-access-grants-bounded-non-case.md)
- [`B-DB-006`](../phase-b/b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md)
- [`A-DB-024`](../phase-a/a-db-024-implement-canonical-schema-object-event-types-namespaced-event-schemas.md)
- [`A-DB-025`](../phase-a/a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md)
- [`A-DB-026`](../phase-a/a-db-026-implement-canonical-schema-object-event-objects-immutable-multi-object-a.md)
- [`A-DB-027`](../phase-a/a-db-027-implement-canonical-schema-object-event-attribution-heads-effective-attr.md)
- [`A-DB-028`](../phase-a/a-db-028-implement-canonical-schema-object-event-relationships-non-causal-derived.md)
- [`B-DB-007`](../phase-b/b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md)
- [`B-DB-008`](../phase-b/b-db-008-implement-canonical-schema-object-execution-event-stream-authoritative-p.md)
- [`A-DB-029`](../phase-a/a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md)
- [`B-DB-009`](../phase-b/b-db-009-implement-canonical-schema-object-execution-steps-queryable-ordered-exec.md)
- [`B-DB-010`](../phase-b/b-db-010-implement-canonical-schema-object-model-calls-normalized-model-call-proj.md)
- [`B-DB-011`](../phase-b/b-db-011-implement-canonical-schema-object-tool-calls-normalized-tool-call-projec.md)
- [`A-DB-030`](../phase-a/a-db-030-implement-canonical-schema-object-audit-events-immutable-security-admini.md)
- [`D-DB-001`](../phase-d/d-db-001-implement-canonical-schema-object-integrity-anchors-external-hash-chain.md)
- [`B-DB-012`](../phase-b/b-db-012-implement-canonical-schema-object-tasks-durable-case-objectives.md)
- [`B-DB-013`](../phase-b/b-db-013-implement-canonical-schema-object-task-assignments-normalized-multi-acto.md)
- [`B-DB-014`](../phase-b/b-db-014-implement-canonical-schema-object-task-dependencies-typed-dependency-gra.md)
- [`B-DB-015`](../phase-b/b-db-015-implement-canonical-schema-object-work-items-semantic-dispatchable-work.md)
- [`B-DB-016`](../phase-b/b-db-016-implement-canonical-schema-object-queue-dispatches-vendor-transport-mapp.md)
- [`B-DB-017`](../phase-b/b-db-017-implement-canonical-schema-object-work-attempts-fenced-claimed-efforts.md)
- [`B-DB-018`](../phase-b/b-db-018-implement-canonical-schema-object-executions-agent-loop-run-projection.md)
- [`B-DB-020`](../phase-b/b-db-020-implement-canonical-schema-object-checkpoints-immutable-resumable-state.md)
- [`C-DB-001`](../phase-c/c-db-001-implement-canonical-schema-object-schedules-versioned-recurrence-definit.md)
- [`C-DB-002`](../phase-c/c-db-002-implement-canonical-schema-object-timers-durable-one-time-wakeups.md)
- [`B-DB-021`](../phase-b/b-db-021-implement-canonical-schema-object-queue-watermarks-tenant-scoped-optimis.md)
- [`D-DB-002`](../phase-d/d-db-002-implement-canonical-schema-object-context-items-durable-versioned-contex.md)
- [`D-DB-003`](../phase-d/d-db-003-implement-canonical-schema-object-context-links-typed-context-relationsh.md)
- [`D-DB-004`](../phase-d/d-db-004-implement-canonical-schema-object-context-policies-versioned-selection-r.md)
- [`D-DB-005`](../phase-d/d-db-005-implement-canonical-schema-object-context-policy-versions-versioned-sele.md)
- [`D-DB-006`](../phase-d/d-db-006-implement-canonical-schema-object-context-policy-bindings-scoped-primary.md)
- [`D-DB-007`](../phase-d/d-db-007-implement-canonical-schema-object-context-manifests-immutable-authorized.md)
- [`D-DB-008`](../phase-d/d-db-008-implement-canonical-schema-object-context-manifest-items-ordered-exact-i.md)
- [`D-DB-009`](../phase-d/d-db-009-implement-canonical-schema-object-compiled-context-snapshots-exact-rende.md)
- [`D-DB-010`](../phase-d/d-db-010-implement-canonical-schema-object-artifacts-immutable-external-content-m.md)
- [`D-DB-011`](../phase-d/d-db-011-implement-canonical-schema-object-artifact-links-evidence-relationships.md)
- [`C-DB-003`](../phase-c/c-db-003-implement-canonical-schema-object-communications-structured-inbound-outb.md)
- [`B-DB-022`](../phase-b/b-db-022-implement-canonical-schema-object-wait-conditions-durable-waits.md)
- [`C-DB-004`](../phase-c/c-db-004-implement-canonical-schema-object-signal-types-versioned-normalization-c.md)
- [`C-DB-005`](../phase-c/c-db-005-implement-canonical-schema-object-signal-type-versions-versioned-normali.md)
- [`C-DB-006`](../phase-c/c-db-006-implement-canonical-schema-object-signals-structured-deterministic-feedb.md)
- [`C-DB-007`](../phase-c/c-db-007-implement-canonical-schema-object-attention-items-requests-for-judgment.md)
- [`C-DB-008`](../phase-c/c-db-008-implement-canonical-schema-object-decisions-immutable-governed-decisions.md)
- [`C-DB-009`](../phase-c/c-db-009-implement-canonical-schema-object-handoffs-responsibility-transfer.md)
- [`C-DB-010`](../phase-c/c-db-010-implement-canonical-schema-object-proposals-version-bound-multi-agent-ch.md)
- [`C-DB-011`](../phase-c/c-db-011-implement-canonical-schema-object-proposal-versions-version-bound-multi.md)
- [`C-DB-012`](../phase-c/c-db-012-implement-canonical-schema-object-proposal-operations-version-bound-mult.md)
- [`D-DB-012`](../phase-d/d-db-012-implement-canonical-schema-object-evaluations-versioned-evidence-based-a.md)
- [`E-DB-001`](../phase-e/e-db-001-implement-canonical-schema-object-learnings-governed-improvement-proposa.md)
- [`C-DB-013`](../phase-c/c-db-013-implement-canonical-schema-object-preferences-soft-versioned-guidance.md)
- [`C-DB-014`](../phase-c/c-db-014-implement-canonical-schema-object-preference-bindings-preference-scope.md)
- [`C-DB-015`](../phase-c/c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md)
- [`C-DB-016`](../phase-c/c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md)
- [`C-DB-017`](../phase-c/c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md)
- [`C-DB-018`](../phase-c/c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md)
- [`A-DB-031`](../phase-a/a-db-031-implement-canonical-schema-object-classification-profiles-versioned-data.md)
- [`A-DB-032`](../phase-a/a-db-032-implement-canonical-schema-object-classification-profile-versions-versio.md)
- [`A-DB-033`](../phase-a/a-db-033-implement-canonical-schema-object-retention-profiles-versioned-retention.md)
- [`A-DB-034`](../phase-a/a-db-034-implement-canonical-schema-object-retention-profile-versions-versioned-r.md)
- [`C-DB-019`](../phase-c/c-db-019-implement-canonical-schema-object-state-machines-lifecycle-definitions.md)
- [`C-DB-020`](../phase-c/c-db-020-implement-canonical-schema-object-state-machine-versions-lifecycle-defin.md)
- [`C-DB-021`](../phase-c/c-db-021-implement-canonical-schema-object-state-machine-states-states-per-immuta.md)
- [`C-DB-022`](../phase-c/c-db-022-implement-canonical-schema-object-state-machine-transitions-allowed-guar.md)
- [`C-DB-023`](../phase-c/c-db-023-implement-canonical-schema-object-state-machine-bindings-subject-lifecyc.md)
- [`D-DB-013`](../phase-d/d-db-013-implement-canonical-schema-object-actions-external-effect-identity-and-c.md)
- [`D-DB-014`](../phase-d/d-db-014-implement-canonical-schema-object-action-intents-immutable-provider-tool.md)
- [`D-DB-015`](../phase-d/d-db-015-implement-canonical-schema-object-action-provider-operations-stable-exte.md)
- [`D-DB-016`](../phase-d/d-db-016-implement-canonical-schema-object-action-attempts-provider-dispatch-reco.md)
- [`A-DB-035`](../phase-a/a-db-035-implement-canonical-schema-object-inbox-messages-inbound-deduplication.md)
- [`A-DB-036`](../phase-a/a-db-036-implement-canonical-schema-object-outbox-messages-transactional-publicat.md)
- [`A-DB-037`](../phase-a/a-db-037-implement-canonical-schema-object-idempotency-records-api-command-retry.md)
- [`A-DB-038`](../phase-a/a-db-038-implement-canonical-schema-object-maintenance-claims-fenced-bounded-coor.md)
- [`B-DB-025`](../phase-b/b-db-025-implement-accepted-entitlement-and-quota-policy-snapshots.md)
- [`A-DB-039`](../phase-a/a-db-039-implement-canonical-schema-object-modules-installed-signed-modules.md)
- [`A-DB-040`](../phase-a/a-db-040-implement-canonical-schema-object-module-versions-installed-signed-modul.md)
- [`A-DB-041`](../phase-a/a-db-041-implement-canonical-schema-object-tenant-modules-installed-signed-module.md)
- [`E-DB-002`](../phase-e/e-db-002-implement-canonical-schema-object-reference-sets-versioned-controlled-vo.md)
- [`E-DB-003`](../phase-e/e-db-003-implement-canonical-schema-object-reference-values-versioned-controlled.md)
- [`A-DB-042`](../phase-a/a-db-042-implement-canonical-schema-object-schema-catalog-agent-facing-schema-sem.md)
- [`A-DB-043`](../phase-a/a-db-043-implement-canonical-schema-object-column-catalog-agent-facing-field-sema.md)
- [`A-DB-044`](../phase-a/a-db-044-implement-canonical-schema-object-relationship-catalog-typed-relational.md)
- [`F-DB-001`](../phase-f/f-db-001-implement-canonical-schema-object-schema-change-requests-business-need-a.md)
- [`F-DB-002`](../phase-f/f-db-002-implement-canonical-schema-object-schema-change-revisions-immutable-prop.md)
- [`F-DB-003`](../phase-f/f-db-003-implement-canonical-schema-object-schema-change-operations-ordered-typed.md)
- [`F-DB-004`](../phase-f/f-db-004-implement-canonical-schema-object-schema-validation-runs-judge-test-resu.md)
- [`F-DB-005`](../phase-f/f-db-005-implement-canonical-schema-object-schema-migration-runs-restricted-execu.md)
- [`F-DB-006`](../phase-f/f-db-006-implement-canonical-schema-object-scratch-environments-isolated-temporar.md)
- [`E-DB-004`](../phase-e/e-db-004-implement-canonical-schema-object-ingestion-sources-authorized-source-co.md)
- [`E-DB-005`](../phase-e/e-db-005-implement-canonical-schema-object-import-batches-idempotent-ingestion-un.md)
- [`E-DB-006`](../phase-e/e-db-006-implement-canonical-schema-object-import-records-raw-to-canonical-reconc.md)
- [`E-DB-007`](../phase-e/e-db-007-implement-canonical-schema-object-derived-datasets-versioned-analytical.md)
- [`E-DB-008`](../phase-e/e-db-008-implement-canonical-schema-object-dataset-builds-watermark-lineage-and-r.md)
- [`A-CMD-001`](../phase-a/a-cmd-001-implement-database-command-provision-tenant.md)
- [`A-CMD-002`](../phase-a/a-cmd-002-implement-database-command-activate-tenant.md)
- [`A-CMD-003`](../phase-a/a-cmd-003-implement-database-command-suspend-tenant.md)
- [`A-CMD-004`](../phase-a/a-cmd-004-implement-database-command-restore-tenant.md)
- [`A-CMD-005`](../phase-a/a-cmd-005-implement-database-command-replace-default-workspace.md)
- [`A-CMD-006`](../phase-a/a-cmd-006-implement-database-command-begin-tenant-deletion.md)
- [`A-CMD-007`](../phase-a/a-cmd-007-implement-database-command-complete-tenant-deletion.md)
- [`A-CMD-008`](../phase-a/a-cmd-008-implement-database-command-register-principal.md)
- [`A-CMD-009`](../phase-a/a-cmd-009-implement-database-command-transition-principal.md)
- [`A-CMD-010`](../phase-a/a-cmd-010-implement-database-command-register-agent.md)
- [`A-CMD-011`](../phase-a/a-cmd-011-implement-database-command-publish-agent-version.md)
- [`A-CMD-012`](../phase-a/a-cmd-012-implement-database-command-retire-agent-version.md)
- [`A-CMD-013`](../phase-a/a-cmd-013-implement-database-command-grant-capability.md)
- [`A-CMD-014`](../phase-a/a-cmd-014-implement-database-command-revoke-capability.md)
- [`A-CMD-015`](../phase-a/a-cmd-015-implement-database-command-create-organization.md)
- [`A-CMD-016`](../phase-a/a-cmd-016-implement-database-command-transition-organization.md)
- [`A-CMD-017`](../phase-a/a-cmd-017-implement-database-command-create-workspace.md)
- [`A-CMD-018`](../phase-a/a-cmd-018-implement-database-command-transition-workspace.md)
- [`A-CMD-019`](../phase-a/a-cmd-019-implement-database-command-register-object.md)
- [`A-CMD-020`](../phase-a/a-cmd-020-implement-database-command-relate-objects.md)
- [`A-CMD-021`](../phase-a/a-cmd-021-implement-database-command-end-object-relationship.md)
- [`B-CMD-001`](../phase-b/b-cmd-001-implement-database-command-create-case.md)
- [`B-CMD-002`](../phase-b/b-cmd-002-implement-database-command-transition-case.md)
- [`B-CMD-003`](../phase-b/b-cmd-003-implement-database-command-reopen-case.md)
- [`B-CMD-004`](../phase-b/b-cmd-004-implement-database-command-evaluate-case-completion.md)
- [`B-CMD-005`](../phase-b/b-cmd-005-implement-database-command-add-case-participant.md)
- [`B-CMD-006`](../phase-b/b-cmd-006-implement-database-command-remove-case-participant.md)
- [`B-CMD-007`](../phase-b/b-cmd-007-implement-database-command-get-case.md)
- [`C-CMD-001`](../phase-c/c-cmd-001-implement-database-command-ingest-signal.md)
- [`A-CMD-022`](../phase-a/a-cmd-022-implement-database-command-emit-event.md)
- [`A-CMD-023`](../phase-a/a-cmd-023-implement-database-command-correct-event-attribution.md)
- [`B-CMD-008`](../phase-b/b-cmd-008-implement-database-command-create-task.md)
- [`B-CMD-009`](../phase-b/b-cmd-009-implement-database-command-add-task-dependency.md)
- [`B-CMD-010`](../phase-b/b-cmd-010-implement-database-command-transition-task.md)
- [`B-CMD-011`](../phase-b/b-cmd-011-implement-database-command-assign-task.md)
- [`B-CMD-012`](../phase-b/b-cmd-012-implement-database-command-accept-task-assignment.md)
- [`B-CMD-013`](../phase-b/b-cmd-013-implement-database-command-release-task-assignment.md)
- [`B-CMD-014`](../phase-b/b-cmd-014-implement-database-command-create-work-item.md)
- [`B-CMD-015`](../phase-b/b-cmd-015-implement-database-command-dispatch-work.md)
- [`B-CMD-016`](../phase-b/b-cmd-016-implement-database-command-claim-work.md)
- [`B-CMD-017`](../phase-b/b-cmd-017-implement-database-command-heartbeat-attempt.md)
- [`B-CMD-018`](../phase-b/b-cmd-018-implement-database-command-park-attempt.md)
- [`B-CMD-019`](../phase-b/b-cmd-019-implement-database-command-complete-attempt.md)
- [`B-CMD-020`](../phase-b/b-cmd-020-implement-database-command-fail-attempt.md)
- [`B-CMD-021`](../phase-b/b-cmd-021-implement-database-command-cancel-work.md)
- [`B-CMD-022`](../phase-b/b-cmd-022-implement-database-command-inspect-dead-letters.md)
- [`B-CMD-023`](../phase-b/b-cmd-023-implement-database-command-authorize-redrive.md)
- [`B-CMD-024`](../phase-b/b-cmd-024-implement-database-command-create-schedule.md)
- [`B-CMD-025`](../phase-b/b-cmd-025-implement-database-command-revise-schedule.md)
- [`B-CMD-026`](../phase-b/b-cmd-026-implement-database-command-disable-schedule.md)
- [`B-CMD-027`](../phase-b/b-cmd-027-implement-database-command-create-timer.md)
- [`B-CMD-028`](../phase-b/b-cmd-028-implement-database-command-cancel-timer.md)
- [`B-CMD-029`](../phase-b/b-cmd-029-implement-database-command-start-execution.md)
- [`B-CMD-030`](../phase-b/b-cmd-030-implement-database-command-record-execution-step.md)
- [`B-CMD-031`](../phase-b/b-cmd-031-implement-database-command-finish-execution.md)
- [`B-CMD-032`](../phase-b/b-cmd-032-implement-database-command-record-model-call.md)
- [`B-CMD-033`](../phase-b/b-cmd-033-implement-database-command-record-tool-call.md)
- [`C-CMD-002`](../phase-c/c-cmd-002-implement-database-command-create-checkpoint.md)
- [`D-CMD-001`](../phase-d/d-cmd-001-implement-database-command-create-context-manifest.md)
- [`D-CMD-002`](../phase-d/d-cmd-002-implement-database-command-record-compiled-context.md)
- [`C-CMD-003`](../phase-c/c-cmd-003-implement-database-command-create-wait.md)
- [`C-CMD-004`](../phase-c/c-cmd-004-implement-database-command-satisfy-wait.md)
- [`C-CMD-005`](../phase-c/c-cmd-005-implement-database-command-cancel-wait.md)
- [`C-CMD-006`](../phase-c/c-cmd-006-implement-database-command-request-attention.md)
- [`C-CMD-007`](../phase-c/c-cmd-007-implement-database-command-resolve-attention.md)
- [`C-CMD-008`](../phase-c/c-cmd-008-implement-database-command-record-decision.md)
- [`C-CMD-009`](../phase-c/c-cmd-009-implement-database-command-create-handoff.md)
- [`C-CMD-010`](../phase-c/c-cmd-010-implement-database-command-accept-handoff.md)
- [`C-CMD-011`](../phase-c/c-cmd-011-implement-database-command-reject-handoff.md)
- [`C-CMD-012`](../phase-c/c-cmd-012-implement-database-command-create-proposal.md)
- [`C-CMD-013`](../phase-c/c-cmd-013-implement-database-command-revise-proposal.md)
- [`C-CMD-014`](../phase-c/c-cmd-014-implement-database-command-submit-proposal.md)
- [`C-CMD-015`](../phase-c/c-cmd-015-implement-database-command-request-proposal-revision.md)
- [`C-CMD-016`](../phase-c/c-cmd-016-implement-database-command-accept-proposal.md)
- [`C-CMD-017`](../phase-c/c-cmd-017-implement-database-command-reject-proposal.md)
- [`C-CMD-018`](../phase-c/c-cmd-018-implement-database-command-withdraw-proposal.md)
- [`C-CMD-019`](../phase-c/c-cmd-019-implement-database-command-record-communication.md)
- [`D-CMD-003`](../phase-d/d-cmd-003-implement-database-command-prepare-action.md)
- [`D-CMD-004`](../phase-d/d-cmd-004-implement-database-command-approve-action.md)
- [`D-CMD-005`](../phase-d/d-cmd-005-implement-database-command-reject-action.md)
- [`D-CMD-006`](../phase-d/d-cmd-006-implement-database-command-begin-action-attempt.md)
- [`D-CMD-007`](../phase-d/d-cmd-007-implement-database-command-record-action-result.md)
- [`D-CMD-008`](../phase-d/d-cmd-008-implement-database-command-mark-action-unknown.md)
- [`D-CMD-009`](../phase-d/d-cmd-009-implement-database-command-begin-action-reconciliation.md)
- [`D-CMD-010`](../phase-d/d-cmd-010-implement-database-command-reconcile-action.md)
- [`D-CMD-011`](../phase-d/d-cmd-011-implement-database-command-cancel-action.md)
- [`D-CMD-012`](../phase-d/d-cmd-012-implement-database-command-prepare-compensation.md)
- [`F-CMD-001`](../phase-f/f-cmd-001-implement-database-command-submit-schema-change.md)
- [`F-CMD-002`](../phase-f/f-cmd-002-implement-database-command-submit-schema-revision.md)
- [`F-CMD-003`](../phase-f/f-cmd-003-implement-database-command-record-schema-validation.md)
- [`F-CMD-004`](../phase-f/f-cmd-004-implement-database-command-approve-schema-revision.md)
- [`D-CMD-013`](../phase-d/d-cmd-013-implement-database-command-record-evaluation.md)
- [`E-CMD-001`](../phase-e/e-cmd-001-implement-database-command-propose-learning.md)
- [`E-CMD-002`](../phase-e/e-cmd-002-implement-database-command-request-learning-review.md)
- [`E-CMD-003`](../phase-e/e-cmd-003-implement-database-command-accept-learning.md)
- [`E-CMD-004`](../phase-e/e-cmd-004-implement-database-command-reject-learning.md)
- [`E-CMD-005`](../phase-e/e-cmd-005-implement-database-command-supersede-learning.md)
- [`E-CMD-006`](../phase-e/e-cmd-006-implement-database-command-start-learning-experiment.md)
- [`E-CMD-007`](../phase-e/e-cmd-007-implement-database-command-complete-learning-experiment.md)
- [`E-CMD-008`](../phase-e/e-cmd-008-implement-database-command-start-learning-rollout.md)
- [`E-CMD-009`](../phase-e/e-cmd-009-implement-database-command-pause-learning-rollout.md)
- [`E-CMD-010`](../phase-e/e-cmd-010-implement-database-command-resume-learning-rollout.md)
- [`E-CMD-011`](../phase-e/e-cmd-011-implement-database-command-complete-learning-rollout.md)
- [`G-CMD-001`](g-cmd-001-implement-database-command-request-access.md)
- [`G-CMD-002`](g-cmd-002-implement-database-command-approve-access.md)
- [`G-CMD-003`](g-cmd-003-implement-database-command-issue-temporary-grant.md)
- [`G-CMD-004`](g-cmd-004-implement-database-command-revoke-temporary-grant.md)
- [`E-CMD-012`](../phase-e/e-cmd-012-implement-database-command-install-module.md)
- [`E-CMD-013`](../phase-e/e-cmd-013-implement-database-command-upgrade-module.md)
- [`E-CMD-014`](../phase-e/e-cmd-014-implement-database-command-disable-module.md)
- [`A-API-001`](../phase-a/a-api-001-implement-http-resource-v1-tenants.md)
- [`A-API-002`](../phase-a/a-api-002-implement-http-resource-v1-organizations.md)
- [`A-API-003`](../phase-a/a-api-003-implement-http-resource-v1-workspaces.md)
- [`A-API-004`](../phase-a/a-api-004-implement-http-resource-v1-objects.md)
- [`B-API-001`](../phase-b/b-api-001-implement-http-resource-v1-cases.md)
- [`B-API-002`](../phase-b/b-api-002-implement-http-resource-v1-tasks.md)
- [`A-API-005`](../phase-a/a-api-005-implement-http-resource-v1-events.md)
- [`B-API-003`](../phase-b/b-api-003-implement-http-resource-v1-executions.md)
- [`D-API-001`](../phase-d/d-api-001-implement-http-resource-v1-context-items.md)
- [`D-API-002`](../phase-d/d-api-002-implement-http-resource-v1-artifacts.md)
- [`C-API-001`](../phase-c/c-api-001-implement-http-resource-v1-communications.md)
- [`D-API-003`](../phase-d/d-api-003-implement-http-resource-v1-actions.md)
- [`B-API-004`](../phase-b/b-api-004-implement-http-resource-v1-queue-items.md)
- [`E-API-001`](../phase-e/e-api-001-implement-http-resource-v1-evals.md)
- [`E-API-002`](../phase-e/e-api-002-implement-http-resource-v1-learnings.md)
- [`E-API-003`](../phase-e/e-api-003-implement-http-resource-v1-catalog.md)
- [`E-API-004`](../phase-e/e-api-004-implement-http-resource-v1-catalog-bundle.md)
- [`A-API-006`](../phase-a/a-api-006-implement-http-resource-v1-agents.md)
- [`G-API-001`](g-api-001-implement-http-resource-v1-access-requests.md)

## Optional leaf tickets

These tickets remain part of specification coverage but do not block this ticket unless their capability/profile is selected:

- [`B-DB-019`](../phase-b/b-db-019-implement-canonical-schema-object-sessions-optional-conversational-conti.md)
- [`C-DB-024`](../phase-c/c-db-024-implement-canonical-schema-object-state-machine-instances-module-defined.md)
- [`E-API-005`](../phase-e/e-api-005-implement-http-resource-v1-knowledge-query.md)
- [`E-API-006`](../phase-e/e-api-006-implement-http-resource-v1-experiments.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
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
