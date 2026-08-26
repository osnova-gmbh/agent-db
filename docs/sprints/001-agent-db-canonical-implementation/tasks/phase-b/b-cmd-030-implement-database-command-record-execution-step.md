---
id: B-CMD-030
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
  - B-030
  - B-031
  - B-033
  - B-034
  - B-035
  - B-036
unlocks:
  - B-111
parent: B-037
parentScheduling: informational
requiredLeaves: []
gateMemberships:
  - B-111
resources: []
migrationSlot: null
---

# B-CMD-030: Implement database command `record_execution_step`

**Phase:** B — Cases and shared work  
**Track:** Database command boundary: §23.5  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`B-030`](b-030-implement-a-reusable-current-attempt-fencing-validator-for-every-worker.md), [`B-031`](b-031-create-object-backed-executions-with-exact-agent-runtime-model-policy-mo.md), [`B-033`](b-033-create-ordered-execution-steps.md), [`B-034`](b-034-create-normalized-model-calls-with-immutable-lifecycle-evidence-and-safe.md), [`B-035`](b-035-create-normalized-tool-calls-with-exact-tool-version-grant-and-artifact.md), [`B-036`](b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md)
**requiredLeaves:** []
**gateMemberships:** ["B-111"]
**Unlocks:** [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§23.5; §12`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`B-037`](b-037-implement-start-step-model-call-tool-call-and-finish-execution-commands.md)

## Objective

Implement database command `record_execution_step`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1210: ## 12. Executions, sessions, steps, and checkpoints
> L1211:
> L1212: ### 12.1 Execution
> L1213:
> L1214: An execution is one agent-loop run, never the case itself. `executions` contains:
> L1215:
> L1216: - `id`, registered as a runtime object;
> L1217: - tenant, case, optional task and work attempt;
> L1218: - agent and immutable agent version;
> L1219: - optional parent execution and session;
> L1220: - mode: `execution` or `schema_planning`, plus the exact authorizing capability
> L1221: grant;
> L1222: - trigger and SDK-compatible status;
> L1223: - exact runtime/model/policy, module, semantic-catalog, and tenant-schema release
> L1224: digests;
> L1225: - context manifest and compiled snapshot;
> L1226: - `next_event_sequence` and `current_stream_hash`;
> L1227: - input/output summaries;
> L1228: - start, finish, usage, outcome, and error projection;
> L1229: - mutable version and timestamps.
> L1230:
> L1231: An attempt may have multiple executions after a controlled resume, and an
> L1232: execution may perform multiple model or tool calls. The linkage must remain
> L1233: explicit.
> L1234:
> L1235: ### 12.2 Session
> L1236:
> L1237: A session provides conversational or model continuity. It may relate to a case
> L1238: and many executions, but:
> L1239:
> L1240: - it is not authoritative case state;
> L1241: - deletion or truncation cannot delete case truth;
> L1242: - a case may continue with a new session;
> L1243: - access follows case and artifact policy.
> L1244:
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
> L1259: ### 12.4 Checkpoints
> L1260:
> L1261: `checkpoints` contains:
> L1262:
> L1263: - tenant, execution, attempt;
> L1264: - monotonically increasing checkpoint number;
> L1265: - case/task/work/attempt identity;
> L1266: - agent, code, model, tool, policy, module, catalog, and tenant-schema
> L1267: compatibility requirements;
> L1268: - execution mode and authorizing grant;
> L1269: - deterministic resume cursor;
> L1270: - state artifact and hash;
> L1271: - completed action IDs;
> L1272: - pending action and wait IDs;
> L1273: - context manifest;
> L1274: - resume-format version;
> L1275: - timestamp.
> L1276:
> L1277: A checkpoint supports future execution. It is not a command to replay previous
> L1278: effects and does not preserve a Python stack or open database transaction.
> L1279: Resume cannot change execution mode; a mode change starts a new execution with
> L1280: a newly authorized grant.
> L1281:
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
> L2774: ### 23.5 Execution and context
> L2775:
> L2776: - `start_execution`, `record_execution_step`, `finish_execution`;
> L2777: - `record_model_call`, `record_tool_call`;
> L2778: - `create_checkpoint`;
> L2779: - `create_context_manifest`, `record_compiled_context`;
> L2780: - authorized artifact/context queries.
> L2781:

## Scope

### In scope

- Implement database command `record_execution_step`.
- The focused validation needed to prove: `record_execution_step` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§23.5; §12` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `record_execution_step`.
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

- [ ] `record_execution_step` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
