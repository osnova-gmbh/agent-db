# Gateway to AgentDB batching

Status: design note, not decided. Written 2026-12-11 for the pilot throughput work
(thread T119).

## What exists

- The cogit-core gateway (`packages/agent-messaging/go`) sends one HTTP request per message:
  `POST /v1/messages` (`backend.go`, `Accept`), authenticated with the credential of the
  caller the message belongs to (a tenant and principal per request).
- The AgentDB message host already batches behind that request: concurrent admissions are
  collected for `admitWindowMs` (2 ms) and sent to `core.admit_message_batch` in one
  transaction, up to `admitBatch` (128). The pilot averaged about 2.4 messages per call.
  Claim and settle are batched by the dispatcher.
- `core.admit_message_batch` already takes up to 1000 messages and returns one status per
  entry (`accepted`, `replay`, `conflict`, `invalid`, `overloaded`...), so the database
  side does not change.

## What per-request batching could save

Per message, the HTTP path costs: the host's HTTP parse, authentication
(`resolve_request_principal`, 0.33 ms PG) and JSON handling, and on the gateway the
client request and TLS to the host. On the pilot that is part of the host's 0.70 cores
(about 2.5 ms per message at 283 msg/s) and of the gateway's 0.45 cores. The Postgres
side of an admission is already shared by the host's window. The upper bound on the
saving is therefore the HTTP, authentication and JSON share of those two processes, at
most roughly a fifth of the box's CPU, and only if the batch is large. It does not touch
claim, settle or the 5.7 ms of Postgres CPU per message.

## The limit that decides it

A request carries one caller's identity, and identity is never cached or pooled across
callers (revocation must stay immediate). A batch can therefore only hold messages of one
caller. The gateway's A2A `message:send` is synchronous: the client waits for the task
view. The gateway can only gather messages that are concurrently in flight for the same
caller. With 50 callers that each send one message at a time the batch size is 1 and
nothing is saved, while the wait for a batch window adds latency. Batching pays only for
callers with many concurrent sends (an agent fanning out), and the pilot's per-caller
concurrency distribution is not known yet. Measure it first (see "Before building").

## Scope if it is built

AgentDB:

- A new operation `POST /v1/messages:batch` (contract `catalog-operations`, OpenAPI,
  generated SDKs and the Python client, `docs/openapi.json`): request
  `{ messages: MessageIntent[] }` with 1 to `maxBatch` entries, response one result per
  entry in order: the `MessageTask` or an error object with the same codes as the single
  operation. HTTP 207-style: the request status is 200 when the batch was processed, the
  entries carry their own status. Per-entry validation errors do not fail the batch.
- Host: map entries onto the existing batch admission (they join the same window, so
  batches from several requests still merge). One authentication and one capability check
  per request instead of per message. Size limits: entries, total bytes, and the existing
  per-caller backlog bound, enforced exactly as today.
- Idempotency, replay and conflict handling per entry are unchanged: they live in
  `admit_message_batch`.
- A forward-only migration is not needed; the database function is unchanged.

Core (gateway):

- A per-caller micro-batcher in front of `Accept`: collect sends of one caller for at most
  `batchWindowMs` (configurable, 0 = off, default off) or `batchMax` entries, send one
  `POST /v1/messages:batch`, fan the per-entry results back to the waiting A2A requests.
  The A2A contract is unchanged; only the gateway's backend call changes.
- Failure semantics: a transport error before the response leaves every entry unknown;
  because `messageId` is idempotent, each entry is retried as before. A 4xx on the whole
  batch applies to all entries.
- Slot pools: `writeConcurrency` counts requests to the backend, so batching lowers the
  slots needed (Little's law in `config.go`), and the sizing comment must be updated.
- Metrics: batch size histogram, batch wait, and per-entry outcome counters, so the gain
  is visible without a new load test.

## Before building

1. Count, from the gateway's request metrics on the pilot, the number of concurrently
   in-flight sends per caller at the current load. If the p95 is below about 4, stop.
2. Measure what the HTTP path really costs: run the pilot with `requestLog: "problems"`
   (cogit-core PR #247) and profile the host (`perf record -g` on the Node process) to
   get the authentication and JSON share per message. The saving cannot exceed it.
3. Prototype only the gateway side against the existing host to see the effect of the
   window on latency before adding an endpoint.

## Recommendation

Do not build it yet. The Postgres CPU per message (5.7 ms of about 13 ms of box CPU per
message at the pilot's rate (3.66 cores at 283 msg/s)) and the remaining items in `docs/message-postgres-cpu.md`
(`begin_request`, the backlog triggers, the RLS functions) are larger and need no contract
change. Revisit batching if the measurement above shows callers with real per-caller
concurrency.
