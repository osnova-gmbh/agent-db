# AgentDb Canonical Schema

> [!IMPORTANT]
> **Historical implementation/provenance input — superseded.**
> The [AgentDb Canonical Specification](../agent.db%20--%20full%20spec.md) is
> the sole normative semantic authority.

**Status:** Historical schema input

**Physical namespace:** `core` unless stated otherwise

This document defines table responsibilities, minimum columns, identity
relationships, and invariants. Exact DDL is produced during implementation, but
implementation may not weaken these contracts without an accepted ADR.

---

## 1. Conventions

- Internal identifiers are UUIDs. UUIDv7 is preferred for new ordered records.
- Legacy CUID/text identifiers remain in `external_ref` and
  `core.resource_refs`; they are never rewritten in place.
- Timestamps are `timestamptz` in UTC.
- Mutable aggregate roots carry `version bigint`, `created_at`, and
  `updated_at`.
- Statuses use `text` plus `CHECK`, not PostgreSQL enums, to support additive
  rollout.
- Every tenant-scoped row carries direct `tenant_id uuid NOT NULL`, including
  operational child rows used in RLS and indexes.
- Mutable JSONB is for bounded extension/configuration, not for primary identity
  or status.
- Large bodies live in object storage. PostgreSQL stores immutable hash, URI,
  media type, size, policy, and provenance.
- Closure is a state transition, not deletion.
- Evidence rows are append-only unless an owned retention function performs a
  policy-authorized purge and writes an audit event.
- Foreign keys on canonical evidence default to `RESTRICT`, not cascade delete.

---

## 2. Relationship spine

```mermaid
erDiagram
    TENANT ||--o{ PRINCIPAL : contains
    TENANT ||--o{ AGENT_INSTALLATION : installs
    AGENT_DEFINITION ||--o{ AGENT_VERSION : publishes
    AGENT_DEFINITION ||--o{ AGENT_INSTALLATION : installed_as
    CASE_TYPE ||--o{ CASE : classifies
    CASE ||--o{ CASE_PARTICIPANT : has
    CASE ||--o{ TASK : contains
    TASK ||--o{ WORK_ITEM : materializes
    WORK_ITEM ||--o{ QUEUE_DISPATCH : dispatches
    WORK_ITEM ||--o{ WORK_ATTEMPT : attempted_by
    WORK_ATTEMPT ||--o{ EXECUTION : executes
    RUN ||--o{ EXECUTION : contains
    EXECUTION ||--o{ EXECUTION_EVENT : records
    CASE ||--o{ CASE_EVENT : records
    CASE ||--o{ WAIT_CONDITION : waits
    CASE ||--o{ ACTION : authorizes
    ACTION ||--o{ ACTION_ATTEMPT : attempts
    TENANT ||--o{ MODULE_INSTALLATION : enables
```

---

## 3. Platform metadata

### 3.1 `schema_migrations`

Minimum columns:

```text
version integer primary key
name text
sha256 bytea
applied_at timestamptz
applied_by text
```

Migration files are immutable after release. Checksums must match on startup.

### 3.2 `component_versions`

Records the independent versions of:

- AgentDb product;
- core schema;
- API contract;
- pg-boss package/schema;
- tenant baseline;
- installed extension manifest.

Columns: `component`, `version`, `metadata`, `recorded_at`.

### 3.3 `idempotency_records`

```text
id uuid
tenant_id uuid
principal_id uuid
operation text
idempotency_key text
request_hash bytea
response_status smallint
response_body jsonb
resource_type text
resource_id uuid
expires_at timestamptz
created_at timestamptz
unique (tenant_id, principal_id, operation, idempotency_key)
```

Reusing one key with a different request hash returns conflict.

---

## 4. Identity and product

### 4.1 `tenants`

```text
id uuid primary key
external_ref text unique
slug citext unique
display_name text
schema_name name unique
status text
settings jsonb
log_retention_days integer
last_retention_run_at timestamptz
external_source_revision bigint
tombstoned_at timestamptz
version bigint
created_at timestamptz
updated_at timestamptz
```

Status: `provisioning`, `active`, `suspended`, `deleting`, `deleted`.

`schema_name` is AgentDb-generated, opaque, immutable after activation, and
matches `tenant_t_<opaque>`.

### 4.2 `principals`

Represents authenticated actors, not product records alone.

```text
id uuid
tenant_id uuid
kind text                 -- user | agent | service
external_ref text
display_name text
status text               -- active | suspended | revoked
attributes jsonb
external_source_revision bigint
tombstoned_at timestamptz
created_at timestamptz
updated_at timestamptz
unique (tenant_id, kind, external_ref)
```

### 4.3 `user_accounts`

Hosted/local user profile and authentication binding:

```text
id uuid
tenant_id uuid
principal_id uuid unique
email citext
product_role text
status text
identity_provider text
identity_subject text
profile jsonb
credential_ref text nullable
invitation_token_hash bytea nullable
token_expires_at timestamptz nullable
version bigint
created_at timestamptz
updated_at timestamptz
unique (tenant_id, email)
unique (identity_provider, identity_subject)
```

Password/API secrets are not stored in plaintext.

### 4.4 `agent_definitions`

Stable publishable product identity:

```text
id uuid
publisher text
stable_key text
name text
description text
status text              -- draft | published | retired
created_at timestamptz
updated_at timestamptz
unique (publisher, stable_key)
```

### 4.5 `agent_versions`

Immutable after publication:

```text
id uuid
agent_definition_id uuid
version text
code_digest text
runtime_contract_version text
manifest jsonb
manifest_sha256 bytea
model_policy jsonb
published_at timestamptz
retired_at timestamptz nullable
unique (agent_definition_id, version)
```

Historical work always references the exact version.

### 4.6 `agent_installations`

Tenant binding of a definition:

```text
id uuid
tenant_id uuid
agent_definition_id uuid
principal_id uuid
external_ref text
current_version_id uuid
status text
config jsonb
external_source_revision bigint
tombstoned_at timestamptz
version bigint
created_at timestamptz
updated_at timestamptz
unique (tenant_id, external_ref)
unique (tenant_id, principal_id)
```

### 4.7 `agent_deployments`

Product endpoint/deployment configuration:

```text
id uuid
tenant_id uuid
installation_id uuid
deployment_type text
name text
description text
external_ref text
endpoint_config jsonb
status text
version bigint
created_at timestamptz
updated_at timestamptz
```

Website widget branding is bounded endpoint configuration or a tenant-module
record, not a separate persistence authority.

### 4.8 `resource_refs`

Maps external systems without changing canonical IDs:

```text
id uuid
tenant_id uuid
system text
resource_type text
external_id text
internal_type text
internal_id uuid
source_revision bigint nullable
created_at timestamptz
unique (tenant_id, system, resource_type, external_id)
```

Known `system` values include `cogit_saas`, `cogit_runtime`, and `factory`.

### 4.9 Capabilities and policies

`capabilities`

```text
id uuid
key text unique
description text
risk_class text
input_schema jsonb
output_schema jsonb
created_at timestamptz
```

`policy_versions`

```text
id uuid
tenant_id uuid nullable
namespace text
version text
content jsonb
content_sha256 bytea
published_at timestamptz
retired_at timestamptz nullable
unique (tenant_id, namespace, version)
```

`tenant_id IS NULL` identifies platform policy; a tenant value identifies an
approved tenant override. Policies are content-addressed and immutable after
publication.

### 4.10 Tools and grants

`tools`

```text
id uuid
stable_key text unique
name text
description text
status text
```

`tool_versions`

```text
id uuid
tool_id uuid
version text
implementation_kind text
input_schema jsonb
output_schema jsonb
operation_class text
supports_idempotency boolean
supports_status_lookup boolean
requires_approval boolean
manifest_sha256 bytea
published_at timestamptz
unique (tool_id, version)
```

`operation_class`: `read_only`, `reversible_write`, `irreversible_write`,
`external_message`, or `financial`.

`agent_tool_grants`

```text
id uuid
tenant_id uuid
installation_id uuid
tool_id uuid
tool_version_id uuid
policy_version_id uuid
secret_ref_id uuid nullable
granted_by_principal_id uuid
valid_from timestamptz
valid_until timestamptz nullable
revoked_at timestamptz nullable
created_at timestamptz
```

### 4.11 Secret references

`secret_refs`

```text
id uuid
tenant_id uuid
kind text
handle text
ciphertext bytea nullable
kms_key_ref text
metadata jsonb
rotated_at timestamptz
revoked_at timestamptz nullable
created_at timestamptz
unique (tenant_id, handle)
```

Applications receive resolved secrets only through an authorized secret
provider; API responses never return ciphertext.

### 4.12 Commercial product data

Because AgentDb is the only durable platform model, hosted concerns use:

- `plans`;
- `subscriptions`;
- `entitlements`;
- `usage_records`.

Minimum identity:

```text
plans(id, stable_key, version, limits, status)
subscriptions(id, tenant_id, plan_id, status, period_start, period_end)
entitlements(id, tenant_id, capability_key, limit_value, valid_until)
usage_records(id, tenant_id, meter, quantity, period_key, source_ref)
```

Commercial policy does not leak into work/case tables; authorization resolves
an entitlement before a command.

### 4.13 Budgets and spend

`budget_ceilings`

```text
id uuid
tenant_id uuid
scope_type text           -- tenant | case | run | installation
scope_id uuid
meter text
limit_amount numeric
currency text nullable
period_start timestamptz nullable
period_end timestamptz nullable
policy_version_id uuid
version bigint
created_at timestamptz
updated_at timestamptz
unique (tenant_id, scope_type, scope_id, meter, period_start)
```

`spend_entries` is append-only:

```text
id uuid
tenant_id uuid
case_id uuid nullable
run_id uuid nullable
execution_id uuid nullable
installation_id uuid
meter text
quantity numeric
unit_cost numeric nullable
currency text nullable
provider text nullable
provider_usage_ref text nullable
correlation_id text
occurred_at timestamptz
recorded_at timestamptz
unique (tenant_id, provider, provider_usage_ref)
```

Budget enforcement uses accepted spend plus reserved/in-flight policy.
Corrections create compensating entries; historical spend is never rewritten.
Each ceiling declares enforcement mode in its versioned policy:

- `hard_stop`: reject new reservable dispatch before queue publication;
- `require_approval`: create blocking budget attention/wait and resume only
  after an authorized decision;
- `observe`: allow dispatch but emit threshold event/metric.

Recording incurred provider usage is never rejected merely because it crosses a
ceiling; the spend fact is committed and subsequent dispatch follows policy.

---

## 5. Cases and objectives

### 5.0 Inbound intake and case resolution

`case_intakes` records accepted external material before AgentDb decides whether
to attach it to an existing case or create a new one:

```text
id uuid
tenant_id uuid
source text
external_event_id text
source_type text
payload_artifact_id uuid
normalizer_id text
fingerprint bytea
deterministic_facts jsonb
status text
resolved_case_id uuid nullable
resolution_decision_id uuid nullable
received_at timestamptz
resolved_at timestamptz nullable
version bigint
unique (tenant_id, source, external_event_id)
```

Statuses: `accepted`, `normalizing`, `resolving`, `attached`, `created_case`,
`unresolved`, `rejected`, `reattached`.

`case_resolution_candidates`

```text
id uuid
tenant_id uuid
intake_id uuid
candidate_case_id uuid nullable
resolver_type text        -- deterministic | agent | human
resolver_version text
score numeric nullable
reason_codes text[]
evidence_refs jsonb
proposed_disposition text
created_at timestamptz
```

Accepting inbound material and resolving its case are separate decisions. Raw
payload is durable before agentic routing begins.

### 5.1 `case_types`

```text
id uuid
namespace text
name text
version text
state_schema jsonb
completion_policy jsonb
default_priority smallint
published_at timestamptz
retired_at timestamptz nullable
unique (namespace, name, version)
```

### 5.2 `cases`

```text
id uuid
tenant_id uuid
case_type_id uuid nullable
external_ref text nullable
source_type text
source_id text
status text
current_goal text
owner_principal_id uuid nullable
process_id text nullable
process_version text nullable
priority smallint
current_state_version bigint
next_event_sequence bigint
legacy_retry_count integer nullable
legacy_next_retry_at timestamptz nullable
opened_at timestamptz
completed_at timestamptz nullable
final_outcome text nullable
error text nullable
error_details jsonb nullable
metadata jsonb
version bigint
created_at timestamptz
updated_at timestamptz
unique (tenant_id, source_type, source_id)
```

Legacy retry fields are read-only compatibility projections after migration.

Status vocabulary:

```text
pending
processing
waiting_for_input
waiting_for_approval
retrying
succeeded
failed
cancelled
```

### 5.3 `case_participants`

```text
id uuid
tenant_id uuid
case_id uuid
principal_id uuid
role text
status text
policy_version_id uuid
joined_at timestamptz
left_at timestamptz nullable
unique active (tenant_id, case_id, principal_id, role)
```

Roles: `owner`, `coordinator`, `worker`, `reviewer`, `approver`, `observer`,
`requester`.

### 5.4 `case_role_permissions`

Versioned role policy catalog:

```text
id uuid
case_type_id uuid nullable
case_role text
permission_key text
policy_version_id uuid
unique (case_type_id, case_role, permission_key, policy_version_id)
```

### 5.5 `case_access_grants`

Fine-grained exceptions:

```text
id uuid
tenant_id uuid
case_id uuid
grantee_principal_id uuid nullable
grantee_product_role text nullable
permission_key text
artifact_scope jsonb
grantor_principal_id uuid
valid_from timestamptz
valid_until timestamptz nullable
revoked_at timestamptz nullable
```

Tenant equality alone never authorizes case access.

### 5.6 `case_state_versions`

Immutable snapshots:

```text
id uuid
tenant_id uuid
case_id uuid
version bigint
state jsonb
state_schema_version text
created_by_principal_id uuid
cause_event_sequence bigint
created_at timestamptz
unique (tenant_id, case_id, version)
```

### 5.7 `case_state_facts`

Path-level state provenance:

```text
id uuid
tenant_id uuid
case_id uuid
state_version bigint
path text
value jsonb
origin text              -- declared | detected | inferred | imported
confidence numeric nullable
source_principal_id uuid nullable
source_signal_id uuid nullable
evidence_refs jsonb
supersedes_fact_id uuid nullable
effective_from timestamptz
effective_until timestamptz nullable
status text              -- active | superseded | disputed | retracted
created_at timestamptz
```

Facts make declarations, deterministic detection, model inference, and imported
legacy state distinguishable. A lower-authority fact cannot silently replace a
higher-authority fact at the same path.

### 5.8 `case_events`

Append-only fact stream:

```text
id uuid
tenant_id uuid
case_id uuid
sequence bigint
event_type text
schema_version integer
occurred_at timestamptz
recorded_at timestamptz
principal_id uuid nullable
installation_id uuid nullable
run_id uuid nullable
execution_id uuid nullable
task_id uuid nullable
work_attempt_id uuid nullable
correlation_id text
causation_event_id uuid nullable
payload jsonb
payload_hash bytea
unique (tenant_id, case_id, sequence)
```

Sequence is authoritative within one case. Gaps caused by rolled-back
transactions are acceptable; order must never be rewritten.

### 5.9 `tasks`

```text
id uuid
tenant_id uuid
case_id uuid
parent_task_id uuid nullable
kind text
title text
description text
status text
priority smallint
due_at timestamptz nullable
assigned_principal_id uuid nullable
assigned_installation_id uuid nullable
assigned_capability text nullable
input_contract_ref text nullable
output_contract_ref text nullable
version bigint
created_at timestamptz
updated_at timestamptz
```

Statuses: `planned`, `blocked`, `ready`, `in_progress`, `waiting`,
`succeeded`, `failed`, `cancelled`.

### 5.10 `task_dependencies`

```text
id uuid
tenant_id uuid
case_id uuid
task_id uuid
depends_on_task_id uuid
dependency_type text
condition jsonb
unique (tenant_id, task_id, depends_on_task_id, dependency_type)
```

Dependency types: `success`, `completion`, `artifact`, `approval`, `condition`.
Creation checks cycles under a case-scoped advisory lock.

---

## 6. Runs and executions

### 6.1 Vocabulary

- **Run:** one submitted top-level or child orchestration, including async query
  and fan-out batches.
- **Agent instance:** continuity/session identity across executions.
- **Execution:** one bounded agent-loop period associated with one current work
  attempt.
- **Execution step:** one recorded model/tool/RAG/system step.

### 6.2 `runs`

```text
id uuid
tenant_id uuid
case_id uuid nullable
installation_id uuid
agent_version_id uuid
parent_run_id uuid nullable
submission_key text
trigger_type text
status text
input_artifact_id uuid nullable
result_artifact_id uuid nullable
input_summary text nullable
result_summary text nullable
budget jsonb
error jsonb nullable
correlation_id text
cancel_requested_at timestamptz nullable
cancel_reason text nullable
started_at timestamptz nullable
completed_at timestamptz nullable
version bigint
created_at timestamptz
updated_at timestamptz
unique (tenant_id, submission_key)
```

Statuses: `queued`, `running`, `waiting`, `succeeded`, `failed`, `cancelled`.

### 6.3 `agent_instances`

```text
id uuid
tenant_id uuid
case_id uuid nullable
run_id uuid nullable
installation_id uuid
agent_version_id uuid
session_key text
status text
turn_count integer
tool_call_count integer
usage jsonb
created_at timestamptz
updated_at timestamptz
```

Resume starts a new execution under the same instance; it does not mutate the
historical execution.

### 6.4 `executions`

```text
id uuid
tenant_id uuid
run_id uuid
case_id uuid nullable
task_id uuid nullable
work_attempt_id uuid
agent_instance_id uuid nullable
installation_id uuid
agent_version_id uuid
policy_version_id uuid nullable
context_manifest_id uuid nullable
compiled_snapshot_id uuid nullable
parent_execution_id uuid nullable
execution_kind text
trigger_type text
status text
input_summary text nullable
output_summary text nullable
outcome_label text nullable
error jsonb nullable
usage jsonb
metadata jsonb
started_at timestamptz
completed_at timestamptz nullable
created_at timestamptz
updated_at timestamptz
```

Every production execution is linked to a work attempt. Administrative imports
may use a documented synthetic imported-attempt record.

### 6.5 `execution_steps`

```text
id uuid
tenant_id uuid
execution_id uuid
step_order integer
step_type text
tool_name text nullable
name text nullable
status text
output_summary text nullable
output_data jsonb nullable
error jsonb nullable
duration_ms integer nullable
started_at timestamptz
completed_at timestamptz nullable
unique (tenant_id, execution_id, step_order)
```

### 6.6 `execution_events`

Append-only ordered stream:

```text
id uuid
tenant_id uuid
execution_id uuid
sequence bigint
event_type text
schema_version integer
occurred_at timestamptz
recorded_at timestamptz
principal_id uuid nullable
correlation_id text
causation_event_id uuid nullable
payload jsonb
payload_hash bytea
unique (tenant_id, execution_id, sequence)
```

### 6.7 `execution_event_objects`

Allows one event to reference multiple affected objects:

```text
tenant_id uuid
execution_event_id uuid
object_type text
object_id uuid
role text
primary key (execution_event_id, object_type, object_id, role)
```

Case events and execution events are linked through correlation/causation and
object attribution; they are not copied into one another.

### 6.8 `checkpoints`

```text
id uuid
tenant_id uuid
case_id uuid nullable
task_id uuid nullable
work_attempt_id uuid
execution_id uuid
sequence bigint
resume_cursor jsonb
state_artifact_id uuid nullable
completed_action_ids uuid[]
compatible_agent_version_id uuid nullable
reason text
created_at timestamptz
unique (tenant_id, execution_id, sequence)
```

---

## 7. Semantic work and transport

### 7.1 `work_items`

```text
id uuid
tenant_id uuid
case_id uuid nullable
task_id uuid nullable
run_id uuid nullable
queue_name text
item_type text
addressed_to text
payload jsonb
status text
priority smallint
available_at timestamptz
dedupe_key text nullable
idempotency_key text nullable
max_attempts integer
current_attempt_id uuid nullable
last_error jsonb nullable
version bigint
created_at timestamptz
updated_at timestamptz
```

Statuses: `pending`, `processing`, `parked`, `processed`, `failed`, `dead`,
`cancelled`.

Active dedupe:

```text
unique (tenant_id, queue_name, dedupe_key)
where dedupe_key is not null
  and status in ('pending', 'processing', 'parked')
```

### 7.2 `queue_dispatches`

```text
id uuid
tenant_id uuid
work_item_id uuid
generation integer
transport text
transport_job_id uuid
queue_name text
state text
dispatch_count integer
last_reconciled_at timestamptz nullable
last_error jsonb nullable
created_at timestamptz
updated_at timestamptz
unique (transport, transport_job_id)
unique (work_item_id, generation)
```

The transport job ID is preassigned before outbox publication.

### 7.3 `work_attempts`

```text
id uuid
tenant_id uuid
case_id uuid nullable
task_id uuid nullable
work_item_id uuid
attempt_no integer
attempt_token_hash bytea
claimed_by_principal_id uuid
status text
claimed_at timestamptz
started_at timestamptz nullable
heartbeat_at timestamptz
lease_expires_at timestamptz
completed_at timestamptz nullable
result jsonb nullable
error jsonb nullable
transport_job_id uuid
routing_policy_version_id uuid nullable
created_at timestamptz
unique (tenant_id, work_item_id, attempt_no)
```

Statuses: `claimed`, `running`, `waiting`, `succeeded`, `failed`, `expired`,
`cancelled`.

The raw token is returned once. Only its hash is stored.

---

## 8. Context, evidence, and evaluation

### 8.1 `context_items`

```text
id uuid
tenant_id uuid
case_id uuid nullable
kind text
authority_class text
sensitivity text
content_artifact_id uuid
effective_from timestamptz
effective_until timestamptz nullable
supersedes_id uuid nullable
source_principal_id uuid nullable
created_at timestamptz
```

The SDK request `Context` envelope is not this table. It is immutable request
metadata; stored context is versioned evidence selected into a manifest.

### 8.2 `context_links`

```text
tenant_id uuid
from_context_item_id uuid
to_context_item_id uuid
relation text
classification text
created_at timestamptz
```

### 8.3 `context_manifests`

```text
id uuid
tenant_id uuid
case_id uuid nullable
task_id uuid nullable
execution_id uuid nullable
selection_policy_version_id uuid
items jsonb
budget jsonb
manifest_sha256 bytea
created_at timestamptz
```

### 8.4 `compiled_context_snapshots`

```text
id uuid
tenant_id uuid
context_manifest_id uuid
compiler_name text
compiler_version text
tokenizer_name text
token_count integer
content_artifact_id uuid
content_sha256 bytea
created_at timestamptz
```

### 8.5 `artifacts`

```text
id uuid
tenant_id uuid
kind text
media_type text
byte_length bigint
sha256 bytea
storage_uri text
encryption_key_ref text nullable
retention_class text
sensitivity text
provenance_principal_id uuid nullable
provenance_execution_id uuid nullable
created_at timestamptz
unique (tenant_id, sha256, storage_uri)
```

Artifact bodies are immutable. Correction creates another artifact and link.

### 8.6 `artifact_links`

```text
id uuid
tenant_id uuid
artifact_id uuid
case_id uuid nullable
task_id uuid nullable
execution_id uuid nullable
case_event_id uuid nullable
action_id uuid nullable
relation text
visibility text
classification text
policy_version_id uuid nullable
created_at timestamptz
```

### 8.7 `evaluations`

```text
id uuid
tenant_id uuid
subject_type text
subject_id uuid
evaluator_type text
evaluator_version_id uuid nullable
rubric_policy_version_id uuid
verdict text
score numeric nullable
confidence numeric nullable
evidence_refs jsonb
created_at timestamptz
```

Evaluations are append-only. Re-evaluation creates a new row.

---

## 9. Waits, signals, attention, and handoffs

### 9.1 `wait_conditions`

```text
id uuid
tenant_id uuid
case_id uuid
task_id uuid nullable
run_id uuid nullable
kind text
status text
match jsonb
due_at timestamptz nullable
timeout_at timestamptz nullable
satisfied_at timestamptz nullable
satisfying_event_id uuid nullable
materialized_work_item_id uuid nullable
version bigint
created_at timestamptz
updated_at timestamptz
```

Kinds: `time`, `event`, `approval`, `input`, `dependency`, `external`.

### 9.2 `signals`

```text
id uuid
tenant_id uuid
case_id uuid nullable
source text
external_event_id text
signal_type text
schema_version integer
normalizer_id text nullable
fingerprint bytea nullable
deterministic_facts jsonb
evidence_refs jsonb
payload jsonb
payload_artifact_id uuid nullable
occurred_at timestamptz
recorded_at timestamptz
unique (tenant_id, source, external_event_id)
```

### 9.3 `attention_items`

```text
id uuid
tenant_id uuid
case_id uuid
task_id uuid nullable
execution_id uuid nullable
action_id uuid nullable
kind text
severity text
status text
requested_from_principal_id uuid nullable
requested_from_role text nullable
response_schema jsonb
due_at timestamptz nullable
blocking boolean
wait_condition_id uuid nullable
created_at timestamptz
updated_at timestamptz
```

Blocking attention requires a durable wait condition.

### 9.4 `decisions`

Append-only:

```text
id uuid
tenant_id uuid
case_id uuid
attention_item_id uuid nullable
deciding_principal_id uuid
action text
rationale text
response jsonb
evidence_refs jsonb
supersedes_decision_id uuid nullable
created_at timestamptz
```

`decision_signals` records which normalized signals informed or were emitted by
a decision:

```text
tenant_id uuid
decision_id uuid
signal_id uuid
relation text             -- informed_by | resolves | emits
created_at timestamptz
primary key (decision_id, signal_id, relation)
```

### 9.5 `handoffs`

```text
id uuid
tenant_id uuid
case_id uuid
task_id uuid nullable
from_principal_id uuid
to_principal_id uuid nullable
to_role text nullable
status text
summary text
open_questions jsonb
evidence_refs jsonb
outputs jsonb nullable
acceptance_outcome text nullable
error jsonb nullable
created_at timestamptz
accepted_at timestamptz nullable
completed_at timestamptz nullable
```

---

## 10. Safe external actions

### 10.1 `actions`

```text
id uuid
tenant_id uuid
case_id uuid
task_id uuid nullable
work_attempt_id uuid
execution_id uuid
installation_id uuid
tool_version_id uuid
agent_tool_grant_id uuid
policy_version_id uuid
capability_key text
action_name text
risk_class text
approval_required boolean
idempotency_key text
input_hash bytea
input_artifact_id uuid nullable
status text
current_action_attempt_id uuid nullable
provider_operation_id text nullable
version bigint
created_at timestamptz
updated_at timestamptz
unique (tenant_id, idempotency_key)
```

Statuses:

```text
proposed
approved
rejected
dispatching
succeeded
failed
unknown
reconciliation_required
compensated
cancelled
```

Risk/approval fields are policy snapshots. Callers cannot lower them.

### 10.2 `action_attempts`

```text
id uuid
tenant_id uuid
action_id uuid
attempt_no integer
kind text
status text
attempt_token_hash bytea
claimant_principal_id uuid
originating_work_attempt_id uuid nullable
started_at timestamptz
dispatch_deadline_at timestamptz
heartbeat_at timestamptz nullable
completed_at timestamptz nullable
request_artifact_id uuid nullable
response_artifact_id uuid nullable
provider_operation_id text nullable
outcome text nullable
error jsonb nullable
reconciliation_result jsonb nullable
unique (tenant_id, action_id, attempt_no)
```

Kinds: `dispatch`, `reconciliation`, `compensation`.

An action cannot return from `unknown` to `approved` without a recorded
reconciliation result or authorized override decision.

---

## 11. Integration, schedules, and audit

### 11.1 `schedules`

```text
id uuid
tenant_id uuid
installation_id uuid
interval_seconds integer
scheduled_prompt text
enabled boolean
run_mode text
source_cursor jsonb
active_run_id uuid nullable
lease_expires_at timestamptz nullable
last_run_at timestamptz nullable
next_run_at timestamptz
last_run_status text nullable
last_run_error text nullable
version bigint
created_at timestamptz
updated_at timestamptz
unique (installation_id)
```

### 11.2 `timers`

Materializes coordinator wakeups:

```text
id uuid
tenant_id uuid
wait_condition_id uuid
due_at timestamptz
status text
generation integer
transport_job_id uuid nullable
created_at timestamptz
updated_at timestamptz
```

### 11.3 `inbox_messages`

```text
id uuid
tenant_id uuid
source text
message_id text
idempotency_key text nullable
payload_hash bytea
payload jsonb
received_at timestamptz
processed_at timestamptz nullable
result_resource_type text nullable
result_resource_id uuid nullable
status text
error jsonb nullable
unique (tenant_id, source, message_id)
```

### 11.4 `outbox_messages`

```text
id uuid
tenant_id uuid nullable
topic text
destination text
aggregate_type text
aggregate_id uuid
payload jsonb
schema_version integer
available_at timestamptz
status text
attempt_count integer
claimed_by text nullable
claim_token_hash bytea nullable
claimed_at timestamptz nullable
claim_expires_at timestamptz nullable
published_at timestamptz nullable
last_error jsonb nullable
created_at timestamptz
updated_at timestamptz
```

### 11.5 `maintenance_claims`

Fences coordinator work such as due waits, reconciliation, retention, and
projection rebuild:

```text
id uuid
tenant_id uuid nullable
job_kind text
resource_type text
resource_id uuid
claimed_by text
claim_token_hash bytea
claimed_at timestamptz
claim_expires_at timestamptz
status text
attempt_count integer
last_error jsonb nullable
unique active (job_kind, resource_type, resource_id)
```

### 11.6 `queue_watermarks`

SDK-compatible optimistic cursor state:

```text
id uuid
tenant_id uuid
name text
value jsonb
version bigint
updated_by_principal_id uuid
created_at timestamptz
updated_at timestamptz
unique (tenant_id, name)
```

### 11.7 `audit_events`

Append-only security/administrative log, separate from business case events:

```text
id uuid
tenant_id uuid nullable
principal_id uuid nullable
event_type text
resource_type text nullable
resource_id uuid nullable
request_id text nullable
correlation_id text nullable
decision text
metadata jsonb
occurred_at timestamptz
```

---

## 12. Tenant module registry

### 12.1 `module_definitions`

```text
module_id text primary key     -- globally assigned mod_<opaque>
publisher text
name text
description text
created_at timestamptz
unique (publisher, name)
```

Friendly package names are not the collision boundary.

### 12.2 `module_versions`

```text
id uuid
module_id text
version text
manifest jsonb
manifest_sha256 bytea
signature bytea nullable
signer_key_id text nullable
status text
approved_at timestamptz nullable
revoked_at timestamptz nullable
created_at timestamptz
unique (module_id, version)
```

### 12.3 `tenant_module_installations`

```text
id uuid
tenant_id uuid
module_id text
module_version_id uuid
schema_name name
object_prefix text
status text
installed_at timestamptz nullable
updated_at timestamptz
unique (tenant_id, module_id)
```

### 12.4 `module_migration_runs`

```text
id uuid
installation_id uuid
migration_name text
migration_sha256 bytea
started_at timestamptz
finished_at timestamptz nullable
status text
error jsonb nullable
unique (installation_id, migration_name)
```

### 12.5 `module_capabilities`

Approved command/query ABI:

```text
id uuid
installation_id uuid
capability_key text
kind text
function_identity text
input_schema jsonb
output_schema jsonb
policy jsonb
unique (installation_id, capability_key, kind)
```

### 12.6 Tenant module example

For BPMN module ID `mod_bpmn01`:

```text
tenant_t_<opaque>.mod_bpmn01__process_models
tenant_t_<opaque>.mod_bpmn01__process_model_versions
tenant_t_<opaque>.mod_bpmn01__deployments
tenant_t_<opaque>.mod_bpmn01__create_process_model(...)
tenant_t_<opaque>.mod_bpmn01__list_process_models(...)
```

The module may reference allowlisted `core` identities but may not alter core
tables, functions, indexes, triggers, or grants.

---

## 13. Compatibility projections

Temporary compatibility views/functions may expose:

- Cogit SaaS `Agent`, `Case`, `AgentExecution`, and `AgentExecutionStep` shapes;
- SDK kernel records;
- Factory session/run/task identity mappings.

Rules:

- projections have exactly one canonical source in `core`;
- compatibility writers call AgentDb commands; they do not write a second table;
- retry fields are derived from work/attempt state;
- imported records retain source contradictions instead of inventing history;
- compatibility objects carry deprecation telemetry and removal gates.

---

## 14. Required indexes

Baseline:

```text
cases (tenant_id, id)
cases (tenant_id, status, updated_at desc)
case_intakes (tenant_id, status, received_at)
case_intakes (tenant_id, fingerprint)
case_events (tenant_id, case_id, sequence)
case_state_facts (tenant_id, case_id, path, status)
case_participants (tenant_id, case_id, principal_id, status)
tasks (tenant_id, case_id, status, priority)
task_dependencies (tenant_id, task_id)
runs (tenant_id, created_at desc)
executions (tenant_id, case_id, started_at desc)
execution_events (tenant_id, execution_id, sequence)
work_items (tenant_id, queue_name, status, available_at, priority)
work_attempts (tenant_id, work_item_id, attempt_no)
wait_conditions (tenant_id, status, due_at) where status = 'pending'
actions (tenant_id, status, updated_at)
  where status in ('unknown', 'reconciliation_required')
outbox_messages (status, available_at)
  where status in ('pending', 'failed')
resource_refs (tenant_id, system, resource_type, external_id)
artifacts (tenant_id, sha256)
spend_entries (tenant_id, run_id, recorded_at)
audit_events (tenant_id, occurred_at desc)
```

Event partitioning is deferred until measured volume requires it. Large payload
externalization is mandatory from the first version.

---

## 15. Deferred schema features

The first release intentionally defers:

- cross-AgentDb distributed transactions;
- arbitrary tenant-to-tenant foreign keys;
- graph/vector stores inside operational core tables;
- temporal SQL as a replacement for explicit event/state versions;
- end-user arbitrary DDL;
- module objects without globally unique prefixes;
- queue sharding that leaks pg-boss names into SDK contracts;
- automated physical partitioning without measured thresholds;
- permanent writable legacy compatibility tables.
