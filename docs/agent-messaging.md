# Addressed agent messaging

This change is code, contracts, database migrations and configuration. It does not change model prompts. The gateway is a separate Core component; AgentDB owns admissions, authorization, native work and durable outbound obligations.

## Authority and storage

Migration 219 states: "Message identity is an index over native work, not a second task lifecycle." Native bindings retain the authenticated tenant/principal, stable recipient, message ID, canonical intent digest and native run/processing reference. Same identity and intent returns the current task; changed intent conflicts. Admission and the existing pg-boss work obligation commit together.

Native recipient registrations pin installation, admission command and an existing admission principal. The platform grant administrator calls core.register_message_recipient. Registration creates no native permission. The service principal must already satisfy the existing managed processing/settings safeguards. The peer receives only recipient-scoped messages.send/read/cancel capabilities through the canonical grant API. It does not receive settings authority or direct run grants. Native results default to artifact/review references; a domain-owned pure projectResult callback may further limit the projection. Raw run results are not returned. Native projections temporarily use the pinned admission identity after checking the peer binding and current message grant; request context is restored on completion or rollback. The message.accepted audit event records both caller and admission principal.

External recipients use a separate immutable binding to an outbound obligation. Domain-owned validate callbacks normalize inputs before custody; acceptOrInspect callbacks use native stable identity and return bounded safe status/results. Only these configured callbacks perform native handoff. No message can choose a URL, credential, queue, SQL command or source module.

## Installation and hosting

Apply migrations 219–230 with the normal AgentDB migrator. Configure the API composition's messaging port using createApiMessaging (native managed work), createExternalMessageBackend (existing independent hosts), or a recipient-routing composition. These factories are exported by @agentdb/database. Stock API deployments do not silently enroll recipients.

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

1. Apply the normal migration command, including messaging migrations 219–225.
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
�outbound destination immutable�. Core's adapters derive it from resolved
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

Messaging migrations are numbered 219-229. They were 217-226 before main added 000217**operator_bootstrap and 000218**worker_failure_retry_hint. Slot 229 holds the trace context; migration 000230 publishes the module platform contract, so the schema head is 230.

## Host process contract

After the API and the delivery loop have started, the message host prints exactly one
line on stdout:

```json
{ "status": "ready", "service": "message-host", "metricsUrl": "http://127.0.0.1:9465/metrics" }
```

`metricsUrl` is `null` when no `metricsPort` is set. A startup failure prints one JSON
line on stderr, `{"msg":"startup_failed","service":"message-host","error_class":"…"}`,
and exits non-zero. `error_class` is one of `configuration`, `adapter_module`,
`database` or `other`; the underlying message is never printed. Signal handling and
drain are unchanged.

Every delivery attempt writes one JSON line on stderr with `msg` `delivery_attempt`,
`recipient_id`, `message_id`, `delivery_id`, `attempt`, `result` (`accepted`,
`pending`, `rejected`, `retry`, `uncertain` or `expired`), an optional bounded `code`
(`permission_denied`, `validation_failed`, `overloaded`, `policy_denied`,
`capability_not_installed`, `deadline` or `other`), `duration_ms` and `trace_id`. A host
error writes `msg` `host_error` with `error_class` (`database`, `stale_attempt`,
`overloaded`, `permission_denied`, `adapter` or `other`), a bounded `error_code` (a
SQLSTATE, a Node errno, a command code or the error's class name, never its message)
and `retained` (`durable_recovery` for delivery work the queue recovers, `next_poll` for
an obligation or spend read the next metrics poll repeats). node-pg connection loss,
which carries no code, counts as `database`. Intent input, receipts,
credentials and raw error messages are never logged. `createExternalMessageBackend`
and `createMessageOutbox` accept an optional `observer` called once per attempt after
settlement; an observer that throws never affects delivery.

## Metrics

The optional host setting `metricsPort` (0 picks a free port) serves `GET /metrics` in
the Prometheus text format on `127.0.0.1`; nothing else answers there. Series:

- `agentdb_message_obligations{outcome}` and `agentdb_message_oldest_pending_age_seconds`,
  from a read-only query per delivery principal every 15 seconds under its row-level
  security, never per scrape. The queries use the partial index from migration 229.
- `agentdb_message_delivery_attempts_total{recipient_id,result}`,
  `agentdb_message_delivery_failures_total{recipient_id,code}`,
  `agentdb_message_delivery_duration_seconds{recipient_id}` (summary),
  `agentdb_message_host_errors_total{class}` and `agentdb_message_trace_export_errors_total`.
- `agentdb_message_delivery_workers`: the effective worker count,
  `min(concurrency, delivery principals)`. Each worker serves one principal at a time,
  so one delivery principal means one sequential worker whatever `concurrency` says.
  With `batching` enabled it reports `inflightTotal` instead.
- When the installed adapter module returns `stats()`:
  `agentdb_message_adapter_child_starts_total`,
  `agentdb_message_adapter_child_failures_total{cause}`,
  `agentdb_message_adapter_requests_in_flight`, `agentdb_message_adapter_requests_pending`
  and `agentdb_message_adapter_requests_total{result}`, each with `recipient_id`.

Label values come from configuration or fixed sets. No metrics library is added.

## Batched outbox

The host settings take an optional `batching` block for external recipients (migration
260). It is off unless `enabled` is `true`; then every bound below is required, and a
missing or out-of-range value stops the host from starting. Native recipients keep their
per-message path either way.

```json
"batching": {
  "enabled": true,
  "admitWindowMs": 5,
  "admitBatch": 256,
  "claimBatch": 64,
  "inflightPerCaller": 256,
  "inflightTotal": 1024,
  "inflightPerRecipient": 128
}
```

- **Admission.** Concurrent messages of one caller wait at most `admitWindowMs` (0-5) or
  until `admitBatch` (1-256) are queued, then go to PostgreSQL in one transaction:
  one round trip for the request frame, one `core.admit_message_batch` and one pg-boss
  insert. At most one batch per caller is in flight. `core.admit_message_batch` locks
  the caller's backlog counter once, returns every message's result in order and never
  lets one message fail the others: a replay returns the stored task, changed content is
  `idempotency_conflict`, a bad expiry `validation_failed` and a full backlog
  `overloaded`. If the whole batch fails with an error one message could cause (for
  example a revoked recipient), each message is retried alone; a deadline or database
  error fails only that batch. `maxConcurrentAdmissions` still bounds queued plus
  in-flight messages. On shutdown queued batches commit before the API stops.
- **Delivery.** The dispatcher replaces the per-message pump. It claims callers
  round-robin, up to `claimBatch` jobs per claim transaction (`fetchMany` plus
  `core.claim_message_batch`), within `inflightPerCaller` and `inflightTotal` attempts
  between claim and settlement; a caller whose last claim was full may run two claims at
  once. Adapter calls run concurrently, each bounded by `timeoutMs`, with at most
  `inflightPerRecipient` per recipient. Results are settled per caller in one
  transaction (`core.settle_message_batch` and one `completeMany`); a status read that
  answers `running` schedules its follow-up through `core.poll_message_delivery` in the
  same transaction. Claims and settlements are fenced on the pg-boss job being active at
  the fetched retry count before its deadline; a fenced-out row is left to pg-boss. A
  committed admission batch wakes its caller at once; an idle caller is polled every
  `pollIntervalMs`. Recovery and the retention purge run per caller at start and every
  30 seconds. Attempts, metrics and spans stay per message.
- **Receipts.** With `receiptSigning`, batched delivery signs ML-DSA-65 receipts on a
  pool of worker threads (CPU count minus one, at most four). One signature costs about
  0.8 ms of CPU, which would otherwise run on the event loop that drives every delivery.
  Receipts are byte-for-byte the same as with the in-process signer.

## Load testing the batched outbox

`scripts/message-load/` measures the batched outbox in two ways. It is test tooling only:
nothing in it is loaded by the API or the message host.

- **Whole flow** (`run.mjs`): closed-loop clients send messages through the real API and
  message host; the batched dispatcher claims them, an adapter delivers them and the host
  settles them. Per concurrency level it reports admitted/s, delivered/s, admission and
  end-to-end latency (p50/p95), PostgreSQL CPU (cores, and milliseconds per delivered
  message), host and gateway CPU, the top statements from `pg_stat_statements` (nested
  statements included), wait events sampled every 20 ms from `pg_stat_activity`, and
  ungranted locks.
- **Per operation** (`ops.mjs`): admission, claim and settlement, each measured alone
  under concurrency through the same library calls the host makes (`admitBatch`,
  `claimBatch`, `settleBatch`), with the same statistics. The claim phase fails the run
  if two concurrent claimers ever claim one obligation.

Both write `<out>/*.json` and a Markdown summary (`whole-flow.md`, `ops.md`).

### Local or on the pilot VM (disposable database)

`stack.mjs` starts a disposable PostgreSQL 17 container from `infra/postgres` with
`pg_stat_statements` and `auto_explain`, applies the core migrations and the queue
schema, and seeds one tenant with N callers and their grants. Its credentials are
generated per run and written to `.message-load/<name>/stack.json` (mode 0600). It never
touches another database. Docker, Node 24 and `pnpm build` are required.

```sh
pnpm build
node scripts/message-load/stack.mjs up --callers 4            # --through 270: stop at a migration
node scripts/message-load/ops.mjs --levels 0 --history 20000  # optional: retained history per caller
node scripts/message-load/run.mjs --ladder 4,16,64 --step-ms 20000 --out .message-load/whole-flow
node scripts/message-load/ops.mjs --levels 1,4,16 --messages 2000 --claim-batch 2 --settle-batch 2 \
  --out .message-load/ops
node scripts/message-load/stack.mjs down
```

- `--history N` admits, claims and settles N messages per caller before measuring, then
  runs `VACUUM ANALYZE`: a long-lived deployment's history is what made the old claim
  slow, and an empty database hides it.
- `--through 270` installs the schema up to migration 270, to measure the state before
  migration 280 on the same machine.
- `run.mjs` takes the pilot's batching settings by default; `--batching '<json>'` and
  `--max-admissions N` override them.
- The default adapter is `fixture-adapter.mjs`, which accepts at once and records the
  first delivery time per message. `--db-deliveries` counts deliveries from the outbox
  instead (rows settled `accepted` in the window, latency from admission to settlement).

**Through the cogit-core gateway.** With a cogit-core checkout (main `4b2fecb4` or later),
`--cogit-core` replaces the fixture with the real path: A2A clients send through the
`cogit-messaging` gateway (ML-DSA-65 caller tokens from `token-fixture`). The host
delivers through cogit-core's `adapters/index.mjs` and a `cogit-message-peer` child to
`echo-peer-fixture`. Deliveries are read from the outbox.

```sh
(cd <cogit-core>/packages/agent-messaging && npm ci)
cd <cogit-core>/packages/agent-messaging/go
for c in cogit-messaging cogit-message-peer echo-peer-fixture token-fixture; do
  CGO_ENABLED=0 go build -trimpath -o /tmp/cogit-bin/$c ./cmd/$c
done
cd -
node scripts/message-load/run.mjs --cogit-core <cogit-core> --cogit-bin /tmp/cogit-bin \
  --ladder 4,16,64 --step-ms 20000 --out .message-load/gateway   # --echo-delay-ms 12: pilot recipient latency
```

### Against the running pilot host

`run.mjs --base` drives an existing message host's API instead of starting one, and reads
statistics through an administrative connection. It needs `pg_stat_statements` installed
in that database. Use a dedicated test recipient and test callers. Keep the tokens file
outside the repository and delete it afterwards.

```sh
node scripts/message-load/run.mjs --base http://127.0.0.1:<apiPort> --tokens tokens.json \
  --recipient <test recipient> --operation <op> --input '<json>' \
  --admin-url postgres://<admin>@127.0.0.1:<port>/agentdb --pg-cpu docker:<postgres container> \
  --host-pid <message host pid> --db-deliveries --ladder 4,16,64 --out results/pilot-$(date +%F)
shred -u tokens.json
```

- `tokens.json` is `[{"token":"<AgentDB API bearer token>"}, ...]`, one entry per caller.
- `--pg-cpu proc` sums the CPU of local `postgres` processes when PostgreSQL does not run
  in a container.
- Each level resets `pg_stat_statements`. Every message is new and expires after 290 s.

### Fixed arrival rate, TLS, off-box and soak runs

The ladder above is closed-loop: N clients each wait for their reply, so a slow system is
offered less load. For capacity numbers and soaks, use an open loop.

- `--rate 100,200,300` replaces `--ladder`: messages arrive on schedule at that many per
  second, spread round-robin over all caller tokens, whatever the system does. Latency and
  send time are the scheduled ones, so queueing shows as latency. When `--max-inflight`
  (default 2000) requests are already open the arrival is counted as `dropped`.
- `--min-callers 50` refuses to run with fewer caller tokens.
- `--base https://<host>` drives the TLS proxy; `--ca <pem>` names the certificate
  authority (or self-signed certificate) it chains to. Certificate verification is never
  switched off. `--tls-local` puts a throwaway local TLS proxy (`tls-proxy.mjs`) in front of
  the local stack, to test this path.
- `--pg-cpu-ssh '["ssh","-i","<key>","-o","UserKnownHostsFile=<file>","root@<host>"]'`
  reads the database CPU over ssh (`--pg-cpu docker:<container>` there, or `proc`) when the
  load generator is not on the database box. The host and gateway CPU columns stay empty
  then; read them on the box (`pidstat -p <pid> 60`). Reach the administrative database
  connection through an ssh port forward (`ssh -N -L 55432:127.0.0.1:5432 ...`), not an open
  port.
- `--soak-ms 14400000 --interval-ms 300000` runs the first rate for four hours as 48
  measured intervals; each is appended to `<out>/soak.jsonl` as it ends (delivered/s,
  latency, PostgreSQL CPU, non-2xx, dropped), so a run that dies still leaves its data.
  Each interval drains its in-flight messages before it is summarised, so use intervals of
  minutes. Start long runs with `setsid nohup`.
- `--serve` (local stack only) starts the host, and with `--tls-local` the TLS proxy, writes
  `<out>/serve.json` and `<out>/tokens.json` (mode 0600) and waits for SIGTERM, so a second
  `run.mjs --base ... --db-deliveries` can be tested against it before it is pointed at the
  pilot. `stack.mjs up --callers 60` seeds enough callers. With `--cogit-core` and
  `--cogit-bin` it serves the cogit-core gateway path instead: `serve.json` then names the
  gateway's base URL, its ML-DSA caller tokens, the recipient `echo` and `"a2a": true`.
- `--a2a` (with `--base`) sends A2A `message:send` to `/agents/<recipient>/message:send`
  with gateway caller tokens, as the pilot's :443 proxy requires: it routes only the
  gateway's `/agents/` and `/mcp` paths, so `/v1/messages` is not reachable through it.
  Deliveries are read from the outbox, so `--a2a` needs `--db-deliveries`. `--a2a-profile`
  overrides the durable-submission extension URI.
- `--gateway-request-log all|problems` (local gateway path) sets the gateway's
  `requestLog` (cogit-core #247).

`scripts/message-load/pg-tuning/tune.mjs` applies one PostgreSQL tuning candidate at a
time (`candidates.json`), runs a measurement command and restores the previous settings,
also when the command fails; `sweep` puts a run on the unchanged configuration between all
candidates. It never touches `synchronous_commit`, `fsync` or `full_page_writes`. See
`docs/runbooks/message-load-pilot.md`.

## Tracing

The host settings take an optional `tracing` block, the same two keys the gateway uses:

```json
{ "tracing": { "endpoint": "http://127.0.0.1:4318/v1/traces", "sampleRatio": 1 } }
```

`endpoint` is a plain `http://` URL on a literal loopback address, or `null`; a remote
trace backend is fed by a local collector. `sampleRatio` is above 0 and at most 1 and
applies only to traces this host starts; a trace continued from the gateway keeps the
gateway's decision. The OpenTelemetry SDK (`@opentelemetry/api` 1.10.0; `core`,
`resources` and `sdk-trace` 3.1.2; `exporter-trace-otlp-http` 0.302.0) exports OTLP
over HTTP through a bounded batch queue as service `agentdb-message-host`. Only the W3C
Trace Context propagator is used; `tracestate` and baggage are not forwarded. A slow,
failing or absent backend never delays or fails an admission or a delivery; failed
exports are counted. With `endpoint: null` or no block, spans still carry IDs and
nothing is exported.

- Each message route continues a valid inbound `traceparent` (version `00`) in a server
  span named `message.accept`, `message.get`, `message.list` or `message.cancel`; an
  invalid or missing value starts a new trace.
- Migration 229 stores the admitting span's `traceparent` on `core.message_bindings`
  (native) and `core.message_outbound` (external). The value is checked against the W3C
  format, cannot change after insert, and is never part of the intent hash, the
  destination fingerprint or an authorization decision.
- Each delivery attempt, including one that recovery recreates, runs in a
  `message.deliver` span that is a child of the stored context, and hands its
  `traceparent` to the adapter as `delivery.traceparent`, in the fifth argument of
  `acceptOrInspect` beside `receipt`. A row written before migration 229 has no stored
  context; its attempts start a new trace and are delivered normally.
- `GET /v1/messages/{taskId}` and cancel responses carry
  `x-agentdb-message-traceparent` with the stored value of the task's latest message.
- `POST /v1/messages` responses carry `x-agentdb-message-replay: true` when the
  identity already existed and `false` for new work, for native and external
  recipients. The response body is unchanged.
- `x-agentdb-correlation-id` and `x-agentdb-request-id` are handled as before; a native
  admission's `message.accepted` event keeps the supplied correlation ID.

Migration 229 adds new signatures of `core.bind_message` and
`core.enqueue_message_delivery` with a trailing `trace` argument. The previous
signatures still work and store NULL, so a host on the previous release keeps running
during an upgrade. `core.lock_message_recovery` also returns `traceparent`. A partial
index on `core.message_outbound (tenant_id, principal_id, created_at) WHERE
outcome='pending'` serves the backlog check and the metrics query.

## Timeouts

Order the delivery timeouts so a slow partner produces an ordinary error reply and not
a process kill: the peer child's timeout is below the adapter's `requestTimeoutMs`, and
`externalLimits.timeoutMs` is at least the adapter's `requestTimeoutMs` (for example
8,000, 9,000 and 10,000 ms).

## Delivery receipts

Receipts are signed with ML-DSA-65 (FIPS 204): `alg` is `ML-DSA-65`, `signature` is the
base64url of the 3,309-byte signature, and the signed bytes are the RFC 8785 form of the
receipt without `signature`. `verifyReceipt` accepts nothing else: Ed25519, ML-DSA-44
and any other algorithm or key type are refused. The canonical form, the `kid`
allowlist and the purposes are unchanged. ML-DSA in `node:crypto` needs Node.js 24.6 or
later, so AgentDB requires `>=24.6 <25`.

Create the signing key with OpenSSL 3.5 or later and keep it outside source control:

```sh
openssl genpkey -algorithm ML-DSA-65 -out receipt-signing.pem
openssl pkey -in receipt-signing.pem -pubout -out receipt-signing.pub.pem
```

Point `receiptSigning.privateKeyFile` at the private key. Give recipients the public
key as a JWK in the form used for token keys (`kty` `AKP`, `alg` `ML-DSA-65`, `pub`):
`createPublicKey(pem).export({ format: 'jwk' })` from `node:crypto` produces it. A
recipient that cannot verify ML-DSA-65 receipts is refused; there is no classical
fallback.

## Cost control

Migration `000240__message_spend_budgets` adds budgets for native message admissions.
It builds on migration 190: the run's admission cap in `core.run_model_spend`, the
reviewed price versions and the `numeric(24,12)` decimal rules. AgentDB records and
limits spend; it does not invoice or bill. Usage is metered per tenant and charged to
the caller's tenant.

### Setting budgets

A budget belongs to a caller (tenant and principal) or to a whole tenant (principal
`NULL`), covers a UTC `day` or `month`, and holds a decimal amount in the currency of
the installation's `model.spend.v1` policy. A tenant administrator sets it in a tenant
request:

```sql
SELECT core.put_message_spend_budget(
  '22222222-2222-4222-8222-222222222222', -- principal, or NULL for the whole tenant
  'month', 'EUR', '250.00',
  '40.00', 3600                            -- optional spike amount and window (seconds)
);
```

Calling it again for the same principal and period replaces the amount and raises the
revision. Every change writes a `message.budget_changed` audit event. A caller with no
applicable budget can spend nothing: its admissions are refused with
`budget_exhausted`.

### Reserve and settle

Inside the admission transaction, after the native run is admitted and before the
message is bound, `core.reserve_message_spend(run)` locks every applicable budget (the
caller's and the tenant's) and adds the run's admission cap to the period's use. If any
budget cannot cover it, the admission fails with `budget_exhausted` and rolls back: no
binding, no job, no run, no model call. Racing admissions serialize on the budget rows,
so only one can take the last of a budget. A replayed identity reserves nothing; a
continuation reserves its own run's cap.

When the run reaches `succeeded`, `failed` or `cancelled`, its reservation becomes the
run's settled spend plus any spend still unresolved, and the rest is released.
Uncertain calls therefore stay held until migration 190's reconciliation resolves them;
each resolution settles again. Settling is a recomputation, so settling twice changes
nothing.

### Suspension

A budget may set `spike_amount` and `spike_window_seconds`. When a caller's reserved and
settled spend inside the window plus the new run's cap would pass the spike amount, the
admission is refused with `caller_suspended`. The suspension is recorded in its own
transaction after the refused admission rolls back, so it survives the refusal, and it
writes a `message.caller_suspended` audit event. Every later admission from that caller
is refused the same way until a platform administrator lifts it with a reason, in a
platform request:

```sql
SELECT core.lift_message_spend_suspension(tenant_id, principal_id, 'spike reviewed');
```

Lifting writes a `message.suspension_lifted` audit event.

### Error codes

| Code               | HTTP | Body               | Header                                                            |
| ------------------ | ---- | ------------------ | ----------------------------------------------------------------- |
| `budget_exhausted` | 429  | `retryable: true`  | `retry-after`: seconds until the exhausted budget's period resets |
| `caller_suspended` | 403  | `retryable: false` | none                                                              |

Both codes join `ERROR_CODES`. Only the OpenAPI document changes, so migration 240
publishes its new digest; the SDK and the Python client are unchanged.

### Logs and metrics

The message host writes one JSON line (`msg` `message_spend`) per reservation, refusal
and recorded suspension. Each line carries tenant, principal, recipient, message ID,
task ID, context ID, amount and currency, and never input, results or prompts.
Settlements and lifts happen in the database and appear as audit events and in the
series below. The metrics endpoint adds:

- `agentdb_message_spend_reserved_total{currency}` and `agentdb_message_spend_settled_total{currency}`;
- `agentdb_message_budget_refusals_total{reason}` (`budget_exhausted`, `caller_suspended`);
- `agentdb_message_suspensions_total` and `agentdb_message_suspended_callers`;
- `agentdb_message_budget_used_ratio{tenant_id,principal_id,period}` for at most 1,000
  budgets.

These come from the same periodic read-only query as the other host metrics, once per
delivery principal's tenant.

Only native recipients reach a model through messaging. Before an external recipient
whose operation reaches a model is enabled, give its callers a budget.
