# Parallel implementation assignments

Implementation authorized by the user's subsequent build request and explicit
framework decisions. Read the frozen implementation record at the start of
[CONTEXT.md](CONTEXT.md); it supersedes historical planning-only wording.
Use the allocated isolated checkouts and migration ranges. No live invoice
policies are activated. The coordinator owns final integration and validation.

## Task 1 — AgentDB policy catalogue and authoritative action gate

Read [CONTEXT.md](CONTEXT.md), then this Task 1 section. Follow only Task 1;
request cross-owner changes from the coordinator rather than editing their files.

**Outcome and scope:** AgentDB selects the complete global/agent/verified-user
policy set and prevents authorization/reservation of a protected operation until
all applicable requirements are met. Keep catalogue, selection, evidence mapping
and the authoritative gate together because their correctness is interdependent.
Type: future code, database migrations, contracts and immutable module artifacts;
registered JEV criteria are separately versioned classifier content.

**Owned areas:**

- New additive migrations extending `core.policies`, immutable versions,
  bindings, coverage/evaluation records and protected-operation reservations.
  Read migrations 149, 176 and 201; never edit historical migration files.
- New focused policy types/schemas under `packages/contracts/src/`, policy
  command/query modules under `packages/database/src/commands/`, and dedicated
  policy route modules under `services/api/src/`. New filenames are proposals;
  reserve them with the coordinator before editing.
- `modules/cogit-runtime-policy/`: a new immutable contract/module version and
  tests, preserving historical artifacts and their exact digests.
- A focused AgentDB-owned evaluation worker/adapter if the selected evaluator
  needs it, plus policy-specific tests such as
  `tests/workspace/runtime-policy.postgres.test.ts` and new scope/coverage tests.

Do not edit wait/timer/resume/human-decision SQL functions or Task 2's files.
Consume existing review APIs; request required extensions from Task 2. Do not edit
SDK/Runtime/library files or coordinator-owned registration/generated outputs.

**Concrete work:**

1. Resolve organization, stable agent and represented user/delegation from trusted
   records and the authenticated execution. Match semantic business actions and
   targets, not agent-selected tool names or manifest opt-ins. New agents and
   generated children inherit matching global requirements automatically.
2. Extend the existing catalogue with the selected scope and timing semantics,
   authorized publication, tenant constraints and immutable history. Narrower
   bindings can add restrictions but cannot relax global checks or deadlines.
3. Version complete-set coverage: commit the entire selected policy set and each
   required evaluation. Missing coverage, unknown identity, evaluator failure or
   omitted receipts must hold the action. Explicit trusted no-rule applicability
   must remain distinguishable from resolution failure. Replace the module's
   exactly-one-reference assumption through a new contract, not a relaxed count.
4. Implement only the selected deterministic rules. Keep amount/currency precise.
   Accept JEV results only from the trusted Task 3 adapter through the agreed
   producer contract; validate model, question/criteria, evidence and observation
   time. Map classifications/uncertainty deterministically to policy requirements.
   Do not accept the acting agent's verdict or call a model from a SQL transaction.
5. Aggregate all required reviews and use Task 2's durable requirement/review
   lifecycle. Bind clearance to exact actor/delegation, action, target/input,
   operation key, policy set and evidence versions. Expiry, rejection and review
   completion must not override a hard denial. Handle publication and emergency
   revocation according to the coordinator's selected effective-time contract.
6. Evaluate outside transactions when necessary, then atomically revalidate
   relevant facts/history/policy revisions, record the authoritative decision,
   consume applicable clearance and reserve the business operation. Same-key
   payload changes conflict; retries retain stable business identity. Duplicate
   protection spans cases/agents/channels, not only an attempt or file hash.
   Unknown external outcomes remain unresolved until reconciled.
7. Expose the frozen server contract and least-privilege service verification to
   Task 3. If an expression engine is selected, validate source/schema at policy
   publication and bound execution. For Dogwood, use authoritative persistent
   history/replay and the agreed timestamp/window contract. It cannot replace
   AgentDB's scheduler or the operation reservation. Without selection, leave
   engine adoption as a decision; do not silently install a candidate.

**Handoffs and dependencies:** Start after the coordinator freezes business
semantics, wire schemas, examples, lock order and migration numbers. Work against
a fake trusted-classifier transport and Task 2's agreed existing/extended review
interface until integration. Give Task 3 canonical examples for allow, deny,
review, unavailable, no-applicable-rule and stale-clearance rejection. Submit
export/dispatch/OpenAPI, generated-client, artifact and release requirements to
the coordinator; do not independently change shared registration or lockfiles.

**Completion and focused validation:**

- Real PostgreSQL proves cumulative global+agent+user selection, tenant isolation,
  verified delegation, automatic global coverage for a newly registered agent,
  and rejection of attempted local weakening or worker publication/binding edits.
- A missing policy reference cannot pass complete-set validation. Absent facts,
  unknown classifier results, evaluator timeouts and unavailable authority never
  become permission. Validate the exact no-rule result separately.
- Exact-review tests cover changed amount/payee/user/input/policy, expiry,
  unauthorized reviewer, replay and all required reviews. Stale facts/history or
  revocation between evaluation and commit reject the reservation.
- Concurrent agents/cases for the same business operation create one reservation;
  changed payload under the key fails; pending/unknown operations survive restart
  and lease expiry. Verify provider uncertainty through the integrated fixture.
- Valid/malformed JEV and temporal fixtures exercise authenticated provenance,
  stale evidence, criteria changes and bounded failure. If an engine is selected,
  restart/replay, missing history and late/tied-event behavior have explicit tests.
- Run affected unit/contract suites, generated-contract verification through the
  coordinator, and focused real-PostgreSQL policy suites. Supply exact commands,
  results and immutable artifact requirements for final `pnpm verify`.

## Task 2 — Durable requirements, automatic continuation and review recovery

Read [CONTEXT.md](CONTEXT.md), then this Task 2 section. Follow only Task 2;
request cross-owner changes from the coordinator rather than editing their files.

**Outcome and scope:** Selected requirements survive waiting and downtime, then
produce one eligible successor or the selected escalation automatically. Preserve
case/task parents, exact checkpoints, lineage, human decisions and worker fencing.
Type: future database/queue/service code and tests, not agent prompt changes.

**Owned areas:**

- New additive migrations for durable requirement/continuation identity,
  eligibility, settlement and lineage. Exclusive ownership of replacements or
  wrappers for `core.queue_release_timer`, `core.cmd_finish_wait`,
  `core.cmd_resume_task`, human-decision wake/park/recovery and successor helpers.
  Read migrations 139/142/188/189/194; do not edit published migrations.
- `packages/database/src/timer-queue.ts` and focused new continuation modules.
  Coordinator composition/registration remains coordinator-owned.
- Human-decision-specific changes, if required, in
  `packages/database/src/commands/human-decisions.ts`,
  `services/api/src/routes-human-decisions.ts`,
  `packages/contracts/src/human-decisions.ts` and
  `packages/contracts/src/schema/human-decision-schemas.ts`.
- Timer/resume/review tests, including `coordinator-timer-worker`,
  `query-wait-resume`, `human-decision`, `managed-decision-recovery` and new
  continuation/restart PostgreSQL suites. Existing names denote their
  `tests/workspace/*.postgres.test.ts` files. Shared restart-test edits require
  coordinator reservation; use dedicated new files by default.

Do not edit Task 1's policy/reservation functions or introduce another scheduler,
workflow store, policy language or financial authorization path.

**Concrete work:**

1. Use existing persisted cases/tasks/waits/timers and fetched pg-boss delivery.
   Distinguish elapsed time, accepted evidence, approved/rejected review and
   cancelled/expired requirements. Only the rule's specified transition satisfies
   it. An overdue requirement retains its breach and selected response.
2. Materialize selected generic wait continuation in the existing transaction
   under the agreed wait/case/task lock order. Use a unique deterministic identity
   based on tenant/wait/continuation purpose, not event lookup alone. Define
   behavior for multiple waits and preserve the specification's lineage rules.
3. Settle the parked predecessor and create one eligible successor, inherited root
   and parents, incremented generation, exact prior execution/checkpoint and new
   dispatch. Bind newly created dispatches and acknowledge timer delivery within
   the existing transaction/recovery fence. Do not retain a worker lease while
   waiting. Terminal/cancelled parents cannot be revived. If the last wait resolves
   before or during worker park, park/recovery must still discover that eligibility;
   an already acknowledged timer cannot leave later-parked work stranded.
4. Unify idempotent behavior across timer delivery, generic wait completion,
   explicit resume and specialized human wake without weakening exact review,
   package-pin/checkpoint or ancestor validation. A valid prior approval blocked
   by another mandatory wait should not require a second client wake when that
   last blocker resolves. Diagnose and retain the observed restart-wake regression.
5. Persist selected future rechecks/escalations and recover overdue records after
   downtime. Continuation carries requirement/evidence identity, not a permanent
   allow. Require a fresh Task 1/Task 3 gate before the next protected effect.
   Coordinate request/settlement contracts without duplicating policy selection.

**Handoffs and dependencies:** Use the coordinator's frozen requirement payload,
terminal-state semantics, continuation identity, lock order and fresh-gate hook.
Provide Task 1 a narrow durable requirement/review interface and Task 3 exact
successor/checkpoint examples. Existing specialized continuation is the starting
point; Task 1's new catalogue implementation is not needed to develop generic
continuation fixtures. Submit shared registration, generated schema/client and
migration sequencing needs to the coordinator.

**Completion and focused validation:**

- Park checkpointed work and assert zero active attempt/lease; stop API and
  coordinator, cross due time, restart, and claim exactly one successor **without
  an explicit client resume or wake call**. Verify root, parents, generation,
  predecessor settlement, checkpoint continuity and rejection of the old worker.
- Race duplicate delivery, concurrent coordinators and explicit resume. Assert
  one continuation identity, one eligible successor and one live dispatch.
- Cover timer-before-park, park-before-timer and concurrent/crashed parking for
  every supported parent shape, rather than only the existing `run_plus_task`
  fixture. Once eligible, work must continue exactly once without another timer.
- Crash around settlement/dispatch binding/acknowledgement and show convergent
  recovery. Restart actual PostgreSQL in a separate case; do not describe only a
  fake-clock advance or API restart as database restart evidence.
- Another mandatory wait blocks continuation. Its resolution resumes work with
  an existing valid approval automatically. Reject expired/rejected/wrong-subject
  decisions, changed package pins/checkpoints, cancelled parents and wrong tenant.
- Due-time boundaries, scheduler downtime and duplicate/late events follow the
  selected semantics. Expiry/cancellation never supplies approval or bypasses a
  required check. A resumed worker's protected action still fails on fresh denial.
- Preserve existing case-completion, explicit-resume, timer and managed-decision
  suites. Supply focused real-PostgreSQL evidence and the unchanged/new contracts
  needed for the coordinator's full gate.

## Task 3 — SDK, Runtime and protected-service enforcement

Read [CONTEXT.md](CONTEXT.md), then this Task 3 section. Follow only Task 3;
request cross-owner changes from the coordinator rather than editing their files.

**Outcome and scope:** Every supported production route reaches authoritative
policy checks and the actual protected service rejects unapproved operations.
Keep SDK transport, Runtime execution and provider/service consumption together;
fixing an optional hook alone does not enforce the requirement. Supply the trusted
JEV adapter as part of this boundary. Type: future code and deployment
configuration; JEV instructions/criteria and explanatory prompt edits, if needed,
are separately reported content changes and never establish permission.

**Owned areas, in isolated sibling repository worktrees:**

- SDK: `src/cogit_agent_sdk/types/policy.py`, `policy_seams.py`, protected
  operation/tool contracts, `loop/tool_execution.py` and focused tests/new modules.
- Runtime: `src/cogit_runtime/policy.py`, `policy_run.py`, `policy_approval.py`,
  `agentdb/runtime_policy.py`, host/worker/cooperative paths, canonical pipeline,
  broker, output/reporting and recovery call sites required for complete coverage.
- Library: relevant code/tests in `packages/cogit-tool-core`, protected provider
  adapters and the selected effect-owning service integration; narrowly scoped
  shell/execution/browser containment configuration required to close bypasses.
- Library JEV reuse: start from
  `packages/cogit-agent-invoice-processor/src/cogit_agent_invoice_processor/intake_policy/jev.py`
  and `jev_worker.py`; place reusable code in an appropriately bounded shared
  package only if needed. Choices/Obsidian are inspected references, not editable
  production dependencies. No live processor or experimental checkout changes.

Own necessary package-local exports and tests; give workspace lockfiles,
cross-task dependency pins, template/cohort changes and release composition to
the coordinator. Do not edit AgentDB server or generated AgentDB client sources.

**Concrete work:**

1. Consume the frozen canonical server schema through strict SDK types. Carry
   trusted scope/delegation and semantic business-operation identity separately
   from tool labels, model arguments and attempt IDs. A client object or agent
   hook is not server-verifiable authority.
2. Require host authority for supported production execution, including static
   agents, empty provider configurations, children, direct SDK embedding,
   CLI/API/canonical/cooperative workers and non-development SQL HTTP paths.
   Explicitly reject any unsupported production path before protected effects.
   Test-only embedding must have no protected credentials or service access.
3. Gate effectful import/preparation/startup before effects, then action/tool
   dispatch, continuation, cache/result/output release and recovery according to
   applicability. Define the minimal trusted bootstrap boundary. Missing,
   malformed, denied or unavailable authority is fatal coordination, not a model
   tool error that can be retried into execution. Keep review suspension explicit.
4. Revalidate exact policy/evidence/review bindings immediately at dispatch. Carry
   Task 1's stable operation key and reservation to the protected service; it
   independently validates/consumes authoritative state. Put financial/admin
   credentials outside agent-readable environments/mounts. Constrain process
   identity, filesystem and egress, or reject broad tools for that workload.
   Direct shell/Python/browser/HTTP and children must not bypass this boundary.
5. Preserve decisions, stable keys and unknown outcomes across durable journal
   replay, successor claims and worker replacement. Recheck current authority
   without manufacturing another financial operation. Reconcile lost responses;
   retain unsupported unkeyed-approval rejection and audit failure/cancellation.
6. Reuse Choices/JEV through a bounded trusted adapter: registered criteria/model,
   immutable input snapshot, strict labels/distribution validation, separate
   confidence, total timeout, cancellation, limits, budgets and isolated service
   credentials. Preserve documented rounding semantics. Authenticate results to
   Task 1; acting-agent content cannot alter criteria or invent success. Use
   deterministic fake transport tests before any separately requested live call.
   Verify pinned artifacts and Python compatibility; no editable experiments.

**Handoffs and dependencies:** Develop against the coordinator-frozen schemas and
fake AgentDB authority/JEV transports; integration awaits Task 1's exact server
artifact and Task 2's continuation contract. Provide package versions/hashes,
entry-point coverage, deployment/service ownership and template/cohort pin needs
to the coordinator. If a protected service lives elsewhere, identify its owner
and required interface change; do not claim coverage from a local wrapper alone.

**Completion and focused validation:**

- Installed-package tests independently count effects across every claimed entry
  point. Missing metadata/empty providers/static agents cannot bypass policy;
  absent or revoked authority stops preparation, handler and protected dispatch.
- Direct SDK, shell/Python/browser/HTTP and child attempts cannot use protected
  credentials or cause unauthorized effects. Verify actual service rejection,
  process/mount/network boundaries and cleanup with disposable credentials.
- Changed amount/payee/user/input/policy, expired/reused review, omitted policy
  coverage, stale cached results and malformed/timeout authority produce zero
  unauthorized effects. Rejections propagate through output/stream/recovery paths.
- Resume after approval/restart carries exact lineage and obtains fresh authority;
  concurrent/lost-response tests retain one business operation, with explicit
  reconciliation of unknown outcomes rather than blind retries.
- JEV fixtures cover model/label mismatch, malformed or rounded probabilities,
  ties/uncertainty, evidence/criteria changes, prompt injection, timeout,
  cancellation and exhausted budget. No routing threshold becomes a business
  default; unknown results hold according to the selected policy.
- Run focused SDK/Runtime/provider/JEV suites and supported install/import checks.
  Supply exact package/artifact and deployment evidence for integration; full
  existing journal/crash-recovery regressions and final cohort checks remain
  required under coordinator ownership. Explain limitations without claiming
  universal control over unrelated local OS activity.
