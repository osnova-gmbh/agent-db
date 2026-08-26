---
id: B-058
phase: B
stage: 3
executionPhase: B
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - B-030
  - B-080
  - B-081
unlocks:
  - B-059
  - B-075
  - B-111
  - B-API-004
  - B-CMD-014
  - B-CMD-022
  - B-CMD-023
  - B-QA-016
  - B-QA-017
  - B-QA-018
  - C-010
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-058: Implement `park_attempt` semantic transaction with checkpoint reference, wait, continuation template, and events

**Phase:** B — Cases and shared work  
**Track:** B.3 Pinned queue adapter and shared-work protocol  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-080`](b-080-create-the-foundational-wait-conditions-schema-required-for-atomic-park.md), [`B-081`](b-081-create-the-foundational-checkpoints-schema-required-for-atomic-park-and.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-059`](b-059-implement-parked-job-redelivery-as-already-parked.md), [`B-066`](b-066-add-v1-tasks-dependencies-work-attempts-and-queue-claim-heartbeat-park-s.md), [`B-075`](b-075-test-replacement-heartbeat-park-and-settlement-crash-boundaries.md), [`B-077`](b-077-implement-the-first-vertical-path-through-deployment-tenant-organization.md), [`B-API-002`](b-api-002-implement-http-resource-v1-tasks.md), [`B-API-004`](b-api-004-implement-http-resource-v1-queue-items.md), [`B-CMD-011`](b-cmd-011-implement-database-command-assign-task.md), [`B-CMD-012`](b-cmd-012-implement-database-command-accept-task-assignment.md), [`B-CMD-013`](b-cmd-013-implement-database-command-release-task-assignment.md), [`B-CMD-014`](b-cmd-014-implement-database-command-create-work-item.md), [`B-CMD-022`](b-cmd-022-implement-database-command-inspect-dead-letters.md), [`B-CMD-023`](b-cmd-023-implement-database-command-authorize-redrive.md), [`B-CMD-024`](b-cmd-024-implement-database-command-create-schedule.md), [`B-CMD-025`](b-cmd-025-implement-database-command-revise-schedule.md), [`B-CMD-026`](b-cmd-026-implement-database-command-disable-schedule.md), [`B-CMD-027`](b-cmd-027-implement-database-command-create-timer.md), [`B-CMD-028`](b-cmd-028-implement-database-command-cancel-timer.md), [`B-FR-020`](b-fr-020-trace-and-prove-fr-020-park-work-without-retaining-a-worker-or-active-le.md), [`B-QA-016`](b-qa-016-verify-heartbeat-never-revives-a-replaced-attempt.md), [`B-QA-017`](b-qa-017-verify-queue-core-heartbeat-and-settlement-interruption-converges-throug.md), [`B-QA-018`](b-qa-018-verify-crash-between-semantic-park-and-transport-completion-redelivers-a.md), [`C-010`](../phase-c/c-010-prove-parked-waiting-work-retains-no-active-queue-lease-process-model-ca.md)  
**Canonical source:** `§11.6`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement `park_attempt` semantic transaction with checkpoint reference, wait, continuation template, and events. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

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

## Scope

### In scope

- Coordinate and verify: Implement `park_attempt` semantic transaction with checkpoint reference, wait, continuation template, and events.
- The focused validation needed to prove: Semantic park commits before transport completion and leaves no active worker/lease.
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

1. Read `§11.6` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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
- [ ] Stale-token/generation and replacement-worker race.

## Acceptance criteria

- [ ] Semantic park commits before transport completion and leaves no active worker/lease.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`B-CMD-018`](b-cmd-018-implement-database-command-park-attempt.md)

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
