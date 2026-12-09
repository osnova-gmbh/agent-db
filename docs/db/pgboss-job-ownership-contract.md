# P0: pg-boss job ownership contract

Baseline: `origin/main` at `c00dec833007efac478f28c23ba58f221e3e78b` on
2026-09-23. This contract implements the direction in
`cogit-library/docs/plans/pgboss-job-ownership.md`. The local `cb9250d` commit
is an unrelated, unmerged provider/artifact fix and is excluded from this branch.
The source type contract is `packages/contracts/src/queue-delivery-contract.ts`.

## Proven package and topology

- Keep `pg-boss@12.27.0`, schema 37, PostgreSQL 17, Node 24 (24.6 or later). The package pin
  remains exact in `packages/queue-pgboss/package.json` and
  `packages/queue-boundary/package.json`; no upgrade is required.
- `node scripts/pgboss-capability-proof.mjs` uses a disposable real PostgreSQL
  Compose project. It proves `send(..., { db })` and `complete(..., { db })` share
  a caller transaction with a protected `core` command. Both rollback and commit
  were observed. It also exercises `touch`, `fail`, and `cancel` with `{ db }`,
  including cancellation rollback. The script reads installed package metadata,
  checks PostgreSQL `server_version_num`, and verifies Node 24. The API and
  coordinator configurations use the same database
  name; separate pools do **not** share a transaction. Admission and each atomic
  handoff must use one checked-out PostgreSQL connection.
- The proof's transaction role is `agentdb_queue_api`. It can execute one
  allowlisted `core` SECURITY DEFINER fixture function after `GRANT USAGE ON
SCHEMA core`, while direct `SELECT` on the protected table is denied. A1 must
  grant only the required core admission/evidence/settlement bridge functions
  to the queue transaction roles, never protected-table DML, ownership,
  `BYPASSRLS`, or blanket function execution. Core functions must establish and
  validate request/tenant context on that same connection. The API's ordinary
  `agentdb_api` pool remains for core-only reads/commands.
- A1's additive migration grants `USAGE` on `core` and `EXECUTE` on each named
  bridge function to `agentdb_queue_api` (and only the coordinator-specific
  bridge functions to `agentdb_queue_coordinator`). Each bridge function is
  owned by `agentdb_owner`, is `SECURITY DEFINER`, has a fixed safe
  `search_path`, validates the authenticated request context and tenant, and
  receives only bounded IDs/values. The queue roles remain non-owner, cannot
  `SET ROLE` to either owner, and get no direct core-table privilege. The
  existing pg-boss grants give them schema DML needed by the library but no
  DDL. pg-boss tables have no per-tenant SQL grant boundary, so the HTTP server
  must enforce queue selection before every fetch and follow-up operation.
- Run pg-boss supervision and cron on the designated coordinator instance. API
  instances use `migrate:false`, `createSchema:false`, `supervise:false`, and
  `schedule:false`. The queue migrator alone changes pg-boss schema objects.

## Delivery authority

The real fetched pg-boss job ID is a UUID and is **not** the stable business key
or the old deterministic `queue_dispatches.job_id`. Persist it separately.
For 12.27.0, one delivery is `(queue name, job ID, retry_count)`. `retry_count`
starts at zero and increments on redelivery. A random attempt credential is
issued only after a successful fetch and stored as a hash with that exact tuple,
the authenticated worker, tenant, pool, and business target. Never accept a
client-selected tenant, queue, pool, job ID, or retry count as routing authority.

For every heartbeat, evidence/action write, completion, failure, cancellation,
or handoff, the server must validate the attempt credential, worker, and target;
lock the actual `pgboss.job` row on the same database transaction; compare its
`name`, `id`, `state`, and `retry_count` columns; and check the pg-boss
`started_on + expire_seconds` and optional `heartbeat_on + heartbeat_seconds`
deadlines with the database clock. Invoke the corresponding supported pg-boss
method with `{ db }` on that same connection and require `affected === 1`.
Recheck the original expiration and heartbeat deadlines immediately before the
mutator and again before commit; if business work consumed the remaining time,
roll back both the core write and queue mutation. A new `touch` must not make
an already expired old heartbeat valid retroactively. Keep the transaction
short, and never do external I/O while it is open.
For business mutations, call the narrow core SECURITY DEFINER function in the
same transaction. Expired, retried, cancelled, or completed deliveries fail
closed. The copied `leaseExpiresAt` value in current HTTP resources is advisory
only and cannot authorize a mutation. Never use `complete(...,
{ includeQueued:true })` for an ordinary worker acknowledgement.

The real-Postgres proof rejected an old delivery both after its deadline but
before supervision and after redelivery. It also demonstrated the hazard:
plain `pg-boss.touch(queue, oldJobId)` affected the **new** active delivery.
The installed package's native touch/complete/fail SQL checks only name, ID,
and active state; it has no delivery-generation compare-and-swap argument.
Therefore the guarded transaction is mandatory. An attempt token plus a copied
deadline alone is insufficient.

The A1 transaction order is: (1) authenticate and select an authorized queue;
(2) `BEGIN` on one queue-role connection; (3) establish/verify core request
context; (4) lock the named `pgboss.job` row with `FOR UPDATE`; (5) validate
the exact columns above, tenant/pool/business target, and stored token hash;
(6) run the narrow core business command and recheck the original deadlines;
(7) call pg-boss with `{ db }` and require one affected row; (8) recheck the
original deadlines and `COMMIT`. On any mismatch or exception, roll back.
Admission uses the same connection: run the core admission command, call
`send(..., { db })`, save the returned real job ID next to the stable business
key, then commit. The real-Postgres test rejects stale touch, complete, fail,
and a protected business write before supervision and after redelivery.
It also makes a business write, crosses the pg-boss deadline while holding the
transaction, and proves the write rolls back without settling the job.
Separately, it lets a real 10-second heartbeat window lapse while the maximum
execution expiration remains in the future, then rejects stale operations
before and after pg-boss supervision/redelivery.

## HTTP and business outcomes

- The server selects an authorized queue from tenant, worker pool, deployment,
  and job kind **before** `fetch`. Do not fetch from a shared queue and discard
  a foreign job afterward. The fetched payload supplies only a bounded,
  concrete target ID; resolve and authorize it in core.
- Return `jobId`, `deliveryGeneration` (the fetched `retry_count`), stable
  `businessKey`, `attemptId`, and a one-time random attempt token in a claim.
  Keep the internal queue name and database credentials out of HTTP and SDK
  contracts. Existing execution-scoped artifact/action APIs remain usable after
  their attempt authority is rebound.
- `completed`: save the durable result and acknowledge that delivery.
  `retryable_failure`: call pg-boss fail and let its retry policy decide delay,
  budget, and terminal failure. A total of three attempts means `retryLimit:2`.
  `waiting` or `review_required`: save durable business state and complete the
  current job; the later event creates a successor. `cancelled`: persist business
  cancellation and cancel/complete the applicable queue job under the same
  authority. A queue acknowledgement is never proof of booking/payment.
- A successor uses a durable unique key `(tenantId, businessKey, transition,
transitionVersion)`, independent of pg-boss singleton windows or retention.
  State change and successor enqueue commit together. Redelivery checks the
  durable transition/effect before any external write. Unknown provider results
  create reconciliation work; a write is repeated only after read-back proves
  `not_applied`.
- pg-boss alone controls delivery eligibility, concurrency, heartbeat,
  expiration, retries, retry delay, and dead-letter routing. Historical dispatch
  and attempt rows may remain for audit or a rebuildable status projection.
  No old scheduler, lease expiry, replacement dispatch, or processing `retry_at`
  path may execute a job after cutover.

For an explicit final failure, the queue transaction projects `work.dead`, a
normalized retry-budget signal, case attention when applicable, and task
settlement before failing the pg-boss delivery. If pg-boss supervision itself
ends a delivery without another worker request, a fetched exclusive maintenance
job reads only terminal `pgboss.job.state='failed'` rows and applies the same
projection once. It does not inspect the old lease clock or enqueue a retry.
Parking a live fetched attempt requires its current checkpoint; without a
pending wait, it binds one successor in the same transaction and carries the
remaining queue attempt budget. Same-key settlement replay returns the prior
receipt without creating a second successor.

## Producer and scheduler inventory at P0

| Existing path                                                                                | Current behavior                                                                          | Target classification                                                                |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `core.cmd_accept_query`, intake triage, `core.cmd_admit_processing_intake`                   | Create run/work/dispatch and outbox publication; processing stores independent retry time | pg-boss producers in the admission transaction                                       |
| Task creation, dependency settlement, explicit resume, wait satisfaction, signals            | Materialize or resume work/continuations through core dispatch/outbox                     | pg-boss continuation producers with stable transition keys                           |
| `core.cmd_redrive_dead_work`, processing requeue                                             | Create replacement dispatch or reset processing eligibility                               | explicit authorized pg-boss redrive/new job producers; no automatic core retry clock |
| `services/api` worker claim and `core.cmd_claim_work`                                        | Can select eligible core dispatch without a fetched queue job                             | obsolete claim selection; handler admission must require fetched job                 |
| `services/coordinator/src/publish.ts` and outbox family                                      | Publish job after core transaction                                                        | obsolete publication mechanism once transactional enqueue covers all producers       |
| Coordinator `timers` family and `core.cmd_claim_due_timers`                                  | Poll due timers and create continuation work                                              | pg-boss scheduled/delayed producer                                                   |
| Coordinator `stale_attempts` and `core.cmd_expire_stale_work_attempts`                       | Expire core lease and create replacement dispatch                                         | obsolete queue mechanism; pg-boss supervision owns expiration                        |
| Coordinator `queue_reconcile`                                                                | Repair missing/duplicate jobs from core dispatch state                                    | obsolete queue repair; retain read-only drift/recovery diagnostics if needed         |
| Coordinator `action_dispatch` / `action_reconcile` and `services/coordinator/src/actions.ts` | Poll, claim, and call provider or read-back                                               | handlers invoked by concrete pg-boss jobs                                            |
| Coordinator `artifact_orphans` and projection rebuild                                        | Poll maintenance claims                                                                   | pg-boss scheduled maintenance handlers; business safety checks remain                |
| Coordinator `compatibility`                                                                  | Periodic compatibility telemetry                                                          | pg-boss scheduled maintenance handler or readiness probe                             |
| `core.processing_items` retry fields and `eligible_at`                                       | Decide retries/claim eligibility independently                                            | business audit/projection only after migration; no execution authority               |
| Current `packages/queue-pgboss` adapter                                                      | Fetches arbitrary queue; id-only touch/complete/fail; publisher uses singleton key        | replace with server-selected queue and guarded delivery operations in A1             |

## Migration ownership and consumer handoff

The highest merged core migration at this baseline is `000114`. One AgentDb
owner serializes all subsequent core migrations, queue grants, generated
contracts, and lockfile changes for A1, A2, and C1. The owner assigns the next
free number after refreshing remote and reviewing concurrent PRs; downstream
agents must not independently claim `000115` or edit an applied migration.
Open PRs #221 and #222 existed during P0; #222 also edits contract surfaces.

S1 can close without an SDK change if its current `WorkOutcome` maps to the
outcomes above. R1 consumes the candidate A1 HTTP contract, not this type file
alone. L1 waits for A2 and R1. C1 must preserve identities, retry budgets, and
completed effects, and must never restart old claimers during rollback.

## A2 transaction topology revision

A2 captures dispatches produced by existing nested core commands, including
commands that use savepoints. The producer and `pg-boss.send(..., { db })` must
run on the same checked-out connection. Production starts the request as
`agentdb_api` or `agentdb_coordinator`, records a transaction-local random
nonce, executes the core command, then uses a fixed `SET LOCAL ROLE
agentdb_queue_api` or `agentdb_queue_coordinator` to bind only the nonce-tagged
targets and enqueue jobs. The role reset is automatic at transaction end.
Unbound tagged work fails at the deferred commit fence. Queue outage rolls back
the core command and job together.

This changes the P0 role assumption above: the two core login roles receive
`SET TRUE, INHERIT FALSE` membership in their corresponding queue role. Normal
core statements cannot inherit pg-boss privileges, but possession of either
core login credential permits an explicit `SET ROLE` and pg-boss DML. Treat
these credentials as queue-privileged secrets. This is a wider credential trust
boundary than the P0 queue-origin fixture. A second queue connection cannot
join the caller transaction, and migrating every existing generic core command
to a queue-origin pool would require broad new core function grants. The
runtime role switch is a static string, never interpolated from a request;
neither queue role owns pg-boss or core tables, has DDL/BYPASSRLS, or can
assume an owner role. Security tests assert direct queue access is denied
before the switch, allowed only in the local role scope, and denied again
after commit/rollback. Unrelated login roles cannot switch to either queue
role. The core bridge EXECUTE allowlist remains exact.

Action dispatch and reconciliation use trusted global coordinator queues
`agentdb.action.dispatch` and `agentdb.action.reconcile`. A review queue is
partitioned by tenant as `agentdb.action.review.<tenantId>`; an approver must
receive its tenant-authorized queue name from the server before fetch. Queue
payloads contain bounded selectors (`tenantId`, `actionId`, `kind`,
`transitionVersion`) and never grant authority alone. Core validates the
fetched job ID, queue name, state, retry generation and deadlines against the
durable action intent under row locks before minting a provider authority.

## A1 candidate handoff (2026-09-23)

A1 implements transactional admission for `POST /v1/queries` and
`POST /v1/processing-items/admit`, and queue-owned `POST /v1/worker/claims`.
The server derives a worker's authorized pool queue before fetching. A claim
keeps `contractVersion: agentdb.claim-resource.v1` and its existing top-level
`attemptId`, `generation`, `token`, `parentShape`, and `parents`. Queue-backed
claims also carry the typed `delivery` object:

```json
{
  "contractVersion": "pgboss-1",
  "jobId": "<pg-boss UUID>",
  "deliveryGeneration": 0,
  "businessKey": "<stable business key>",
  "attemptId": "<same as claim.attemptId>",
  "token": "<same as claim.token>"
}
```

`deliveryGeneration` is the fetched pg-boss `retry_count`; it starts at zero.
An empty authorized poll returns HTTP `204` with no body; the OpenAPI claim
operation declares both `201` and `204`, so the canonical Python client returns
`None` for no work.
`leaseExpiresAt` remains in the existing claim for compatibility and is
advisory for queue-backed work. The server validates the token against the
locked live job and its original deadlines for heartbeat, generic worker
evidence/artifact/action commands, and settlement. Pool membership and tenant
status are checked again on follow-up requests. A same-key claim retry by the
same authenticated worker recovers the active claim with a rotated token; a
different worker cannot recover it.

For `POST /v1/worker/attempts/{attemptId}/{heartbeat|park|complete|fail|processing-outcome}`,
repeat the exact body, attempt token, and `Idempotency-Key` after a lost
response. A committed terminal mutation returns its stored result, even after
the pg-boss job is terminal. This is the read-back for an uncertain HTTP
settlement; it does not repeat the business mutation or queue acknowledgement.
A heartbeat replay checks the current delivery and touches it again; an expired
or redelivered heartbeat returns `409`. `fail` on a processing item requires no
evidence artifact and consumes pg-boss retry budget; `processing-outcome`
`retry` requires finalized evidence. Run cancellation at
`POST /v1/runs/{runId}/cancel` cancels bound pg-boss jobs and core state in one
transaction, with ordinary command idempotency on replay.

New bound dispatches retire their legacy `queue.publication` row with delivery
evidence for the actual pg-boss job. Legacy outbox publishing, stale-attempt
expiry, and dispatch reconciliation continue only for **unbound** dispatches;
the bound paths cannot publish a second `agentdb.work` job or replace the
authoritative job. A2 must migrate task/continuation, timer, action, redrive,
and remaining maintenance producers before removing those selective legacy
paths. `parentShape: task` and `run_plus_task` remain valid claim shapes, but
A1 only binds query and processing admissions. C1 must bind or drain historical
dispatches and preserve processing attempt counts, business identities, and
completed effects during the cutover.
The A1 candidate is an integration checkpoint for R1, not a deployable release:
unbound task and continuation producers still use the legacy queue while the
production claim handler accepts only queue-bound pool jobs. Merge A1 and A2
through one AgentDb PR after A2 migrates those producers; do not deploy or
release the A1 checkpoint alone.

The canonical Python Runtime package is `clients/python-canonical`
(`agentdb-client==0.2.0`, import `agentdb_client`), generated from
`docs/openapi.json` with `node scripts/generate-python-client.mjs --quiet`.
Build a local wheel with `uv build --wheel --out-dir dist/python-canonical
clients/python-canonical` and pin its SHA-256. `PoolWorkerApi.claim_work`
returns `ClaimResource` with `delivery: QueueDeliveryClaim | None`; the
interim `clients/python/agentdb/generated.py` is a separate client.

## A2 tenant action review delivery

An approver uses a separate tenant client credential whose active principal has
an active tenant membership and the `action.approve` capability. An
`action.execute` grant alone cannot claim or decide reviews. The API derives
`agentdb.action.review.<authenticated tenantId>`; callers cannot select a
tenant, action, queue, or job at claim time.

`POST /v1/action-reviews/claims` takes `{}` and an `Idempotency-Key`. It returns
HTTP `201` with `{tenantId, actionId, transitionVersion, jobId,
deliveryGeneration}`, or `204` when the tenant queue is empty. Repeating the
same key while the fetched delivery is live recovers that exact claim. The
server locks the bound intent and actual pg-boss row before returning it.

`POST /v1/action-reviews/{jobId}/decision` takes
`{deliveryGeneration, decision}` where decision is `approve`, `reject`, or
`ignore`, plus a new `Idempotency-Key` and the same approver credential. The
caller must own the fetched generation. The action transition, dispatch
successor if approved, and pg-boss acknowledgement commit in one database
transaction. `ignore` records visible `review_required` attention and
acknowledges the review job; it does not consume repeated queue retries while
waiting for a human. An exact-key retry after a lost decision response returns
the committed ActionResource. An expired or redelivered generation returns
`409`; a revoked approver grant returns `403`, including on receipt replay.
Approved, rejected, or cancelled actions reached through existing authorized
routes cancel their now obsolete review job in the same transaction. Review
redelivery that exhausts the queue budget records `review_required` rather
than leaving a pending approval with a failed invisible queue row.
Review v1 has no heartbeat or explicit fail endpoint. A transient read error
leaves the delivery unacknowledged; its 900-second pg-boss deadline causes
bounded redelivery. The approver must finish each one-action policy check
inside that deadline and use a new claim key for the next poll.

## A2 Gmail scan and exact attachment delivery

The tenant administrator registers one immutable Gmail source with
`POST /v1/mailbox-sources` and `Idempotency-Key`:

```json
{
  "source": "gmail:<existing 64-hex library source hash>",
  "namespace": "<existing PDF namespace>",
  "checkpointKey": "<existing discovery checkpoint key>",
  "scannerPrincipalId": "<separate scanner principal UUID>"
}
```

The scanner principal must already have active tenant membership and the
`discovery.scan` capability. The response is HTTP `201` with `sourceId`,
`source`, `namespace`, and `checkpointKey`. Repeating the exact key and body
returns the same source. Source, checkpoint identity, and scanner binding are
immutable. AgentDb stores no Gmail credential. Registration creates a
tenant/source scoped exclusive `agentdb.discovery.scan.<tenant>.<sourceId>`
queue, a standard `agentdb.discovery.attachment.<tenant>.<sourceId>` queue,
one immediate scan job, and a five-minute pg-boss cron schedule. The registry,
initial job, and schedule commit in one transaction. Queue names are internal;
no HTTP request accepts a queue name or foreign tenant selector.

The authorized scanner uses `POST /v1/mailbox-sources/{sourceId}/scan-claims`
with `{}` and an `Idempotency-Key`. The server checks current tenant/source
binding before pg-boss fetch. HTTP `201` returns `{tenantId,sourceId,source,
namespace,checkpointKey,kind:"scan",jobId,deliveryGeneration,
checkpointVersion,checkpointState}`; HTTP `204` means empty. A same-key lost
claim response replays the original live claim, without fetching a second job.
The worker uses the existing library checkpoint semantics; the first claim
reports version `0` and `{}` when no checkpoint exists.

For a scan exceeding one minute, call
`POST /v1/mailbox-sources/{sourceId}/scans/{jobId}/heartbeat` with
`{deliveryGeneration}` and a request key. HTTP `200` returns `{jobId,
deliveryGeneration}`. This touches the live fetched job and checks the
original deadline. Heartbeats after expiry, redelivery, scanner revocation, or
source deactivation are rejected. The same route shape with `attachments`
instead of `scans` heartbeats an attachment delivery.

The scan submits a bounded batch to
`POST /v1/mailbox-sources/{sourceId}/scan-completions`:

```json
{
  "jobId": "<scan job UUID>",
  "deliveryGeneration": 0,
  "expectedVersion": 0,
  "state": { "historyId": "<library cursor>" },
  "attachments": [
    {
      "eventId": "<existing 64-hex library event hash>",
      "messageId": "<Gmail message ID>",
      "attachmentRef": "<exact provider attachment ID or MIME part ID>"
    }
  ]
}
```

The batch has at most 500 exact refs. The server compares the checkpoint
version and sends each previously unseen `(tenant,source,eventId)` attachment
job before acknowledging the scan. Checkpoint state, job sends/bindings, and
scan acknowledgement share one PostgreSQL transaction and one checked-out
queue role connection. Queue failure, stale delivery, or checkpoint conflict
rolls back all of them. A duplicate event with a different message/ref is an
idempotency conflict. HTTP `200` returns `{sourceId,checkpointVersion,
attachmentJobsQueued}`. Retrying the exact completion key after a lost response
returns the committed result without advancing the checkpoint again.

`POST /v1/mailbox-sources/{sourceId}/attachment-claims` takes `{}` and a key;
`201` returns `{tenantId,sourceId,source,namespace,kind:"attachment",jobId,
deliveryGeneration,eventId,messageId,attachmentRef}`, or `204` when empty.
The scanner calls the existing `intake_attachment(message_id, exact_ref)`
handler and preserves its source/event and PDF content identities. After
it verifies the provider ref and uploads/finalizes the source artifact, it
calls `POST /v1/mailbox-sources/{sourceId}/attachments/{jobId}/admit` with
`Idempotency-Key` and `{deliveryGeneration,admission}` where `admission` is
the existing processing-admit request. HTTP `202` returns the usual
`ProcessingItemResource`. The server locks the live fetched pg-boss job,
checks scanner claim ownership and exact `(source,eventId)`, and commits the
processing intake plus successor queue job on that same connection. It
rechecks the original queue deadline before commit. A registered mailbox
source is refused by ordinary `/v1/processing-items/admit`, including an
idempotency replay without a live attachment delivery. Artifact upload before
admission is idempotent staging; an expired delivery may leave an orphaned
artifact for ordinary artifact cleanup, but cannot create an intake or work.
After fenced admission commits, the scanner calls
`POST /v1/mailbox-sources/{sourceId}/attachments/{jobId}/complete` with
`{deliveryGeneration}` and a new key. HTTP `200` returns `{sourceId,eventId,
intakeId,processingId}`. The acknowledgement is refused until a durable
case-intake receipt `(tenant,source,eventId)` and processing link exist. An
exact-key retry returns the settled result; stale generations fail `409` and
revoked scanners fail `403`. Scan and attachment jobs have a 60-second
heartbeat window and 900-second absolute deadline, with bounded pg-boss retry.

Before registering a populated Gmail source, stop the old discovery process
and repeat Library `drain-uploaded --apply` until no checkpoint has a
non-null `source_artifact`. This one-shot drain admits already uploaded
sources using their saved verified artifact and existing identity, then
advances the old checkpoint by CAS. Registration rejects an undrained exact
checkpoint, preventing the fenced mailbox path from stranding that state.
