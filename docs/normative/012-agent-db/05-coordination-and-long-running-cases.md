# AgentDb Coordination and Long-Running Cases

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](../agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority.

**Status:** Historical lifecycle and recovery input

---

## 1. Identity hierarchy and lifetime

```mermaid
flowchart TB
    Case[CaseWeeksToYears]
    Task[TaskHoursToMonths]
    Work[WorkItemSecondsToDays]
    Dispatch[QueueDispatchTransportGeneration]
    Attempt[WorkAttemptSecondsToHours]
    Run[RunOrchestration]
    Execution[ExecutionBoundedAgentLoop]
    Action[ActionExternalEffect]

    Case --> Task
    Task --> Work
    Work --> Dispatch
    Work --> Attempt
    Attempt --> Execution
    Run --> Execution
    Execution --> Action
```

| Object | Meaning | Terminal implication |
|---|---|---|
| Case | Durable business lifecycle | Explicit completion policy only |
| Task | Objective within case | Does not close case by itself |
| Work item | Semantic dispatch intent | May have multiple attempts |
| Queue dispatch | One transport generation | Not a business result |
| Work attempt | Fenced claim on work | One current attempt at most |
| Run | Submitted orchestration/query/fan-out | May contain executions |
| Execution | Bounded agent loop | Reports outcome; does not close case |
| Session/instance | Conversational continuity | Not authoritative business state |
| Action | Intended external effect | Requires independent settlement |

---

## 2. Case lifecycle

```mermaid
stateDiagram-v2
    [*] --> pending
    pending --> processing
    processing --> waiting_for_input
    processing --> waiting_for_approval
    processing --> retrying
    waiting_for_input --> processing
    waiting_for_approval --> processing
    retrying --> processing
    processing --> succeeded
    processing --> failed
    pending --> cancelled
    processing --> cancelled
    waiting_for_input --> cancelled
    waiting_for_approval --> cancelled
    succeeded --> processing: explicitReopen
    failed --> processing: explicitReopen
    cancelled --> processing: explicitReopen
```

Rules:

- `retrying` describes pending semantic work, not an in-place repeated
  execution.
- Waiting states have durable wait conditions and no active worker lease.
- A failed execution may create retry work while the case remains processing.
- Terminal task or run does not imply terminal case.
- Completion requires deterministic evaluation and explicit transition.
- Reopen creates a new case state version and event with actor/reason.
- Cancellation prevents new claims and marks pending work cancelled; it cannot
  prove a currently running external subprocess stopped.
- Evidence is preserved after every terminal transition.

---

## 3. Facts, projections, and concurrency

### 3.1 Case truth

- `case_events` is the ordered fact stream.
- `case_state_versions` contains immutable accepted snapshots.
- `case_state_facts` records path-level origin, confidence, and evidence.
- `cases` is the current query projection.
- tasks, waits, actions, and attention are normalized durable objects.

Projection rebuild must produce the same current state from accepted facts and
documented migration/import events.

State provenance has four distinguishable origins:

- `declared`: explicitly supplied by an authorized human/system;
- `detected`: produced by deterministic parsing/normalization;
- `inferred`: proposed by an agent/model with confidence and evidence;
- `imported`: preserved from a legacy source with known completeness.

Precedence is policy-driven, but an inferred fact cannot silently overwrite a
declared fact. A conflicting proposal is recorded as disputed/new evidence and
requires an authorized transition or decision. Retraction/supersession preserves
the prior fact chain.

### 3.2 Optimistic commands

Every case/task transition carries expected version.

On conflict:

```json
{
  "code": "version_conflict",
  "resourceType": "case",
  "resourceId": "...",
  "expectedVersion": 17,
  "currentVersion": 18,
  "currentEventSequence": 42,
  "retryable": true
}
```

An agent rebases its proposal against current state. It does not overwrite a
competing agent's accepted state.

### 3.3 Event order and causation

- `case_events.sequence` is authoritative within one case.
- `execution_events.sequence` is authoritative within one execution.
- timestamps are informative and may tie or arrive late.
- `correlation_id` groups one logical flow.
- `causation_event_id` links the triggering fact.
- multi-object attribution links one event to tasks, actions, artifacts, and
  other affected identities.
- gaps in sequence allocation after rollback are allowed; reordering is not.

---

## 4. Inbound intake and case resolution

External inputs such as email, NFON calls, Telegram messages, webhooks, and
uploaded documents are accepted before case resolution:

1. inbox-dedupe external event;
2. persist raw payload as artifact and create `case_intake`;
3. normalize deterministic fields and fingerprint;
4. attempt deterministic resolution by explicit source/case references and
   strong natural keys;
5. if unresolved, request agentic candidate ranking;
6. accept a candidate only above policy threshold and with required evidence;
7. otherwise place the intake in an unresolved attention queue;
8. record a human/system decision to attach or create a case;
9. append case/intake events atomically.

Creating a new case is a decision, not a default side effect of low-confidence
routing. The system must not generate a new case for every unmatched message.

Misroute recovery:

- never delete the original attachment decision;
- record reattachment decision with actor/reason;
- remove the intake's effect from old case projections where policy permits;
- attach the same immutable source artifact to the correct case;
- preserve correlation between old and new case events;
- re-evaluate tasks/actions already created from the misrouted input.

Normalizer output includes normalizer identity/version, stable fingerprint,
deterministic facts, and evidence references. Agentic inference remains
distinguishable from deterministic detection.

## 5. Multi-agent coordination

Agents coordinate through durable objects, not hidden chat:

1. case state versions;
2. tasks and dependencies;
3. work items and attempts;
4. events;
5. artifacts and context manifests;
6. handoffs;
7. attention and decisions;
8. waits and signals;
9. actions and action attempts.

A direct agent-to-agent message may be stored as an artifact/event. It cannot be
the sole record of an approval, assignment, accepted output, or external effect.

Decisions may supersede earlier decisions, but never rewrite them. A revision
links `supersedes_decision_id`; `decision_signals` records the normalized signals
that informed or were emitted by each decision.

### 5.1 Participant roles

- owner: accountable for case;
- coordinator: plans/routes work;
- worker: performs a task under a current attempt;
- reviewer: evaluates output;
- approver: authorizes controlled actions;
- observer: read-only case access;
- requester: supplies goal/input and receives outcomes.

Role permissions are versioned by case type/policy. Tenant membership alone is
insufficient.

### 5.2 Assignment modes

A task may be assigned to:

- a specific principal;
- a logical agent installation;
- a capability route;
- a worker pool;
- a human case role.

Resolution from logical assignment to queue is performed by the API from
current grants and routing policy. Internal queue names are not accepted from
untrusted clients.

### 5.3 Handoffs

A handoff records:

- sender and intended receiver/role;
- summary and expected output;
- evidence/artifact references;
- open questions;
- acceptance/rejection;
- completion result and errors.

Supervisors may coordinate and resolve attention, but do not receive hidden
authority to rewrite event or action history.

---

## 6. pg-boss responsibility boundary

### 6.1 Reused transport capabilities

pg-boss owns:

- atomic fetch and transport lock;
- delayed start;
- priority;
- retry/backoff and expiration;
- singleton/deduplication where protocol-appropriate;
- dead-letter routing;
- schedules and transport retention.

### 6.2 AgentDb semantic responsibilities

`core` owns:

- why work exists;
- case/task/run links;
- semantic dedupe and generation;
- attempt number/current pointer;
- claimant and attempt token;
- semantic lease;
- user-visible state/outcome;
- evidence and action links;
- continuation and completion policy.

AgentDb must not implement a second generic polling SQL queue alongside pg-boss.

### 6.3 Queue names

Internal topology:

```text
t.<opaque_tenant>.cap.<route>
t.<opaque_tenant>.agent.<opaque_installation>
agentdb.system.<job_kind>
<queue>.dead
```

SDK `queueName` is a logical route. The API maps it to authorized internal names
based on tenant, principal, installation, and capability. Workers cannot fetch
arbitrary internal queues.

Queue sharding may be added later without changing semantic work IDs or the SDK
contract.

---

## 7. Claim, heartbeat, park, and settlement

### 7.1 Claim

```mermaid
sequenceDiagram
    participant Worker
    participant API
    participant Queue
    participant Core

    Worker->>API: claim routes types lease
    API->>API: authorize and map queues
    API->>Queue: fetch one job
    Queue-->>API: job with work and dispatch ids
    API->>Core: begin_work_attempt
    Core-->>API: attempt id and one-time token
    API-->>Worker: queue item plus token
```

Protocol:

1. Worker identifies itself with agent credential.
2. API derives tenant/installation/capabilities.
3. Queue pool fetches only authorized queues.
4. Core validates dispatch/work and creates current semantic attempt.
5. Token is random, returned once, stored only as hash.
6. Worker starts one bounded execution linked to the attempt.

If the core claim fails after transport fetch, API follows a reconciliation
disposition. It never hands unowned work to the worker.

### 7.2 Heartbeat

1. Validate attempt token and current-attempt pointer.
2. Touch/extend pg-boss transport job.
3. Update semantic heartbeat and lease.
4. Recheck current-attempt pointer.
5. If the attempt lost the race, return `attempt_stale` and request cooperative
   cancellation.

A transport lock is not authority to mutate domain state.

### 7.3 Settlement

- same attempt + same outcome returns prior settlement;
- same attempt + conflicting outcome returns conflict;
- stale attempt returns conflict;
- already-terminal work returns `already_settled`;
- semantic settlement commits before/independently from transport settlement;
- failed transport acknowledgement is reconciled from terminal semantic state.

### 7.4 Park

Parking:

1. validates current attempt;
2. creates/links a durable wait condition;
3. records checkpoint if resumable state exists;
4. ends current semantic attempt;
5. completes current transport claim;
6. sets work `parked`;
7. returns SDK status `parked`.

Continuation is a new work generation and a new attempt. A parked worker does
not hold a multi-day lease.

Legacy SDK queue clients without attempt tokens are single-worker compatibility
only and are rejected in hosted/multi-worker mode.

### 7.5 Expiration and overlapping processes

pg-boss expiration cannot kill an arbitrary subprocess. Therefore:

- expiration creates transport availability for recovery;
- semantic current-attempt pointer moves to a newer attempt;
- every later write from the old process fails fencing;
- irreversible external calls use action idempotency/reconciliation;
- operators can observe overlapping process risk;
- cooperative cancellation is sent, but correctness does not depend on it.

---

## 8. Durable waits

### 8.1 Time waits

`wait_conditions` is canonical. A timer/pg-boss delayed job is only a wakeup
hint.

On wakeup, coordinator:

1. claims the due wait with maintenance token;
2. rechecks status/version/due time;
3. materializes one continuation work generation;
4. records satisfying event;
5. marks wait satisfied;
6. commits outbox atomically.

Duplicate wakeups converge on the same wait generation.

### 8.2 Event waits

Inbound event transaction:

1. insert/dedupe inbox message;
2. normalize the signal and record normalizer, fingerprint, deterministic facts,
   and evidence;
3. insert signal;
4. append case event;
5. select/match active waits;
6. transition satisfied waits;
7. create continuation work/outbox.

Unique `(tenant_id, source, external_event_id)` prevents duplicate external
delivery from creating duplicate continuation.

### 8.3 Human waits

Approval/input wait:

- creates attention item and response schema;
- identifies requested principal/role;
- pauses semantic work;
- records decision append-only;
- satisfies wait only when policy accepts the decision.

Expiry never defaults to approval. Policy may escalate, fail, cancel, or create
new attention.

### 8.4 Dependency waits

Task dependencies become satisfied from canonical task/artifact/decision state.
The coordinator may materialize continuation, but the database command rechecks
all conditions.

---

## 9. Safe external effects

### 9.1 State machine

```mermaid
stateDiagram-v2
    [*] --> proposed
    proposed --> approved
    proposed --> rejected
    approved --> dispatching
    dispatching --> succeeded
    dispatching --> failed
    dispatching --> unknown
    unknown --> reconciliation_required
    reconciliation_required --> succeeded
    reconciliation_required --> failed
    reconciliation_required --> unknown
    reconciliation_required --> compensated
    proposed --> cancelled
    approved --> cancelled
```

### 9.2 Protocol

1. Runtime calls `prepare_action`.
2. AgentDb snapshots tool version, grant, policy, risk, canonical input hash, and
   semantic idempotency key.
3. Required approver records decision.
4. Runtime calls `begin_action_attempt`.
5. AgentDb writes `dispatching`, deadline, and one-time attempt token.
6. Only then may runtime call provider.
7. Runtime settles success/failure/unknown.
8. Missed deadline becomes `unknown`.
9. Reconciliation queries provider state or requests human resolution.

### 9.3 Rules

- a timeout is not proof that the provider did nothing;
- replay never redispatches historical successful/unknown actions;
- provider idempotency keys are stable across safe retries;
- compensation is a new action, not deletion;
- `unknown` cannot become `approved` for blind retry;
- work completion policy may block on any ambiguous action.

---

## 10. Checkpoint and resume

A checkpoint contains:

- current case/task/work/execution identity;
- resume cursor;
- state artifact/hash;
- completed action IDs;
- compatible agent version;
- reason and sequence.

Resume:

1. claims new work attempt;
2. reads current case state, not only old checkpoint;
3. validates checkpoint compatibility;
4. reconciles ambiguous actions before continuing;
5. starts a new execution;
6. records link to prior checkpoint/execution;
7. never repeats recorded external effects solely because model context was
   replayed.

---

## 11. Failure and recovery matrix

| Failure | Required recovery |
|---|---|
| API dies before canonical commit | Retry idempotently; no accepted change |
| Canonical commit succeeds before response | Idempotency record returns prior result |
| Coordinator dies before queue send | Outbox remains claimable |
| Queue send succeeds before outbox ack | Reconcile preassigned job ID; do not duplicate generation |
| Worker dies after transport fetch before semantic claim | API/queue recovery; no attempt accepted |
| Worker dies after semantic claim | Lease expires; new attempt; stale token rejected |
| Old subprocess continues after expiry | Every write fenced; actions reconciled |
| Heartbeat touches queue but loses semantic race | Return conflict and cancel cooperatively |
| Semantic work settles but queue completion fails | Reconciler settles transport from semantic terminal state |
| Duplicate external signal | Inbox/signal uniqueness returns prior result |
| Duplicate timer wakeup | Wait version/generation prevents duplicate work |
| Provider times out | Action becomes unknown; reconcile |
| Poison work exceeds attempts | Dead letter plus attention; case policy decides |
| Tenant suspended | Stop new claims; preserve evidence and active recovery visibility |
| Coordinator maintenance claimant dies | Claim expiry; new token; old token cannot acknowledge |
| Artifact blob upload incomplete | No artifact finalization/link until hash verification |

---

## 12. Completion policy

`evaluate_case_completion` is deterministic and versioned by case type/policy.
It evaluates:

- required task status;
- required artifacts and classifications;
- unresolved blocking attention;
- unresolved waits;
- failed/dead work;
- ambiguous or reconciliation-required actions;
- required approvals and evaluations;
- module-defined conditions through approved read-only capability.

Result:

```text
complete    all mandatory conditions satisfied
incomplete expected progress remains
blocked     human/external condition prevents progress
invalid     contradictory or policy-invalid state
```

Only an authorized explicit transition closes the case. Evaluation alone does
not mutate.

---

## 13. Long-running procurement example

A six-month procurement case demonstrates required behavior:

1. Requester opens case with desired equipment and budget.
2. Coordinator creates specification, supplier, approval, and purchase tasks.
3. Research agent produces supplier evidence; execution ends.
4. Case waits two weeks for human specification approval with no worker lease.
5. Decision satisfies wait and creates supplier-quote work.
6. Three agents submit quotes concurrently as artifacts/events.
7. Reviewer task evaluates quotes and records rubric-versioned evaluation.
8. Financial approval creates blocking attention.
9. Approved purchase action records durable intent before ERP call.
10. ERP times out; action is `unknown`; case cannot complete.
11. Reconciliation finds provider operation ID and marks action succeeded.
12. Delivery wait remains active for months.
13. External delivery signal creates inspection work.
14. Completion policy verifies required artifacts, approvals, and no ambiguous
    actions.
15. Owner explicitly completes case.
16. A later warranty issue explicitly reopens the same case with new tasks.

No agent process, queue lease, session, or model context remains alive for the
full six months.

---

## 14. API additions required for coordination

Beyond the existing kernel map:

```text
POST /v1/cases/{id}/transitions
POST /v1/cases/{id}/reopen
GET  /v1/cases/{id}/timeline
GET  /v1/cases/{id}/completion
POST /v1/case-intakes
POST /v1/case-intakes/{id}/candidates
POST /v1/case-intakes/{id}/resolve
POST /v1/case-intakes/{id}/reattach
POST /v1/cases/{id}/participants
DELETE /v1/cases/{id}/participants/{participantId}
POST /v1/tasks
POST /v1/tasks/{id}/transitions
POST /v1/waits
POST /v1/signals
POST /v1/queue/items/{id}/park
GET  /v1/queue/dead-letter
POST /v1/queue/dead-letter/{id}/redrive
POST /v1/actions/{id}/reconcile
```

Mutating responses return current version and structured conflict details.

---

## 15. Operational invariants and alerts

Alert when:

- more than one nonterminal attempt exists for one work item;
- a terminal work item has an active transport job;
- outbox age exceeds threshold;
- dispatch exists with neither queue job nor pending outbox;
- `dispatching` action exceeds deadline;
- `unknown` action exceeds reconciliation SLA;
- parked work has no active wait;
- satisfied wait has no materialized work generation;
- case projection version differs from latest state version;
- event payload hash verification fails;
- module object violates registered prefix;
- coordinator heartbeat/schema version is stale;
- cross-tenant RLS/security tests fail in release verification.
