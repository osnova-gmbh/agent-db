# AgentDb Database Contracts and Security

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](../agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority.

**Status:** Historical database-boundary input

---

## 1. Security model

AgentDb has three reinforcing boundaries:

1. the HTTP API authenticates identity and authorizes product/domain intent;
2. database roles expose narrowly scoped command/query functions;
3. forced RLS and constraints prevent accidental cross-tenant or invalid state.

RLS does not contain a compromised all-tenant API credential. Runtime roles
therefore receive no broad table DML, no object ownership, no `BYPASSRLS`, and no
membership in privileged roles.

---

## 2. Roles

### 2.1 Ownership and deployment roles

- `agentdb_owner`: owns `core`; `NOLOGIN`.
- `agentdb_migrator`: deployment-only login; may `SET ROLE agentdb_owner`.
- `agentdb_extension_owner`: owns approved extensions; `NOLOGIN`.
- `agentdb_queue_owner`: owns `pgboss`; `NOLOGIN`.
- `agentdb_queue_migrator`: deployment-only pg-boss migrator.
- `agentdb_module_migrator`: deployment service for assigned tenant module
  schemas; cannot become `agentdb_owner`.
- `agentdb_backup`: operations-only backup/restore role.

Migration/owner credentials are absent from API, coordinator, and runtime
containers.

### 2.2 Runtime roles

- `agentdb_api`: execute public core/module command and query functions.
- `agentdb_coordinator`: execute bounded maintenance functions.
- `agentdb_queue_api`: pg-boss fetch/touch/complete/fail operations used by API.
- `agentdb_queue_coordinator`: pg-boss send/schedule/maintenance operations.
- `agentdb_health`: version and readiness probes.
- optional `agentdb_tenant_reader_<opaque>`: one tenant's approved read views.

### 2.3 Dual-pool rule

API and coordinator use independent connection pools:

```text
API domain pool             agentdb_api
API transport pool          agentdb_queue_api
Coordinator domain pool     agentdb_coordinator
Coordinator transport pool  agentdb_queue_coordinator
```

Core roles cannot read/write `pgboss`. Queue roles cannot read/write `core`.
Code coordinates the two through durable IDs and reconciliation, never through
one privileged connection.

---

## 3. Cluster hardening

Minimum bootstrap:

```sql
REVOKE ALL ON DATABASE agentdb FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;

ALTER DATABASE agentdb SET timezone = 'UTC';
ALTER DATABASE agentdb SET search_path = pg_catalog;

CREATE SCHEMA core AUTHORIZATION agentdb_owner;
REVOKE ALL ON SCHEMA core FROM PUBLIC;

ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE ALL ON SEQUENCES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE agentdb_owner IN SCHEMA core
  REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
```

Security-definer functions:

- are owned by `agentdb_owner`;
- declare `SET search_path = pg_catalog, core`;
- schema-qualify every object;
- validate all dynamic identifiers with an allowlist;
- quote identifiers with `format('%I', value)`;
- revoke execution from `PUBLIC`;
- expose the smallest practical result shape.

---

## 4. Transaction request context

### 4.1 `core.begin_request`

Every API transaction begins with:

```sql
core.begin_request(
  p_tenant_id uuid,
  p_principal_id uuid,
  p_correlation_id text,
  p_request_id text,
  p_origin_attempt_id uuid default null,
  p_origin_attempt_token text default null
) returns void
```

The function:

1. verifies tenant and principal are active and related;
2. verifies `session_user` is an allowlisted API/coordinator role;
3. when an origin attempt is supplied:
   - hashes and compares the token;
   - verifies tenant and claimant;
   - verifies attempt state is `claimed`, `running`, or `waiting`;
   - verifies `work_items.current_attempt_id = work_attempts.id`;
4. sets transaction-local values:
   - `agentdb.tenant_id`;
   - `agentdb.principal_id`;
   - `agentdb.correlation_id`;
   - `agentdb.request_id`;
   - `agentdb.origin_attempt_id`;
5. never stores the plaintext token in a GUC or log.

The function must run inside the caller's explicit transaction.

### 4.2 Context helpers

```text
core.current_tenant_id() returns uuid
core.require_tenant_id() returns uuid
core.current_principal_id() returns uuid
core.current_correlation_id() returns text
core.current_origin_attempt_id() returns uuid
core.is_coordinator_session() returns boolean
```

Missing required context fails closed.

### 4.3 Direct tenant reader context

If direct read-only SQL is enabled,
`core.current_tenant_id()` resolves `session_user` through a protected
`tenant_direct_access_roles` mapping before considering any GUC. Direct-reader
roles cannot spoof another tenant by setting session variables.

---

## 5. Authorization contract

### 5.1 `core.authorize_case_operation`

```sql
core.authorize_case_operation(
  p_case_id uuid,
  p_permission text,
  p_subject_artifact_id uuid default null
) returns void
```

The function evaluates:

- active principal;
- active case and matching tenant;
- participant role;
- versioned `case_role_permissions`;
- explicit `case_access_grants`;
- capability/tool grant;
- artifact visibility/classification;
- separation-of-duty policy;
- current origin attempt for agent principals.

An agent principal cannot mutate a case outside its current attempt unless a
specific `case.out_of_band_write` grant is present. Human/service principals do
not receive fabricated worker tokens.

### 5.2 Required permissions

Initial keys include:

```text
case.read
case.create
case.transition
case.complete
case.reopen
case.participant.manage
case.intake.accept
case.intake.resolve
case.intake.reattach
task.create
task.transition
work.enqueue
work.claim
evidence.link
attention.request
decision.record
action.prepare
action.approve
action.reconcile
signal.ingest
module.invoke.<capability>
case.out_of_band_write
```

Authorization failure returns a stable error code without disclosing whether an
inaccessible resource exists.

---

## 6. RLS contract

Every tenant-scoped core table:

1. has direct `tenant_id NOT NULL`;
2. enables and forces RLS;
3. has both `USING` and `WITH CHECK`;
4. receives no runtime direct DML grant;
5. validates parent/child tenant equality.

Template:

```sql
ALTER TABLE core.cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.cases FORCE ROW LEVEL SECURITY;

CREATE POLICY cases_tenant_isolation
ON core.cases
USING (
  tenant_id = core.current_tenant_id()
  OR core.is_coordinator_session()
)
WITH CHECK (
  tenant_id = core.current_tenant_id()
  OR core.is_coordinator_session()
);
```

The coordinator branch does not imply table access; coordinator roles only
execute owned maintenance functions.

List/search functions must apply case authorization, not merely `tenant_id`.
Artifact queries also apply classification and link visibility.

---

## 7. Public command functions

All commands:

- are `SECURITY DEFINER`;
- derive tenant and principal from request context;
- reject caller-supplied identity when it conflicts with context;
- accept expected aggregate versions on mutable transitions;
- allocate events and projections in one transaction;
- return committed versions;
- write audit entries for security-sensitive operations;
- enqueue work through the transactional outbox.

### 7.1 Identity and product

`register_tenant`

- local bootstrap only or lifecycle-sync service;
- creates opaque schema name in `provisioning`;
- does not mark active until tenant baseline succeeds.

`sync_tenant_lifecycle`

- accepts monotonic source revision;
- ignores old revisions;
- applies tombstones;
- never resurrects deleted identity.

`register_principal`

- idempotent by `(tenant, kind, external_ref)`;
- cannot reactivate a tombstoned principal without explicit override.

`publish_agent_version`

- validates manifest and digest;
- publication freezes the row.

`install_agent`

- creates agent principal plus tenant installation;
- validates version compatibility and entitlement.

`create_agent_deployment`

- validates endpoint type and configuration schema;
- never embeds raw secret values.

### 7.2 Cases

`accept_case_intake`

- persists inbox message, raw payload artifact, normalized source identity, and
  intake record before routing;
- is idempotent by `(tenant, source, external_event_id)`;
- does not create a case implicitly.

`propose_case_resolution`

- records deterministic, agentic, or human candidate with resolver version,
  score, reason codes, and evidence;
- cannot attach below the active policy threshold.

`resolve_case_intake`

- records decision to attach to an existing case, create a new case, leave
  unresolved, or reject;
- creates/attaches case events and source artifact atomically;
- requires stronger authorization when overriding deterministic resolution.

`reattach_case_intake`

- preserves original attachment/decision;
- records actor, reason, prior/new case, and compensating projection changes;
- re-evaluates work/actions derived from the misrouted intake.

`create_case`

- authorizes case type and creation capability;
- checks natural-key/idempotency conflicts;
- writes case, state version 0, `case.created`, participants, and optional
  initial tasks atomically.

`transition_case`

- requires expected `cases.version`;
- validates transition and completion policy;
- applies state patch against case-type schema;
- writes new state version and case event;
- validates path-level fact provenance and precedence;
- records declared/detected/inferred/imported facts with evidence and
  supersession chain;
- rejects an inferred patch that silently replaces an active declared fact;
- returns structured conflict with current version.

`evaluate_case_completion`

- evaluates the case-type policy deterministically;
- returns `complete`, `incomplete`, `blocked`, or `invalid` plus reasons;
- does not mutate unless explicitly requested by a completion command.

`complete_case`

- requires completion policy `complete`;
- rejects unresolved blocking attention or ambiguous actions unless policy
  explicitly allows them;
- writes terminal state/event.

`reopen_case`

- requires terminal case, expected version, reason, and authorization;
- creates a new state version and `case.reopened` event.

`add_case_participant` / `remove_case_participant`

- enforce role constraints and separation of duty;
- preserve participant history through status/left timestamp.

`get_case` / `list_cases` / `get_case_timeline`

- apply case-level authorization and artifact classification;
- do not reveal inaccessible IDs through counts or pagination.

### 7.3 Tasks

`create_task`

- locks the case;
- validates parent task and assignment target;
- creates dependencies and event atomically.

`add_task_dependency`

- uses a case-scoped advisory lock;
- rejects cross-case edges and cycles.

`transition_task`

- requires expected task version;
- checks dependency and output-contract conditions;
- never completes the case implicitly.

### 7.4 Work

`enqueue_work`

- creates semantic work, queue dispatch generation, preassigned transport job
  ID, and outbox message in one transaction;
- enforces active dedupe;
- evaluates applicable budget ceilings and reservations; hard-stop policy rejects
  dispatch, while approval policy creates blocking budget attention/wait and
  leaves work undispatched;
- maps logical routing to an internal queue later at the API boundary.

`begin_work_attempt`

- accepts work item and transport job identity;
- derives claimant from principal context;
- verifies work is claimable and dispatch current;
- increments attempt number;
- generates a random opaque token and stores only its hash;
- sets `work_items.current_attempt_id`;
- returns `{attemptId, attemptNo, token, disposition}`.

`heartbeat_work_attempt`

- requires current attempt/token;
- updates semantic lease after transport touch succeeds;
- rechecks current-attempt pointer before returning.

`park_work_attempt`

- requires current attempt/token and a durable wait condition;
- ends current transport claim;
- sets semantic work `parked`;
- returns SDK `parked`;
- creates no active lease while waiting.

`settle_work_attempt`

- requires current attempt/token;
- accepts success/failure/cancel result;
- is idempotent for identical repeated settlement;
- rejects conflicting repeated settlement;
- writes events, projections, and continuation outbox atomically.

`cancel_work_item`

- prevents new dispatch;
- does not claim to terminate an already executing external process;
- makes later stale writes fail through fencing.

### 7.5 Runs and executions

`submit_query`

- validates installation, entitlement, input, and idempotency;
- creates run, optional case/task, work item, dispatch, and outbox;
- returns a durable run handle immediately.

`cancel_run`

- records cancellation request/version;
- cancels pending work;
- causes active workers to receive cancellation on heartbeat;
- does not erase evidence.

`start_execution`

- requires current work attempt;
- pins agent/policy/context versions;
- writes first execution event.

`append_execution_event`

- requires current attempt;
- allocates execution sequence;
- hashes payload;
- may attribute multiple affected objects.

`record_execution_step`

- requires current attempt and unique step order;
- large output is an artifact link, not unbounded JSONB.

`complete_execution`

- closes one bounded execution;
- settles neither work nor case implicitly.

`record_spend_entry`

- requires current execution/attempt or authorized provider reconciliation;
- idempotently records provider usage reference;
- writes append-only quantity/cost attribution;
- commits in the same transaction as the execution/tool/action event that
  accepts the incurred usage whenever the provider reports usage synchronously;
- enforces budget policy before additional reservable work is dispatched;
- corrects mistakes with compensating entries.

`get_run` / `get_run_events` / `get_run_result`

- provide async polling/streaming contract with stable event cursors.

### 7.6 Context and evidence

`register_artifact`

- completes an authorized upload reservation;
- validates size/hash/media type;
- records immutable metadata and provenance.

`link_artifact`

- requires current attempt for worker-originated evidence;
- authorizes target case/task/action and classification;
- never changes artifact body.

`create_context_manifest`

- records selected immutable item versions and selection policy;
- validates access to every item.

`record_compiled_context`

- records compiler/tokenizer/version/hash and artifact;
- never replaces the manifest.

### 7.7 Waits and signals

`create_wait_condition`

- requires active case/task;
- parks or completes active work in the same transaction when requested;
- creates timer/outbox materialization for time waits.

`ingest_signal`

- inbox-deduplicates by external ID;
- records normalizer/version, fingerprint, deterministic facts, and evidence;
- records signal and case event;
- satisfies matching waits;
- creates exactly one continuation work generation per satisfied wait.

### 7.8 Attention, decision, and handoff

`request_attention`

- validates response schema and target;
- blocking attention creates/links a durable wait.

`record_decision`

- append-only;
- validates decision actor and separation of duty;
- resolves attention and may satisfy a wait atomically.

`create_handoff` / `accept_handoff` / `complete_handoff`

- records summary, evidence, open questions, acceptance, and outputs;
- never transfers hidden database authority to a supervisor.

### 7.9 Safe actions

`prepare_action`

- requires current work attempt;
- derives risk/approval from pinned tool/grant/policy;
- canonicalizes and hashes input;
- enforces semantic idempotency key;
- records `proposed` or policy-auto-approved action.

`approve_action`

- checks approver role and separation of duty;
- links decision/evidence;
- rejects changed policy/input.

`begin_action_attempt`

- requires approved action and current work attempt;
- creates `dispatching` attempt, deadline, one-time token, and provider
  idempotency key before external invocation.

`settle_action_attempt`

- validates action-attempt token and originating work attempt where applicable;
- writes `succeeded`, `failed`, or `unknown`;
- identical repeat is idempotent; conflicting repeat is rejected.

`begin_action_reconciliation`

- only for `unknown` or `reconciliation_required`;
- creates a separate reconciliation attempt;
- never blindly redispatches the original effect.

### 7.10 Module commands

`install_module`

- validates approved module/version/signature;
- sets installation `installing`;
- dispatches module migration under module-migrator identity;
- marks active only after verification.

`invoke_module_command`

- resolves installation and capability by ID, not raw schema/function string;
- checks input schema and policy;
- invokes only registered, prefixed function;
- wraps module output with correlation/audit metadata.

`query_module`

- applies the same resolution and authorization rules;
- cannot expose unregistered tables.

---

## 8. Coordinator-only functions

All use bounded batches, `FOR UPDATE SKIP LOCKED` where appropriate, statement
timeouts, claim tokens, and audit/metrics.

```text
claim_outbox_batch(limit, worker_id)
mark_outbox_published(message_id, claim_token, transport_ref)
mark_outbox_failed(message_id, claim_token, error, retry_at)
claim_due_waits(limit, worker_id)
materialize_due_wait(wait_id, claim_token)
expire_stale_attempts(limit, worker_id)
claim_stale_action_attempts(limit, worker_id)
mark_action_attempt_ambiguous(action_attempt_id, claim_token)
reconcile_queue_dispatch(dispatch_id, claim_token, observation)
claim_retention_batch(policy, limit, worker_id)
purge_retention_resource(resource_id, claim_token)
rebuild_case_projection(case_id, expected_event_sequence)
record_coordinator_heartbeat(instance_id, version)
```

An expired outbox/maintenance claimant cannot acknowledge work.

---

## 9. Trigger and constraint policy

### 9.1 Immutability

Runtime update/delete is rejected for:

- case events;
- case state versions;
- execution events;
- decisions;
- evaluations;
- spend entries;
- audit events;
- published agent/tool/policy/module versions;
- artifact content identity.

Retention deletion is possible only through an owned policy function.

### 9.2 Tenant consistency

Child-row triggers or constraints verify:

```text
task.tenant_id = case.tenant_id
work_item.tenant_id = task/case.tenant_id
work_attempt.tenant_id = work_item.tenant_id
execution.tenant_id = run/work_attempt.tenant_id
action.tenant_id = case/work_attempt.tenant_id
artifact_link.tenant_id = all referenced parent tenant_ids
```

### 9.3 Version/timestamp

Owned commands update `updated_at` and increment `version`. Direct attempts to
skip expected-version checks are impossible because runtime roles lack table
DML.

### 9.4 Terminal-state protection

Terminal case, task, work, run, and action transitions occur only through
approved command functions. A generic update cannot reopen or rewrite terminal
history.

### 9.5 Event integrity

Event commands:

- lock aggregate or use aggregate advisory lock;
- allocate monotonically increasing sequence;
- set recorded timestamp;
- compute canonical payload hash;
- verify correlation/causation references;
- update projection in the same transaction.

---

## 10. Queue transaction protocols

### 10.1 Dispatch

Canonical transaction:

1. create/update semantic work;
2. create queue dispatch with caller-supplied pg-boss job UUID;
3. create outbox message.

Coordinator:

1. claims outbox with token;
2. calls pg-boss send using preassigned UUID;
3. marks publication with token.

If it crashes between send and acknowledgement, recovery looks up the
preassigned job ID and converges without creating another semantic generation.

### 10.2 Claim

1. API resolves authorized internal queues from tenant/installation/capability.
2. Queue pool fetches one pg-boss job.
3. Core pool begins semantic work attempt.
4. If semantic claim rejects, API completes/cancels stale transport as protocol
   dictates and does not return it to worker.
5. Worker receives work plus opaque token.

### 10.3 Heartbeat race

1. validate semantic attempt;
2. touch transport job;
3. update semantic lease;
4. recheck current-attempt pointer;
5. if lost race, return conflict and request cooperative cancellation.

Transport heartbeat cannot resurrect a semantically stale worker.

### 10.4 Completion

1. worker settles semantic attempt through core command;
2. API completes/fails transport through queue pool;
3. if transport settlement fails, reconciliation observes terminal semantic
   work and settles transport later;
4. transport state never reverses semantic success.

---

## 11. Tenant module migration contract

Before execution, a parser/validator rejects module SQL that:

- targets `core`, `pgboss`, `public`, or another tenant schema;
- creates any object without `{module_id}__` prefix;
- alters/drops objects outside that prefix;
- grants privileges on protected objects;
- introduces unvalidated dynamic identifiers;
- attempts owner or role changes.

Execution:

1. resolves tenant schema and prefix from protected rows;
2. obtains advisory lock for `(tenant_id, module_id)`;
3. sets a restricted search path;
4. runs expand/backfill/contract steps;
5. records checksums and result;
6. audits created/altered/dropped objects through an event trigger;
7. grants API execution only on registered module functions;
8. marks installation active only after object verification.

Initial allowlisted core foreign keys:

- `core.cases(id)`;
- `core.artifacts(id)`;
- `core.principals(id)`.

No cascade delete originates from core. Additional references require an ADR.

---

## 12. Extensions and secrets

Baseline extensions:

- `pgcrypto`: required;
- `citext`: required;
- `pg_trgm`: recommended for bounded text search;
- `btree_gist`: optional when exclusion constraints require it;
- `pg_stat_statements`: operations profile;
- `pgaudit`: hosted regulated profile;
- `vector`: optional module capability, not a core operational dependency.

Secret rules:

- API keys are random high-entropy values; only salted hashes are stored.
- Provider secrets use envelope encryption or external KMS handles.
- Logs and audit metadata redact credential bodies.
- Secret rotation creates versioned references and revokes old use.
- No seed contains live credentials or private signing keys.

---

## 13. Release-blocking security verification

1. API/coordinator roles are not superuser and lack `BYPASSRLS`.
2. Missing tenant context fails closed.
3. Forged tenant IDs in payloads are ignored/rejected.
4. Cross-tenant read/write is denied for every core table and query function.
5. Direct tenant readers cannot spoof GUC tenant.
6. Same-tenant principals with different case roles receive different results.
7. List/search does not leak inaccessible case metadata.
8. Artifact classification is enforced.
9. Runtime roles cannot update/delete append-only facts.
10. Stale work-attempt token cannot heartbeat, settle, transition case/task,
    link evidence, prepare actions, or append execution events.
11. Idempotency-key reuse with a different body conflicts.
12. Security-definer functions resist search-path shadowing.
13. `public` is not writable by `PUBLIC`.
14. Queue roles cannot read core and core roles cannot read pg-boss.
15. Outbox and maintenance acknowledgements reject stale claim tokens.
16. Crash boundaries converge without duplicate semantic work.
17. Owner/migrator credentials are absent from runtime containers.
18. No provider call is possible before durable action attempt.
19. Module migration cannot alter core or another module's objects.
20. Two modules using logical name `process_models` create distinct objects.
