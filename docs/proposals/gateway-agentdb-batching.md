# Gateway to AgentDB batching

Status: **decided: not now** (Next-4 of the pilot throughput work, thread T119,
2026-12-11). Batching stays possible. The design below is the one to build if the
revisit criteria are met. No code, contract or migration changes with this note.
**Build work is dropped until the pilot measurements below are in.**

## In short

- **AgentDB:** a new `POST /v1/messages:batch` (contract, OpenAPI, SDKs, Python client).
  The host authenticates once per request and feeds the entries into its existing
  admission window. `core.admit_message_batch` doesn't change, and no migration is needed.
- **Core:** an optional per-caller micro-batcher in front of `HTTPBackend.Accept`
  (`batchWindowMs`, off by default) that falls back to single requests on a 404. Each
  entry's result goes back to its waiting A2A request.
- **Gain:** at most about 1.4 ms of CPU per message, times `1 - 1/B`. B is the number of a
  caller's sends that land in one window. Today B is 1.

## Measurements that decide it

All of these come from the pilot (`docs/runbooks/message-load-pilot.md`). None can be
taken locally, because they depend on real callers and on the pilot's journald and
processes.

| Measurement                                                                    | Runbook step, file                                                           | Build batching only if                                                    |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Sends in flight per caller on production traffic                               | 7, `07-caller-inflight-production.json` (`inflightPerCallerAtSend.p95`)      | p95 ≥ 4                                                                   |
| Share of sends that a 5 ms per-caller window would put in batches of 4 or more | 7, same file (`batchSizeByWindowMs.5.shareOfSendsInBatchesOf4OrMore`)        | a material share, about 25% or more                                       |
| HTTP, authentication and JSON share of box CPU per message                     | 1 (`01-perf-admit.txt`, host and gateway symbols) and 4b (`04b-box-cpu.txt`) | ≥ 25% of box CPU per message, after the Postgres items in slots 341–349   |
| Gateway log cost at INFO                                                       | 3 (`03-requestlog-*.txt`)                                                    | (context: if `problems` saves a lot, that is the cheaper per-request cut) |

If the first two rows fail, the gain is 0 whatever the third row shows.

## Decision

Don't add several-messages-per-request batching between the cogit-core gateway and the
AgentDB message host now. The reasons:

1. **There is no batch to form on today's traffic.** A request carries one caller's
   identity, so a batch can hold only one caller's messages. At the pilot's rates each
   caller has far less than one send in flight, so the batch size is 1 and nothing is
   saved (see [Batch size](#batch-size-the-limit-that-decides-it)).
2. **Even with full batches, the gain is smaller than the work that remains in
   Postgres.** The per-request costs that batching removes are at most about 1.4 ms of
   CPU per message on the local stack. The three remaining Postgres items take about
   4.2 ms per message on the same stack and need no contract change (see
   [Expected gain](#expected-gain-from-local-measurements)).
3. **It spans both repositories and the public contract.** It touches the OpenAPI, the
   SDKs, the Python client, the gateway and the host, and it adds new partial-failure
   semantics (see [Risks](#risks)).

## Revisit when

Build it if both of these hold on the pilot:

- **Callers run concurrent sends.** The gateway's metrics show callers with several sends
  in flight at once (p95 of at least 4), and those callers carry a material share of the
  traffic. A typical case is an agent that fans out to many recipients.
- **The HTTP path is a large share of the cost.** After the Postgres items below
  (slots 341-349) and the off-box load runs, the HTTP, authentication and JSON work of the
  host and gateway is at least a quarter of the box CPU per message.

## Batch size: the limit that decides it

Batching saves per-request costs in proportion to `1 - 1/B`, where B is the number of
messages per request. Because a request carries one identity, B counts the sends that one
caller has in flight within the batching window. Identity is never cached or pooled
across callers, so that revocation stays immediate. A2A `message:send` is synchronous,
and every send waits for its task view.

- **Closed-loop callers** (`run-348.sh`, and today's agents) send one message at a
  time, so B = 1.
- **Open-loop, fixed rate** (`run.mjs --rate`, 50 callers): at 300 msg/s each caller
  sends 6 msg/s. With a 5 ms window, a caller averages 0.03 sends in flight, so B ≈ 1.
  A caller would need about 800 msg/s of its own before a 5 ms window fills a batch of 4.
- The host already merges concurrent admissions from all callers into one
  `admit_message_batch` call (`admitWindowMs` 2 ms, about 2.4 messages per call on the
  pilot). The Postgres admission work is therefore already shared. Batching would add
  only the HTTP and authentication share.

## Expected gain (from local measurements)

These figures come from the local 4 vCPU sandbox, which runs all components on one box
(`docs/message-postgres-cpu.md`, gateway path after #348, profile after migration 340).
They are milliseconds of CPU per delivered message.

| per-request cost that batching divides by B                   | 64 clients | 4 clients | source                                                |
| ------------------------------------------------------------- | ---------: | --------: | ----------------------------------------------------- |
| PG `resolve_request_principal` (one per HTTP request)         |       0.33 |      0.33 | profile after 340                                     |
| message host, all of it (an upper bound for its HTTP share)   |       0.68 |      2.33 | gateway path table                                    |
| gateway backend call (an estimate: half of the gateway's CPU) |      ~0.40 |     ~0.62 | gateway path table: 0.81 / 1.24 for the whole gateway |
| **upper bound per request**                                   |   **~1.4** |  **~3.3** |                                                       |

The gateway's other half stays per message whether or not there is batching. That half
covers inbound TLS, the A2A parse and the caller's authentication. The host's figure
also includes the dispatcher and the delivery to the peer, so it overstates the host's
HTTP share. At 4 clients it is inflated further by fixed per-process work spread over
fewer messages.

The upper bound of the saving at 64 clients:

- B = 1: 0. This is the pilot's traffic today.
- B = 4: up to 0.75 × 1.4 ≈ 1.05 ms of about 3.8 ms of box CPU per message
  (PG 1.88, host 0.68, gateway 0.81, peer 0.46). That is at most about 27% of the CPU, or
  at most about +35% throughput while the box is CPU-bound. A realistic figure is about
  half of that, because the host's figure is an upper bound.
- B = 16: up to about 1.3 ms, close to the per-request total.

On the pilot (283 msg/s, about 13 ms of box CPU per message, 4 callers in a closed
loop), B is 1, so the gain is 0. The work that is still open is larger, needs no contract
change, and helps every caller, including callers with B = 1:

| item (local, ms per message)                 | ms/msg | change                                     |
| -------------------------------------------- | -----: | ------------------------------------------ |
| `core.begin_request` (three transactions)    |   1.49 | migration in 341-349                       |
| `count_message_backlog` statement triggers   |   1.49 | migration in 341-349                       |
| RLS `message_owner_*` (27.6 calls)           |    1.2 | migration in 341-349                       |
| load generator on the box (pilot ~0.8 cores) |   ~2.8 | Next-3: load from off the box (runbook §4) |

A cheaper gateway-only step exists that needs no contract change, but it has not been
measured yet. `HTTPBackend.credential` opens and decodes the credentials file on every
backend call (`ReadJSON`). The gateway could cache the decoded file and re-read it when
its size or mtime changes. Token rotation would still take effect on the next request,
and AgentDB identity would still not be cached. Measure it with the
`requestLog: "problems"` run before deciding.

## Scope if it is built

AgentDB:

- **New operation** `POST /v1/messages:batch`. It goes into the contract
  (`catalog-operations`), the OpenAPI, `docs/openapi.json`, the generated SDKs and the
  Python client.
  - Request: `{ messages: MessageIntent[] }` with 1 to `maxBatch` entries (default 64).
  - Response: one result per entry, in order: the `MessageTask`, or an error object with
    the same codes as the single operation.
  - The request status is 200 when the batch was processed, and each entry carries its
    own status. A per-entry validation error doesn't fail the batch. A body that is
    malformed or too large fails the whole request with a 4xx.
- **Host.** It authenticates once and checks capability once per request, then feeds
  the entries into the existing admission window, so batches from several requests
  still merge.
  - Limits: number of entries, total bytes, and the per-entry payload limit. The
    per-caller backlog bound is enforced per entry, exactly as today. When it is
    exceeded, the affected entries get `overloaded`, not the whole request.
- **Database.** `core.admit_message_batch` already takes up to 1000 entries and returns
  one status per entry (`accepted`, `replay`, `conflict`, `invalid`, `overloaded`).
  Idempotency, replay and conflict handling stay inside it. No migration is needed. If
  one turns out to be needed, reserve the slot block in its own PR first (forward-only).

Core (`packages/agent-messaging/go`):

- **Micro-batcher.** A per-caller micro-batcher sits in front of `HTTPBackend.Accept`
  (`backend.go`). It collects one caller's sends for at most `batchWindowMs` or
  `batchMax` entries and sends one `POST /v1/messages:batch`. It then hands each entry's
  result back to the waiting A2A request.
  - Settings: `batchWindowMs` is 0 (off) by default.
  - Fallback: if the host answers 404 for the operation, the batcher falls back to
    single requests.
  - The A2A contract doesn't change.
- **Failure semantics.** A transport error or timeout before the response leaves every
  entry unknown. Each entry is retried, which is safe because `messageId` is idempotent
  and the intent hash detects conflicts. A 4xx on the whole batch applies to every entry.
- **Slot pools and rate limiting.** `writeConcurrency` counts requests to the backend,
  so batching lowers the number of slots needed. The Little's-law sizing comment in
  `config.go` has to be updated. `ratelimit.go` and the payload limit must count entries,
  not requests.
- **Observability.** Add a batch-size histogram, the batch wait, and per-entry outcome
  counters. Each message keeps its own server span and correlation id. The single
  `agentdb.messages:batch` client span links to all of them. `requestLog` reports
  per entry.
- **Post-quantum.** The gateway-to-host TLS, the caller authentication and the message
  signing don't change.

## Risks

- **Latency.** The window adds up to `batchWindowMs` to every send that waits for
  company. At B ≈ 1 it is pure loss, which is why the default is off. Head-of-line
  blocking: one slow entry, such as a lock wait on the per-caller backlog row, delays
  the whole batch's response.
- **Partial failure.** A timeout on one large request turns many sends into unknowns
  and retries at once, which amplifies an overload. Keep `batchMax` small and jitter the
  retries.
- **Fairness.** One fan-out caller can fill admission windows. The host's `admitBatch`
  cap (128) and the per-caller backlog bound limit this, but the fan-out caller's
  latency improves at the others' expense. Test it with mixed traffic.
- **Contract surface and versioning.** There is a new public operation in two
  repositories, plus SDKs and the Python client. Gateways must work against hosts
  without the operation (404 → single), and hosts must keep the single operation.
- **Revocation.** It is checked once per request. Entries in a batch are admitted under
  the identity that was valid when the request began, the same as one request in flight
  today. Nothing is cached across requests.
- **Measurement.** The gain shows only when per-caller concurrency is present. A
  closed-loop load test with one send per caller can't show it. Testing it needs an
  open-loop, fan-out profile (several sends per caller in flight), and that profile
  doesn't exist in `run.mjs` yet.

## Before building (if the criteria are met)

1. Get the per-caller in-flight distribution from the gateway's metrics on the pilot.
2. Profile the host (`perf record -g` on the Node process) with `requestLog: "problems"`
   to get the actual authentication and JSON share per message. The saving can't exceed
   it.
3. Prototype the gateway side first, sending the batch as parallel single requests, to
   measure what the window costs in latency before adding the endpoint.
