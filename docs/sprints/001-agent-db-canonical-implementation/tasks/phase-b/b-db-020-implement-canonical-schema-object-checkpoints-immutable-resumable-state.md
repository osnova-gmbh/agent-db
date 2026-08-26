---
id: B-DB-020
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
parent: B-081
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-111
resources:
  - migration-sequence:core
  - migration-slot:core/000048
migrationSlot: core/000048
---

# B-DB-020: Implement canonical schema object `checkpoints`: Immutable resumable-state records

**Phase:** B — Cases and shared work  
**Track:** Canonical logical schema: §20.6  
**Kind:** `schema-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-081`](b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§11.6, 12.5; §20.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-081`](b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md)

## Objective

Implement canonical schema object `checkpoints`: Immutable resumable-state records. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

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
> L1282: ### 12.5 Resume
> L1283:
> L1284: Resume:
> L1285:
> L1286: 1. verifies the checkpoint and compatibility;
> L1287: 2. rereads current case, task, object, policy, and action state;
> L1288: 3. rejects or migrates an incompatible resume format;
> L1289: 4. reconciles uncertain actions before dispatch;
> L1290: 5. reconstructs bounded current context;
> L1291: 6. creates a new attempt/execution as required;
> L1292: 7. links the new execution to the checkpoint and prior execution.
> L1293:
> L1294: Resume does not promise identical model output. It promises safe continuation
> L1295: from canonical current truth and recorded evidence.
> L1296:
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

## Scope

### In scope

- Implement canonical schema object `checkpoints`: Immutable resumable-state records.
- The focused validation needed to prove: `checkpoints` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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

1. Read `§§11.6, 12.5; §20.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Add only the schema objects named by this ticket: Implement canonical schema object `checkpoints`: Immutable resumable-state records.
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

- [ ] `checkpoints` exists through a forward-only migration, implements every field, key, relationship, lifecycle, mutability, RLS, grant, and index assigned by the canonical specification, and has focused schema tests.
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
