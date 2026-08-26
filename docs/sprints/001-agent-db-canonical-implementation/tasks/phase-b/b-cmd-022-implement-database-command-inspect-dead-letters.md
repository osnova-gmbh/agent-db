---
id: B-CMD-022
phase: B
stage: 3
executionPhase: B
kind: command-leaf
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
  - B-027
  - B-048
  - B-049
  - B-050
  - B-051
  - B-052
  - B-053
  - B-054
  - B-055
  - B-056
  - B-057
  - B-058
  - B-059
  - B-060
  - B-061
  - B-062
  - B-063
  - B-064
  - B-065
unlocks:
  - B-111
parent: B-066
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-CMD-022: Implement database command `inspect_dead_letters`

**Phase:** B — Cases and shared work  
**Track:** Database command boundary: §23.4  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-082`](../phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md), [`B-027`](b-027-create-object-backed-work-items-with-route-payload-reference-lifecycle-t.md), [`B-048`](b-048-implement-dispatch-work-from-semantic-work-through-dispatch-outbox.md), [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-050`](b-050-implement-pre-attempt-dispositions-for-already-settled-cancelled-dead-an.md), [`B-051`](b-051-implement-quarantine-for-missing-malformed-stale-or-tenant-mismatched-di.md), [`B-052`](b-052-implement-claimant-specific-denial-with-safe-release-or-one-committed-de.md), [`B-053`](b-053-implement-exhausted-attempt-disposition-to-dead-plus-attention.md), [`B-054`](b-054-implement-transient-core-failure-disposition-with-no-attempt-creation.md), [`B-055`](b-055-make-replacement-dispatch-old-job-completion-idempotent-across-every-cra.md), [`B-056`](b-056-implement-heartbeat-attempt-with-transport-touch-followed-by-locked-doma.md), [`B-057`](b-057-implement-queue-core-lease-divergence-detection-and-reconciliation.md), [`B-058`](b-058-implement-park-attempt-semantic-transaction-with-checkpoint-reference-wa.md), [`B-059`](b-059-implement-parked-job-redelivery-as-already-parked.md), [`B-060`](b-060-implement-complete-attempt-and-fail-attempt-semantic-settlement.md), [`B-061`](b-061-implement-settled-job-redelivery-as-already-settled.md), [`B-062`](b-062-implement-cancel-work-with-projection-attempt-dispatch-and-case-policy-b.md), [`B-063`](b-063-implement-dead-letter-inspection-and-attention-creation.md), [`B-064`](b-064-implement-policy-authorized-redrive-using-a-new-semantic-dispatch-and-st.md), [`B-065`](b-065-implement-missing-duplicate-vendor-job-reconciliation-from-semantic-disp.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-066`](b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§24.2; §11; §23.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-066`](b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md)

## Objective

Implement database command `inspect_dead_letters`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1018: ## 11. Tasks, work, queue transport, and attempts
> L1019:
> L1020: ### 11.1 Task
> L1021:
> L1022: A task is a durable objective or obligation inside a case. `tasks` contains:
> L1023:
> L1024: - `id`, registered as a control object;
> L1025: - `tenant_id`, `case_id`;
> L1026: - optional parent task;
> L1027: - `kind`, `title`, `description`;
> L1028: - status: `planned`, `blocked`, `ready`, `in_progress`, `waiting`, `succeeded`,
> L1029: `failed`, `cancelled`;
> L1030: - priority and due time;
> L1031: - input/output contract references;
> L1032: - state-machine version;
> L1033: - mutable-row version and timestamps.
> L1034:
> L1035: `task_assignments` records one or more accountable, responsible, reviewer, or
> L1036: observer assignments to principals, agents, teams, or capability selectors,
> L1037: with validity, assignment event, acceptance, and release. A task may retain a
> L1038: single current accountable assignment in a read view, but `tasks` contains no
> L1039: independently writable assignment duplicate. The assignment rows are
> L1040: authoritative. Exactly one non-overlapping active `accountable` assignment is
> L1041: allowed unless the task-kind contract explicitly declares plural
> L1042: accountability; transfer occurs atomically under the case lock.
> L1043:
> L1044: ### 11.2 Dependencies
> L1045:
> L1046: `task_dependencies` records:
> L1047:
> L1048: - tenant;
> L1049: - task and predecessor task;
> L1050: - dependency type: `success`, `completion`, `artifact`, `approval`, `signal`, or
> L1051: versioned extension;
> L1052: - optional deterministic condition;
> L1053: - creation event and timestamp.
> L1054:
> L1055: Self-dependencies and cross-case dependencies are rejected by default. Adding an
> L1056: edge takes a case-scoped advisory lock and rejects cycles. Cross-case
> L1057: dependencies require an explicit relationship type and deadlock-safe policy.
> L1058:
> L1059: ### 11.3 Work item
> L1060:
> L1061: A work item is one dispatchable unit for a task:
> L1062:
> L1063: - `id`, registered as a control object;
> L1064: - `tenant_id`, `case_id`, `task_id`;
> L1065: - queue/capability route;
> L1066: - kind and bounded payload or artifact reference;
> L1067: - status: `pending`, `available`, `claimed`, `parked`, `succeeded`, `failed`,
> L1068: `dead`, `cancelled`;
> L1069: - priority, availability, expiry, and deadline;
> L1070: - max attempts, current attempt number, current attempt ID;
> L1071: - deduplication and idempotency keys;
> L1072: - required agent/runtime/tool capabilities;
> L1073: - exact state-machine and routing/retry-policy versions;
> L1074: - mutable version and timestamps.
> L1075:
> L1076: The semantic work item survives queue replacement and may produce several
> L1077: attempts.
> L1078:
> L1079: ### 11.4 Queue dispatch
> L1080:
> L1081: `queue_dispatches` maps semantic work to transport:
> L1082:
> L1083: - `id`, tenant, work item;
> L1084: - provider, server-derived internal route, and routing-policy version;
> L1085: - preassigned transport UUID and vendor job ID;
> L1086: - dispatch number;
> L1087: - optional `supersedes_dispatch_id`;
> L1088: - status and provider timestamps;
> L1089: - request hash, reconciliation state, error;
> L1090: - creation event and timestamps.
> L1091:
> L1092: `pg-boss` owns atomic delivery, transport retries, schedules, priority, and dead
> L1093: letters. AgentDb owns semantic attempt limits, business status, fencing, evidence,
> L1094: and reconciliation.
> L1095:
> L1096: `(provider, transport_job_id)` and `(tenant_id, work_item_id, dispatch_no)` are
> L1097: unique. The deterministic transport UUID is persisted with the semantic
> L1098: dispatch and outbox before send, then supplied as the vendor job ID. A duplicate
> L1099: send therefore resolves to the same transport identity.
> L1100:
> L1101: ### 11.5 Work attempt
> L1102:
> L1103: `work_attempts` records one claimed effort:
> L1104:
> L1105: - `id`, registered as a runtime object;
> L1106: - tenant, work item, exact queue dispatch, routing-policy version, attempt number;
> L1107: - claimant principal/agent and agent version;
> L1108: - hashed attempt token and fencing generation;
> L1109: - status: `claimed`, `running`, `parked`, `succeeded`, `failed`, `expired`,
> L1110: `cancelled`;
> L1111: - claim, lease-expiry, heartbeat, start, and finish timestamps;
> L1112: - checkpoint, result, and error references;
> L1113: - settlement idempotency key.
> L1114:
> L1115: Unique: `(tenant_id, work_item_id, attempt_no)`.
> L1116:
> L1117: Claim returns the plaintext token once. AgentDb stores only a secure hash. Every
> L1118: worker-originated mutation revalidates tenant, claimant, active status, current
> L1119: attempt pointer, token, and fencing generation. This includes case/task changes,
> L1120: evidence links, execution writes, waits, handoffs, attention requests, and
> L1121: action preparation—not only heartbeat and settlement.
> L1122:
> L1123: An expired worker may continue running remotely, but it cannot commit through
> L1124: AgentDb. Queue expiration is not remote process termination.
> L1125:
> L1126: ### 11.6 Claim, heartbeat, park, and settlement
> L1127:
> L1128: Claim:
> L1129:
> L1130: 1. The API derives an internal route from authenticated tenant, principal/agent,
> L1131: capability, risk, and routing-policy version. The client cannot select an
> L1132: arbitrary physical queue.
> L1133: 2. `pg-boss` atomically fetches from that authorized route through its public
> L1134: API.
> L1135: 3. The API locks the work item.
> L1136: 4. AgentDb verifies exact dispatch, availability, attempt limits, capabilities, and
> L1137: cancellation.
> L1138: 5. AgentDb creates the attempt, stores the token hash, updates the current
> L1139: pointer, and emits events.
> L1140: 6. The claim response returns work identity, attempt identity, token, lease, and
> L1141: deadline.
> L1142:
> L1143: If the queue backend cannot provide tenant/capability-isolated fetch routes, only
> L1144: a trusted all-tenant broker may fetch. It assigns a fetched job after core
> L1145: authorization and never exposes a foreign job to a tenant worker.
> L1146:
> L1147: If validation rejects a fetched job before attempt creation, the API records a
> L1148: transport disposition without creating a semantic attempt:
> L1149:
> L1150: - already settled, cancelled, dead, or superseded work: idempotently complete
> L1151: the vendor job;
> L1152: - missing, malformed, tenant-mismatched, or stale dispatch identity: persist a
> L1153: quarantine/reconciliation record and attention item, then complete the
> L1154: original job;
> L1155: - claimant-specific capability/availability denial: release or reschedule
> L1156: without consuming a semantic attempt; if the pinned vendor API lacks a safe
> L1157: release operation, first commit one deterministic replacement dispatch and
> L1158: outbox row with `supersedes_dispatch_id` and bounded backoff, then complete the
> L1159: old job;
> L1160: - exhausted semantic attempts: transition work to `dead`, create attention, and
> L1161: complete the vendor job;
> L1162: - transient core/database failure: create no attempt and allow a short bounded
> L1163: transport retry/lease expiry.
> L1164:
> L1165: Every path is keyed by dispatch identity and is safe if interrupted. A
> L1166: deterministic rejection must not loop until vendor dead-letter by accident.
> L1167: Redelivery of a superseded job detects the committed replacement and completes
> L1168: the old job idempotently. A crash cannot occur after old-job completion while
> L1169: the replacement exists only in process memory.
> L1170:
> L1171: Heartbeat:
> L1172:
> L1173: - requires the current token;
> L1174: - validates core state without extending it;
> L1175: - touches the exact transport job and records the provider-observed expiry;
> L1176: - locks and revalidates the same current attempt/fencing generation before
> L1177: extending the domain lease;
> L1178: - never revives an expired or replaced attempt;
> L1179: - is idempotent for the same fencing generation.
> L1180:
> L1181: A transport touch followed by failed core revalidation is safe but may delay
> L1182: redelivery until the bounded transport lease expires. Reconciliation reports and
> L1183: repairs lease divergence.
> L1184:
> L1185: Park:
> L1186:
> L1187: - atomically commits checkpoint/result, parked attempt/work/task projection,
> L1188: durable wait, continuation template/idempotency key, and immutable events;
> L1189: - completes the exact transport job only after that semantic transaction commits;
> L1190: - creates no worker that sleeps for the wait duration.
> L1191:
> L1192: If transport redelivers after the semantic park committed, claim returns
> L1193: `already_parked` and idempotently completes the vendor job without executing
> L1194: work. If transport completion fails, reconciliation retries it; the durable wait
> L1195: remains authoritative.
> L1196:
> L1197: Settlement:
> L1198:
> L1199: - locks work and attempt;
> L1200: - validates the token and current pointer;
> L1201: - records result/error and immutable event;
> L1202: - updates task/work projection;
> L1203: - commits the semantic outcome first;
> L1204: - completes/fails the exact transport job second and records reconciliation;
> L1205: - rejects stale settlement with a structured conflict.
> L1206:
> L1207: If transport redelivers after semantic settlement, claim returns
> L1208: `already_settled` and the API idempotently completes the duplicate vendor job.
> L1209:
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

## Scope

### In scope

- Implement database command `inspect_dead_letters`.
- The focused validation needed to prove: `inspect_dead_letters` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§24.2; §11; §23.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `inspect_dead_letters`.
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

- [ ] `inspect_dead_letters` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
