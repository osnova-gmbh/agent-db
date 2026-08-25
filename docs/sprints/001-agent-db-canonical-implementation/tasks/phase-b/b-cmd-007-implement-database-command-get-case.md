# B-CMD-007: Implement database command `get_case`

**Phase:** B — Cases and shared work  
**Track:** Database command boundary: §23.2  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-015`](b-015-create-versioned-case-role-permissions-and-scoped-case-access-grants.md), [`B-005`](b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md)  
**Unlocks:** [`B-017`](b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§9.2, 22.4, 23.2; §9; §23.2`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-017`](b-017-implement-get-case-search-state-completion-and-timeline-queries-using-ef.md)  

## Objective

Implement database command `get_case`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L646: ## 9. Long-running cases
> L647: 
> L648: ### 9.1 Case type
> L649: 
> L650: `case_types` defines a versioned, process-independent contract:
> L651: 
> L652: - `id`;
> L653: - linked business `object_type_id`;
> L654: - `namespace`, `name`, `version`;
> L655: - state JSON Schema;
> L656: - state-machine version;
> L657: - completion-policy version;
> L658: - default priority, classification, and retention;
> L659: - optional tenant module;
> L660: - status and timestamps.
> L661: 
> L662: Case state JSON is allowed because it is bounded by a versioned case-type schema
> L663: and represents cross-domain operational state. Canonical customer, invoice,
> L664: order, product, and other domain data remains in typed tables.
> L665: 
> L666: ### 9.2 Case projection
> L667: 
> L668: `cases` contains the current operational projection:
> L669: 
> L670: - `id uuid`, primary/foreign key to `objects`;
> L671: - `tenant_id`, `case_type_id`, `object_type_id`;
> L672: - `source_type`, `source_id`;
> L673: - `status`;
> L674: - optional `current_stage`;
> L675: - `current_goal`;
> L676: - optional `process_id`, `process_version`;
> L677: - `priority`;
> L678: - `current_state_version`;
> L679: - `next_event_sequence`;
> L680: - `current_stream_hash`;
> L681: - `opened_at`, `completed_at`;
> L682: - `final_outcome`;
> L683: - SDK-compatible `error` and structured `error_details`;
> L684: - bounded metadata;
> L685: - mutable-row `version` and timestamps.
> L686: 
> L687: Unique source key: `(tenant_id, source_type, source_id)`.
> L688: 
> L689: The `objects` row is authoritative for organization/workspace scope. The active
> L690: `case_participants` row with role `owner` is authoritative for ownership.
> L691: Convenience views may expose `organization_id`, `workspace_id`, and
> L692: `owner_principal_id` on a case response, but no independently writable duplicate
> L693: exists in `cases`.
> L694: 
> L695: ### 9.3 Lifecycle
> L696: 
> L697: ```mermaid
> L698: stateDiagram-v2
> L699:     [*] --> pending
> L700:     pending --> processing
> L701:     processing --> waiting_for_input
> L702:     processing --> waiting_for_approval
> L703:     processing --> retrying
> L704:     retrying --> processing
> L705:     waiting_for_input --> processing
> L706:     waiting_for_approval --> processing
> L707:     processing --> succeeded
> L708:     processing --> failed
> L709:     pending --> cancelled
> L710:     processing --> cancelled
> L711:     waiting_for_input --> cancelled
> L712:     waiting_for_approval --> cancelled
> L713:     retrying --> cancelled
> L714:     failed --> processing: authorized reopen
> L715:     succeeded --> processing: authorized reopen
> L716: ```
> L717: 
> L718: Rules:
> L719: 
> L720: - a case may have no active work while waiting;
> L721: - retrying one attempt does not require the case to be `retrying`;
> L722: - case-level `retrying` is used only when a versioned case policy pauses or
> L723:   reschedules the overall lifecycle for a recoverable systemic condition;
> L724:   ordinary task/work retries remain below the case;
> L725: - terminal tasks, attempts, or executions never imply a terminal case;
> L726: - completion requires an explicit authorized command and a successful
> L727:   deterministic completion-policy evaluation;
> L728: - reopening records actor, reason, prior outcome, and a new event;
> L729: - cancellation stops new dispatch and requests cancellation of active work but
> L730:   does not erase evidence; non-dispatched actions cancel/expire atomically,
> L731:   while possibly dispatched actions enter reconciliation rather than being
> L732:   falsely cancelled;
> L733: - users interact with the case, not with a permanently assigned agent identity.
> L734: 
> L735: ### 9.4 Participants and authority
> L736: 
> L737: `case_participants` replaces JSON agent assignment:
> L738: 
> L739: - `id`, `tenant_id`, `case_id`, `principal_id`;
> L740: - role: `owner`, `coordinator`, `worker`, `reviewer`, `requester`, `approver`,
> L741:   `observer`, or versioned extension;
> L742: - status and validity interval;
> L743: - role-policy version and bounded constraints;
> L744: - join, leave, and attribution metadata.
> L745: 
> L746: Exactly one non-overlapping active `owner` participant exists for an active
> L747: case. Owner transfer takes the case lock and atomically ends the prior interval,
> L748: creates the new interval, updates events, and preserves history. A case-type
> L749: policy may explicitly permit plural ownership; when it does, the singular owner
> L750: projection is unavailable rather than arbitrarily selecting one.
> L751: 
> L752: A `coordinator` may decompose and assign work; a `worker` may claim compatible
> L753: work and submit evidence. One principal may hold multiple compatible roles.
> L754: Legacy `assignedAgentIds` projects active coordinator and worker agent
> L755: principals.
> L756: 
> L757: `case_role_permissions` maps versioned roles to operations.
> L758: `case_access_grants` adds bounded per-case, field, and artifact permissions.
> L759: 
> L760: The stable core permission keys are:
> L761: 
> L762: - `case.read`, `case.transition`, `case.complete`, `case.reopen`;
> L763: - `participant.manage`;
> L764: - `task.create`, `task.assign`, `task.transition`;
> L765: - `work.create`, `work.claim`, `work.settle`;
> L766: - `evidence.read`, `evidence.link`;
> L767: - `action.prepare`, `action.approve`, `action.reconcile`;
> L768: - `attention.request`, `decision.record`, `handoff.create`;
> L769: - `communication.read`, `communication.send`;
> L770: - `context.compile`.
> L771: 
> L772: Modules may add namespaced keys but cannot redefine core semantics.
> L773: 
> L774: Tenant membership alone is insufficient. Every case command checks active
> L775: membership, case role, explicit grants, capabilities, artifact classification,
> L776: separation-of-duty policy, and—when a worker acts—the current attempt token.
> L777: 
> L778: ### 9.5 State versions
> L779: 
> L780: `case_state_versions` is immutable:
> L781: 
> L782: - `tenant_id`, `case_id`, `version`;
> L783: - schema-validated `state jsonb`;
> L784: - state-schema version;
> L785: - creator principal;
> L786: - cause event ID and case sequence;
> L787: - state hash;
> L788: - timestamp.
> L789: 
> L790: Unique: `(tenant_id, case_id, version)`.
> L791: 
> L792: A state-changing command locks or compare-and-sets the case, inserts the next
> L793: state version, appends the event and stream position, updates the case projection,
> L794: and writes required outbox records in one transaction.
> L795: 
> L796: ### 9.6 Tasks and completion
> L797: 
> L798: A case contains zero or more tasks and may span many agents and systems. Task
> L799: completion contributes evidence to the case completion policy but never closes
> L800: the case automatically.
> L801: 
> L802: Completion policy may require:
> L803: 
> L804: - required tasks and dependency outcomes;
> L805: - approvals and separation-of-duty checks;
> L806: - required artifacts and validations;
> L807: - evaluations meeting thresholds;
> L808: - no unresolved high-severity attention item;
> L809: - every external action terminal or explicitly reconciled;
> L810: - mandatory communications completed;
> L811: - typed domain invariants satisfied.
> L812: 
> L2612: ### 22.4 Business authorization
> L2613: 
> L2614: Tenant equality is necessary but insufficient. Command authorization may include:
> L2615: 
> L2616: - active tenant, principal, and membership;
> L2617: - organization/workspace role;
> L2618: - case participant role and explicit access grant;
> L2619: - object type and relationship policy;
> L2620: - capability and exact tool grant;
> L2621: - artifact classification and purpose;
> L2622: - separation of duty;
> L2623: - policy and state-machine guard;
> L2624: - valid worker origin attempt.
> L2625: 
> L2626: Human, service, and external-signal commands use their own explicit authority.
> L2627: They never fabricate worker tokens.
> L2628: 
> L2629: An agent principal mutating an existing case normally requires a validated
> L2630: current origin attempt. The sole worker exception is the uncommon, explicit,
> L2631: case-scoped `case.out_of_band_write` capability. It requires a purpose, short
> L2632: validity, policy approval, and enhanced audit event; it never bypasses tenant,
> L2633: case role, classification, transition, or separation-of-duty checks. No generic
> L2634: service/agent grant implies this exception.
> L2635: 
> L2636: For a multi-object event, tenant RLS alone is not sufficient. Event queries
> L2637: evaluate event classification and object-link visibility. They return only
> L2638: authorized links and a payload projection safe for the caller; policy may
> L2639: require access to every primary/affected object before revealing the event.
> L2640: Security/audit events use dedicated permissions and are not exposed merely
> L2641: because one linked business object is visible.
> L2642: 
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

## Scope

### In scope

- Implement database command `get_case`.
- The focused validation needed to prove: `get_case` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§§9.2, 22.4, 23.2; §9; §23.2` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `get_case`.
4. Start one database transaction and establish the trusted platform-administrator or tenant/principal/request/correlation/attempt context assigned to this command. Never trust a caller-supplied tenant identifier.
5. Acquire only locks or compare-and-set versions required by the cited lifecycle; validate tenant-preserving identity, capability, policy, state-machine guard, evidence, and current fencing token only where the canonical command requires them.
6. Write every immutable input/decision/version/attempt record, projection change, event/stream position, policy/signal result, and outbox/timer row assigned by the cited source in that same transaction.
7. Map idempotent replay and every rejection to a stable typed result without leaking cross-tenant existence.
8. Add direct database-function tests plus API-boundary integration tests using the least-privileged command role.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] `get_case` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
