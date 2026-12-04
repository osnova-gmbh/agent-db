# Addressed agent messaging

This change is code, contracts, database migrations and configuration. It does not change model prompts. The gateway is a separate Core component; AgentDB owns admissions, authorization, native work and durable outbound obligations.

## Authority and storage

Migration 219 states: "Message identity is an index over native work, not a second task lifecycle." Native bindings retain the authenticated tenant/principal, stable recipient, message ID, canonical intent digest and native run/processing reference. Same identity and intent returns the current task; changed intent conflicts. Admission and the existing pg-boss work obligation commit together.

Native recipient registrations pin installation, admission command and an existing admission principal. The platform grant administrator calls core.register_message_recipient. Registration creates no native permission. The service principal must already satisfy the existing managed processing/settings safeguards. The peer receives only recipient-scoped messages.send/read/cancel capabilities through the canonical grant API. It does not receive settings authority or direct run grants. Native results default to artifact/review references; a domain-owned pure projectResult callback may further limit the projection. Raw run results are not returned. Native projections temporarily use the pinned admission identity after checking the peer binding and current message grant; request context is restored on completion or rollback. The message.accepted audit event records both caller and admission principal.

External recipients use a separate immutable binding to an outbound obligation. Domain-owned validate callbacks normalize inputs before custody; acceptOrInspect callbacks use native stable identity and return bounded safe status/results. Only these configured callbacks perform native handoff. No message can choose a URL, credential, queue, SQL command or source module.

## Installation and hosting

Apply migrations 219â€“226 with the normal AgentDB migrator. Configure the API composition's messaging port using createApiMessaging (native managed work), createExternalMessageBackend (existing independent hosts), or a recipient-routing composition. These factories are exported by @agentdb/database. Stock API deployments do not silently enroll recipients.

The messaging TypeScript SDK and generated Python client (`clients/python`, import
`agentdb`) are version `0.1.12`, advertising SDK surface `1/0.1.12`. Migration
226 updates the database SDK version, OpenAPI digest and claim compatibility
payload together. Apply it before starting this API release; prior migrations
remain unchanged. The schema surface and claim payload version remain 211 and 2.
`node scripts/check-generated-contracts.mjs` also checks installable package
metadata, so stale package versions fail validation even if generated code matches.

Also apply migration 227 for the corrected read-query contract. Message reads
require a `recipientId` query parameter; lists accept `limit` (1-100) and `after`
(the previous task UUID). Source operation rules and both interim clients include
these parameters. Migration 227 records the new digest without rewriting 226.

Canonical Python `0.2.14` was regenerated from source commit `6526edba` after
correcting read-query parameters. Seven short loopback compatibility checks pass:
submit, get, list pagination, cancel, caller-authority rejection, version and claim
compatibility. Candidate provenance and package hashes match the current contract;
existing client and platform-admin methods remain present. This is an unpublished
candidate validated from the source tree, not an installed-package or live AgentDB
execution result. Migrations 226 and 227 (then numbered 224 and 225) passed isolated PostgreSQL upgrade,
readiness, replay and permission-guard validation on 3 December 2026. Core's four
combined synthetic messaging checks also passed against this revision, including
native handoff, external recovery, gateway replacement and Invoice A2A/MCP parity.
These are synthetic integration results, not real provider or deployment evidence.
The older capability-administration document describes the earlier client cohort.

The canonical API is POST /v1/messages, GET /v1/messages, GET /v1/messages/{taskId}, and POST /v1/messages/{taskId}/cancel. Existing HTTP authentication resolves the caller. Request JSON must not contain identity claims. List responses include caller-scoped totalSize and bounded pagination. Generated TypeScript and Python clients expose the same operations.

Run the installed agentdb-message-host command with an operator-installed module path. That module exports createMessageHost, which returns registrations, concurrency, pollIntervalMs and close. A registration contains an authenticated service/agent identity and its external backend. The module owns bounded connection pools, fixed peer registrations and transport credentials. The command drains active short calls on SIGINT/SIGTERM or the Windows IPC shutdown message, then closes owned pools. The source contract states: "Host cadence only: pg-boss owns jobs, attempts, delays and deadlines."

All limits are explicit: pool connection timeout, concurrent admissions, admission SQL timeout, payload size, pending backlog, page size, delivery timeout, retry limit/delay, original expiry and retention. There is no unbounded admission waiter queue. Transport callbacks must use fixed approved destinations, bounded responses, no redirects and pinned public-address resolution; isolated loopback fixtures are explicitly configured by Core. Credentials remain in the configured transport.

## Recovery and results

Short delivery jobs use separate pg-boss queues from heavy native execution. Lost responses repeat the same immutable identity. Successful nonterminal status reads schedule another short pg-boss job without consuming a failed-delivery retry. Native results remain authoritative; external safe results are retained on the obligation independently of streams. Expiry or exhausted uncertain acceptance is reported explicitly and retains the native reference when known. Cancellation never promises to undo business effects. External cancellation and continuation are unavailable unless the native adapter supports a governed path; they are not advertised by this implementation.

Reconciliation handles missing/archived jobs, failed/cancelled deliveries and original expiry. A missing job is republished only within the original horizon. Stale generations cannot settle newer jobs. Retention cleanup is bounded to 100 rows per table per call and only removes terminal records after both the accepted retry horizon and the configured retention duration following the last native state update. Active work is never purged.

Native expiry bounds acceptance; once existing managed work is durably admitted its own lifecycle, approval and reconciliation rules remain authoritative. Delivery expiry is not authority to execute an action or undo one.

## Verification

Focused command: node node_modules/vitest/vitest.mjs run --config tests/messaging.config.ts. It uses a uniquely named disposable PostgreSQL fixture, synthetic artifacts, native managed admission, concurrent replay, changed-content rejection, stale delivery fencing, expiration, and a busy native work pool. The delivery-host unit tests check graceful drain. Core owns the cross-language gateway/domain integration harness. No live invoice booking, Teams publication or user-service restart is part of these tests.

## Concrete host assembly

Use the existing AgentDB deployment configuration and environment used by the normal API command. The bundled configured-message-host module starts that same authenticated API and supplies its messaging port; it does not replace authentication.

1. Apply the normal migration command, including messaging migrations 219â€“225.
2. In an authenticated platform-administrator database request, call core.register_message_recipient(tenant_id, recipient_id, installation_id, admission_principal_id, admission_command, true). The command accepts only queries.accept or processing.admit and verifies the existing principal/installation. Use the invoice processor's already-authorized managed admission principal for invoice work.
3. Grant the enrolled peer messages.send and messages.read through the canonical POST /v1/admin/tenants/{tenantId}/capability-grants endpoint, with scope {"recipientId":"the-stable-recipient"}. Add messages.cancel only for a supported governed cancellation path. These grants confer no settings, financial, or direct native-run authority.
4. Install an adapter module exporting nativeRecipients and externalRecipients. Native records implement id, installationId, operations and prepare (plus optional continue/projectResult). External records implement id, operations, validate and acceptOrInspect. The Core deployment owns concrete Storage Manager/Lab/A2A transport composition; the invoice bridge supplies pure managed-admission preparation. Adapter modules and transport secrets are operator-installed code/configuration, never request fields.
5. Set AGENTDB_MESSAGE_HOST_CONFIG to a JSON file with adapterModule, nativeLimits, externalLimits, deliveryPrincipals, concurrency and pollIntervalMs. Each delivery principal is an existing enrolled {tenantId,principalId}; the host only polls those principals' queues. The native/external limit interfaces define every required numeric setting, including maxConcurrentAdmissions and admissionTimeoutMs. External limits additionally require retryLimit, retryDelaySeconds, timeoutMs, maxPending, maxTtlSeconds and maxPayloadBytes. Delivered messages and their receipts are retained for `retentionDays` (optional, 1-3650, default 90); the host derives retentionSeconds for both limits from it and rejects a conflicting explicit retentionSeconds. The delivery host's poll loop is the scheduled purge job: each cycle runs `core.purge_tenant_message_retention` for finished rows past retention, covering native and external messages from every sender in the delivery principal's tenant, not only the delivery principal's own. A tenant with no configured delivery principal has no delivery host, so each committed native admission also runs the same tenant-wide, purge-only retention path (best effort, after commit); such a tenant's expired messages are purged on its next native admission. Native limits use maxPendingPerCaller and maxPageSize. Pools inherit the existing bounded runtime pool configuration.
6. Launch the installed command with the bundled module:

   agentdb-message-host node_modules/@agentdb/agentdb/dist/configured-message-host.js

The operator config file and adapter module must remain available when this process restarts. Already accepted identities and obligations stay in PostgreSQL. SIGINT/SIGTERM (or IPC shutdown on Windows) drains in-flight short calls before closing the API and pools. A restart recreates the same configured host and resumes pg-boss obligations; it does not recreate a task database.

The configured module is services/agentdb/src/configured-message-host.ts; the ordinary API wiring accepts an optional messagingFactory so embedded deployments can use the same composition without another executable. The API/worker host never receives a model-generated source path or module name.

## Accepted destination binding

Every `MessagePeer` and `ExternalMessageRecipient` must supply `destinationId`,
a lowercase SHA-256 fingerprint of its enrolled destination configuration.
Migration 228 persists that value on the obligation and rejects later changes:
“outbound destination immutable”. Core's adapters derive it from resolved
endpoint/program/caller credential references and local host configuration.
Credential values are not part of the fingerprint, so rotating a value at the
same enrolled reference does not silently select a different destination.

Replay checks both intent and destination. Before every send or status poll,
the worker compares the stored fingerprint with the installed adapter. A missing
or changed destination rolls back the claim before network I/O; restoring the
original enrollment permits recovery. Legacy NULL bindings are never backfilled
from current configuration and cannot be sent. The old enqueue SQL signature
fails closed. Inspect any such obligations before a separately authorized rollout;
this change neither migrates their destination nor discards their identity.

Messaging migrations are numbered 219-228. They were 217-226 before main added 000217__operator_bootstrap and 000218__worker_failure_retry_hint; the schema head is 228.
