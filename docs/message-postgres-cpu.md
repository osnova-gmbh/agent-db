# Postgres CPU per delivered message

Where PostgreSQL spends its CPU on the external-message path (admit, claim, settle,
with authentication) and what migrations 290–293 and the matching code changes removed.
Measured with `scripts/message-load/` (`stack.mjs`, `run.mjs`, `ops.mjs`) on a local
PostgreSQL 17 stack with 4 callers and 20 000 retained messages per caller.

## Profile before the change (#346 head, migrations through 280)

`perf record -g -F 499` on all PostgreSQL backends for 10 s during `run.mjs` at 4 clients
(fixture path; 13 028 samples). PostgreSQL spent 13.1 ms CPU per delivered message at 4
clients, 7.2 ms at 16 and 3.3 ms at 64, the pilot's 8.7 ms lies between. Shares are
inclusive: one sample can count in several rows (for example `fmgr_sql` inside an
RLS initplan inside the executor), so the rows do not sum to 100%.

| where (perf, inclusive)                          | share of PG CPU | ms per message at 4 clients | cause                                                                                                                                                                                                                                     |
| ------------------------------------------------ | --------------: | --------------------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fmgr_sql`: SQL-language function bodies         |           27.0% |                         3.5 | `core.current_tenant_id()`, `current_principal_id()`, `current_scope()`, `message_owner_tenant()`/`_principal()` are `LANGUAGE sql SECURITY DEFINER`: never inlined, so every call parses and plans its body again                        |
| planning (`pg_plan_query`)                       |           19.3% |                         2.5 | the SQL functions above; pg-boss statements, sent unnamed with the queue name and batch size in the text (≈1.4 ms/msg in `pg_stat_statements` `total_plan_time`); `lookup_identity` and `list_active_memberships` (SQL functions as well) |
| RLS initplans (`ExecSetParamPlan`)               |           17.3% |                         2.3 | one initplan per policy per statement, each calling one of the SQL context functions                                                                                                                                                      |
| executor start (`ExecutorStart`, `ExecInitNode`) |           13.0% |                         1.7 | many small statements inside the PL/pgSQL batch commands                                                                                                                                                                                  |
| `AfterTriggerEndQuery`                           |            8.7% |                         1.1 | backlog and binding triggers (`count_message_backlog` 2.9 calls per message)                                                                                                                                                              |
| `ExecWithCheckOptions` (RLS `WITH CHECK`)        |            8.7% |                         1.1 | context functions again, per inserted or updated row                                                                                                                                                                                      |
| parse (`pg_parse_query`)                         |            5.9% |                         0.8 | pg-boss unnamed statements, SQL function bodies                                                                                                                                                                                           |
| commit (`CommitTransactionCommand`, `XLogFlush`) |            3.5% |                         0.5 | 3.66 transactions per delivered message                                                                                                                                                                                                   |
| permission checks (`object_aclcheck`)            |            2.5% |                         0.3 | per-call EXECUTE checks of SECURITY DEFINER functions                                                                                                                                                                                     |

Function calls per delivered message (`track_functions = all`): `current_tenant_id` 33,
`current_principal_id` 29, `message_owner_tenant` 23, `message_owner_principal` 23,
`rfc8785_jsonb` 8.7, `begin_request` 3.66, `count_message_backlog` 2.9. The ~20
`current_tenant_id()` calls reported earlier come from the RLS initplans of every
statement in the batch commands (one per policy per statement, migration 250), the
`WITH CHECK` clauses, `require_message_capability`, `claim_idempotency` and
`finish_idempotency`, and the message owner readers, which themselves called
`current_tenant_id()`/`current_principal_id()`.

Per call in a fresh statement: SQL `current_tenant_id()` 24.7 µs, SQL
`message_owner_tenant()` 31.7 µs, the same body in PL/pgSQL 8.4 µs.

Further findings from `pg_stat_statements`:

- `DELETE FROM core.request_contexts WHERE backend_pid = pg_backend_pid() OR
established_at < …` in `begin_request`: the `OR` has no index, so every transaction
  scanned the table (47 heap pages and 190 index pages for about 10 live rows): 0.15 ms per
  call.
- Authentication: `lookup_identity` 0.83 ms and `list_active_memberships` 0.5 ms per
  message, on two pool checkouts per HTTP request.
- 0.76 claim transactions per delivered message found no job: the dispatcher claimed a
  caller again after a claim that had already emptied its queue.
- pg-boss `fetch` spends about 0.45 ms scanning dead entries of the partial index
  `job_common_i5` (about 100 pages after 200 000 completed jobs). Not changed here: it is
  pg-boss's table and autovacuum tuning, see "Left open".

### Against the 0.93 ms database-only prototype

The prototype's source is not in this repository; what it did not pay for follows from
the profile above. It called the batch commands directly, so it had:

- no HTTP authentication: no `lookup_identity`/`list_active_memberships` round trips
  (≈1.3 ms/msg here);
- no request context per transaction, or one set once per session, so no `begin_request`
  insert and table scan (≈0.6 ms/msg at 3.66 transactions per message);
- no RLS-bound SQL context functions re-planned per statement (`fmgr_sql` 27% here);
- no empty claim transactions: one claim per batch it knew was there;
- larger batches: the pilot averages about 3 messages per admit, claim and settle, so
  every per-statement cost above is divided by 3, not by the prototype's batch size.

The durable parts (WAL, commit, the outbox rows, pg-boss rows, backlog accounting) are
the same on both paths.

## Changes

| #   | change                                                                                                                                                   | where                                                    |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 1   | request-context readers in PL/pgSQL (plans kept per session); message owner readers read the context row directly                                        | migration 290                                            |
| 2   | `begin_request` deletes its backend's rows by key; the one-hour sweep runs only when there were none                                                     | migration 291                                            |
| 3   | `core.resolve_request_principal`: identity and active memberships in one statement on one checkout, uncached                                             | migration 292, `principal-directory.ts`, `auth/scope.ts` |
| 4   | the dispatcher rests a caller after a claim that came back short, unless `wake()` named it during the claim                                              | `message-delivery-host.ts`                               |
| 5   | pg-boss SQL on the batch path as named prepared statements, at most 64 per connection                                                                    | `queue-delivery/transaction.ts`                          |
| 6   | spend poll: `agentdb_queue_api` may execute `core.tenant_visible`                                                                                        | migration 293                                            |
| 7   | host error classes: stale settlements carry `stale_attempt`, node-pg connection loss is `database`; every `host_error` line names a bounded `error_code` | `message-host-metrics.ts`, `message-host.ts`             |

Rejected after measurement (within the ±10% noise of this harness, or not worth the risk):

- a row-compare RLS policy with one initplan (`core.message_owner()`) instead of two: no
  measurable gain once the readers were PL/pgSQL;
- an early exit in `count_message_backlog` for updates without a net change: no gain;
- merging settle batch N with claim batch N+1: claims are driven by `wake()`, so deferring
  them to the next settle would delay deliveries to slow recipients; under load the
  batches already amortize the per-transaction cost;
- authentication folded into the admit transaction: it would move the identity lookup
  into the outbox command's transaction and its error mapping, a larger change than its
  ≈0.3 ms;
- an LRU of prepared statements: a fixed cap per connection is simpler and the texts seen
  in practice stay below it.

Unchanged: RLS and tenant isolation, at-least-once delivery, idempotency, the exact
per-caller backlog bound, the dispatcher's in-flight bounds, the provider lock (#342),
durability (`synchronous_commit` stays on), and revocation: every request reads identity
and memberships from the database, as before.

## Startup errors

With no load, the host reported `agentdb_message_host_errors_total{class="database"} 2`
and `{class="other"} 1` after every start.

- `database 2`: the spend poll (`readMessageSpend`, every 15 s, run as
  `agentdb_queue_api`) failed with `42501 permission denied for function tenant_visible`,
  once per tenant and poll. Reproduced locally (count 2 after a restart and 20 s idle).
  Fixed by migration 293; `messaging.postgres.test.ts` now reads spend through that role.
  These failures were counted but never logged; obligation and spend read failures now
  write a `host_error` line with `retained: "next_poll"`.
- `other 1`: not reproduced locally (clean start, SIGKILL restart, gateway path). Known
  misclassifications that could produce it are fixed: the dispatcher's stale settlement
  error had no code, and node-pg reports a lost connection without one. The next
  occurrence names its `error_code` (a SQLSTATE, a Node errno, a command code or the error
  class name; never the message), so it can be traced from one log line.

## Results

Fresh stack per side (4 callers, 20 000 retained messages per caller seeded by
`ops.mjs --history 20000`), the same order on both sides: `ops.mjs`, then `run.mjs` on the
fixture path, then on the cogit-core gateway path (`osnova-gmbh/cogit-core` main). Before
is #346 head (9faa082, migrations through 280); after is this branch (through 293). Steps
of 20 s; CPU in cores is averaged over the step. One machine runs every component, so
absolute figures are lower than the pilot's; compare the two sides. Noise between
repeated runs is about ±10%.

### Whole flow, fixture path

| clients |       delivered/s |      e2e p50/p95 ms |    PG CPU ms/msg |    PG cores |  host cores | host CPU ms/msg |
| ------: | ----------------: | ------------------: | ---------------: | ----------: | ----------: | --------------: |
|       4 | 188.9 → **278.9** |   33/53 → **22/32** | 13.18 → **7.86** | 2.49 → 2.19 | 0.46 → 0.53 |     2.44 → 1.90 |
|      16 | 364.9 → **538.0** |   63/97 → **42/61** |  7.29 → **4.36** | 2.66 → 2.34 | 0.48 → 0.55 |     1.32 → 1.02 |
|      64 |  870.8 → **1455** | 106/157 → **62/87** |  3.02 → **1.53** | 2.63 → 2.23 | 0.56 → 0.62 |     0.64 → 0.43 |

### Whole flow, cogit-core gateway path

| clients |       delivered/s |        e2e p50/p95 ms |    PG CPU ms/msg | host ms/msg | gateway ms/msg | peer ms/msg |
| ------: | ----------------: | --------------------: | ---------------: | ----------: | -------------: | ----------: |
|       4 | 144.1 → **201.6** |     33/61 → **23/34** | 14.36 → **8.18** | 2.98 → 2.33 |    1.46 → 1.24 | 1.39 → 1.24 |
|      16 | 256.9 → **338.1** |    77/120 → **59/87** |  8.13 → **4.60** | 1.71 → 1.39 |    1.28 → 1.09 | 0.86 → 0.83 |
|      64 | 519.5 → **719.8** | 142/215 → **109/155** |  3.54 → **1.88** | 0.89 → 0.68 |    0.94 → 0.81 | 0.52 → 0.46 |

On the gateway path PostgreSQL is no longer the busiest process at 64 clients (1.36
cores, from 1.84): the run is bounded by the gateway, peer and load generator sharing the
same machine. The recipient fixture used 0.08–0.15 cores and the load generator
0.11–0.15 on both sides.

Top waits (average active backends) at 4 clients, fixture path: before `CPU` 3.63,
`LWLock:WALWrite` 0.31, `IO:WalSync` 0.30; after `CPU` 2.69, `LWLock:WALWrite` 0.36,
`IO:WalSync` 0.34. No lock waits on either side.

Top statements at 4 clients, fixture path (mean ms per call):

| statement                                                        |      before |                                   after |
| ---------------------------------------------------------------- | ----------: | --------------------------------------: |
| `core.admit_message_batch`                                       |        4.78 |                                    2.91 |
| `core.settle_message_batch`                                      |        3.78 |                                    1.84 |
| `core.claim_message_batch`                                       |        3.68 |                                    1.95 |
| `core.begin_request`                                             |        0.51 |                                    0.44 |
| `SELECT core.current_tenant_id()` (nested; 87 666 calls in 20 s) |       0.075 |                     not in the top list |
| `lookup_identity` + `list_active_memberships` (2 checkouts)      | 1.10 + 0.50 | `resolve_request_principal`, 1 checkout |

Transactions per delivered message: 3.66 before (0.76 of them empty claims), 3.00 after
(one admit, one claim, one settle per batch).

### Isolated operations (`ops.mjs`, 20 000 retained per caller)

Batches: admit 1, claim up to 64, settle 16. PG CPU ms per message, with msg/s:

| op     | workers |           before |             after |
| ------ | ------: | ---------------: | ----------------: |
| admit  |       1 |    4.143 (173/s) | **2.857** (224/s) |
| admit  |       4 |    4.047 (579/s) | **2.574** (794/s) |
| admit  |      16 |    5.078 (538/s) | **3.316** (759/s) |
| claim  |       1 |            0.183 |             0.180 |
| claim  |       4 | 0.194 (13 331/s) | 0.191 (10 972/s)¹ |
| claim  |      16 |            0.266 |         **0.193** |
| settle |       1 |            0.307 |         **0.234** |
| settle |       4 |            0.351 |         **0.240** |
| settle |      16 |            0.390 |         **0.292** |

¹ Two reruns of claim at 4 workers on the after stack measured 15 518/s and 14 610/s at
0.149 and 0.153 ms per message: the first figure was noise.

Admission at 16 workers still waits on `Lock:transactionid` and `Lock:tuple`: those are
the per-caller backlog row, which keeps the backlog bound exact (#346), unchanged here.
Claim batches of 62 messages amortize the per-statement costs, so claim gains little in
isolation; in the whole flow, batches average about 3 messages and the claim command's
cost fell from 3.68 to 1.95 ms per call.

## Admission cost (migration 340)

A profile of the pilot under load put `core.admit_message_batch` at about 16 ms per call
(about 2.4 messages per call), 10 ms of it in the batch's own statement and the rest in
fixed work repeated per call, independent of the batch:

- two `core.require_message_capability` calls per distinct recipient (send and read), each
  re-reading the request context and re-checking scope and tenant lifecycle that the batch
  command had just checked;
- the queue name, a SHA-256 over `core.rfc8785_jsonb([tenant, principal])`: three recursive
  PL/pgSQL canonicalizations per batch command (admit, claim, settle). This is the
  `rfc8785_jsonb` 8.7 calls per message.

Migration 340 adds `core.message_queue_name(tenant, principal)` (the same bytes, built
directly; a test compares 500 random pairs with `rfc8785_jsonb`) and
`core.require_message_grants(tenant, principal, recipient, actions[])` (the same grant query
and `FOR SHARE` locks, one call per recipient, no repeated checks). Both are internal: no API
role can execute them. The intent hash was already computed once, in the application
(`sha256` in each batch entry); admission only compares it. Identity is not cached, so a
revocation is still seen by the next statement; `synchronous_commit` is untouched.

Measured locally on a 4 vCPU sandbox shared with the load generator, PostgreSQL 17, same
stack and seed for both sides (20 000 retained messages per caller, 4 callers). The "after"
side is the "before" stack with migration 340 applied.

Isolated operations (`ops.mjs --levels 1,4 --messages 2000 --history 20000`; admit batch 1,
claim up to 64, settle 16). PG CPU in ms per message, per-call p50/p95 in ms:

| op     | workers | before: CPU, p50/p95 | after (340): CPU, p50/p95 |
| ------ | ------: | -------------------: | ------------------------: |
| admit  |       1 |       2.702, 3.9/5.2 |            2.653, 3.8/5.7 |
| admit  |       4 |       2.510, 4.7/8.6 |            2.660, 4.6/7.5 |
| claim  |       1 |     0.156, 10.4/13.8 |          0.202, 13.6/18.9 |
| claim  |       4 |     0.161, 15.7/23.1 |          0.184, 14.8/23.8 |
| settle |       1 |       0.233, 4.4/7.7 |            0.260, 5.1/6.9 |
| settle |       4 |      0.239, 5.3/10.8 |           0.297, 6.7/11.0 |

Result: no measurable difference in isolation; the differences are within the run-to-run
noise of this machine (an earlier "after" run taken while another load run was active gave
claim 1.4 and settle 1.5 ms per message, and is discarded). An admit batch of one message
spends its time in the batch statement itself, not in the fixed work 340 removes, so the
saving, if any, shows with several recipients per batch and on the pilot, where
`admit_message_batch` was 16 ms per call. Whole flow at 4 callers on the same machine:
7.7 ms PG CPU per message after 340 against 10.9 and 16.5 ms in two earlier runs of the old
schema, but the old-schema runs differ from each other by 50%, and a later series on the
340 schema drifted from 7.0 to 8.6 ms as the tables grew. Treat the local whole-flow result
as inconclusive; the pilot has to decide (`/root/loadtest`).

### PostgreSQL settings tried on this stack (one at a time)

Whole flow, `run.mjs --ladder 4`, 20 s per run, PG ms CPU per message, with a run on the
unchanged settings between every pair. `synchronous_commit` stays `on`.

| run                                                                                               | delivered/s | PG cores | PG ms/message |
| ------------------------------------------------------------------------------------------------- | ----------: | -------: | ------------: |
| baseline A                                                                                        |       319.2 |     2.25 |          7.05 |
| `wal_compression=on`                                                                              |       300.1 |     2.30 |          7.67 |
| baseline B                                                                                        |       314.6 |     2.23 |          7.09 |
| `jit=off`                                                                                         |       261.5 |     2.18 |          8.34 |
| baseline C                                                                                        |       256.0 |     2.20 |          8.59 |
| autovacuum on `pgboss.job_common`/`_dependency` (scale factor 0.01, threshold 1000, cost delay 0) |       263.5 |     2.28 |          8.65 |
| baseline D (autovacuum settings reset)                                                            |       275.8 |     2.25 |          8.15 |

No setting moves CPU per message beyond the drift (baseline 7.05 to 8.6 as the job table
grows). `jit=off` cannot matter here: these statements are far below the JIT cost
threshold. `wal_compression` costs CPU to save WAL volume, so a gain would show as I/O on
a disk-bound box, not here. The autovacuum storage parameters have to be set on the
partitions (`job_common`, `job_dependency`), not on the partitioned `pgboss.job`. Not
tried locally: `shared_buffers`, `commit_delay`/`commit_siblings` (they depend on the
pilot's disk and need its measurement).

## Profile after migration 340 (main `161ad095`)

Local stack, 4 callers, `run.mjs --ladder 4` for 20 s, `track_functions = all`,
5 746 delivered messages. Calls and time are per delivered message; times include nested
calls, so they overlap.

| function                                          | calls/msg |          ms/msg | note                                                                      |
| ------------------------------------------------- | --------: | --------------: | ------------------------------------------------------------------------- |
| `rfc8785_jsonb`                                   |     **0** |               0 | was 8.7 per message before 340                                            |
| `core.message_queue_name`                         |      2.95 |            0.13 | one per batch command, replaces the canonicalizer                         |
| `core.require_message_grants`                     |      1.96 |            0.67 | send and read of one recipient in one call (admit), send only (claim)     |
| `core.begin_request`                              |      2.96 |            1.49 | one per transaction: admit, claim, settle (0.49 ms each)                  |
| `core.count_message_backlog` (statement triggers) |      2.95 |            1.49 | insert, claim update and settle update each run it; most updates net to 0 |
| `core.message_owner_tenant` / `_principal`        | 27.6 each |             1.2 | RLS policy functions, about 9 per row-touching statement                  |
| `core.resolve_request_principal`                  |      1.00 |            0.33 | one per HTTP request                                                      |
| `core.admit_message_batch` / claim / settle       | 1 / 1 / 1 | 3.7 / 4.3 / 2.3 | whole command, nested calls included, at about one message per call       |

`rfc8785_jsonb` is gone from the message path, and the intent hash was already computed
once, in the application (`sha256` of each batch entry), so admission only compares it.
`perf` is not available in this sandbox; the pilot profile (`perf record -g` on the
postgres backends) still has to confirm the shares there.

What is left, in the order of size, and not done here because each needs its own
measurement and a migration of its own in slots 341-349:

1. `begin_request` at 0.49 ms per transaction: its cost is the context row insert and the
   cleanup, three times per message.
2. The statement triggers of `count_message_backlog`: a claim update changes `attempted`
   only and leaves the pending count unchanged, but still runs the trigger and its CTE.
3. The RLS functions `message_owner_*` (27.6 calls per message).

## PostgreSQL settings

`scripts/message-load/pg-tuning/` holds the candidates as data (`candidates.json`) and a
tool that applies, measures and reverts one at a time. Measured on the local stack
(earlier section of this document, and `group-commit`: 302.1/s on the unchanged settings,
262.2/s with `commit_delay=200, commit_siblings=5`, 261.0/s unchanged again; no effect
beyond drift). The pilot decides `shared_buffers`, `wal_compression` and `commit_delay`,
which depend on its disk and RAM.

## Next 2 and 3: local measurements (main `e7dd6c6f`)

Local 4 vCPU sandbox, PostgreSQL 17 in Docker, 60 callers (`stack.mjs up --callers 60`),
cogit-core main `0618c63`. Every component, including the load generator, runs on the
same machine. Figures are per delivered message.

**Gateway `requestLog`** (cogit-core #247). Gateway path, 16 clients, 20 s, alternating:

| run | requestLog | delivered/s | gateway cores | gateway ms/msg | PG ms/msg |
| --: | ---------- | ----------: | ------------: | -------------: | --------: |
|   1 | `all`      |       219.5 |          0.38 |           1.73 |      8.62 |
|   2 | `problems` |       179.8 |          0.35 |           1.95 |     11.09 |
|   3 | `all`      |       209.3 |          0.39 |           1.86 |      8.62 |
|   4 | `problems` |       236.8 |          0.38 |           1.60 |      7.56 |

There is no difference beyond the run-to-run spread: 1.80 ms per message on `all`
against 1.78 ms on `problems`. Locally the gateway logs to a pipe read by the harness. On
the pilot it logs to journald, which costs CPU of its own, so the pilot decides (runbook
step 3).

**`shared_buffers`.** It can't be measured on this stack, for two reasons:

- `stack.mjs` starts PostgreSQL with `-c shared_buffers=512MB`, and a command-line value
  overrides `ALTER SYSTEM`.
- The database is 114 MB with a 99.92% buffer hit ratio, so a larger cache can't help
  here.

The first attempt showed a gap in `tune.mjs`. It printed `applied` and measured an
unchanged setting, with only a warning. It now refuses a setting that comes from the
command line or an environment variable, and it fails (and reverts) when an applied value
doesn't take. The three runs of that attempt are therefore three baselines on unchanged
settings: 319.8, 352.8 and 359.4 delivered/s at 4 clients, with PG at 7.10, 6.39 and
6.24 ms per message. That is about ±6% noise between neighbouring runs.

**Fixed arrival rate through TLS, 60 callers.** `run.mjs --serve --tls-local` drove the
stack, and a second `run.mjs --base https://... --ca ...` ran against it, the way it runs
against the pilot. Steps of 30 s; the generator counts deliveries from the outbox.

| route                 | rate/s | delivered/s | e2e p50/p95 ms | PG ms/msg | non-2xx   |
| --------------------- | -----: | ----------: | -------------: | --------: | --------- |
| AgentDB API           |    150 |       149.9 |       7.2/14.9 |      7.90 | -         |
| AgentDB API           |    250 |       250.3 |     11.9/261.3 |      8.06 | -         |
| AgentDB API           |    350 |       282.7 |    347.6/450.6 |      8.42 | 429: 1889 |
| AgentDB API           |    450 |       282.4 |    343.9/533.7 |      7.68 | 429: 4921 |
| gateway A2A (`--a2a`) |    100 |       100.0 |       7.6/12.1 |      7.54 | -         |
| gateway A2A (`--a2a`) |    200 |       199.9 |     13.2/237.7 |      7.50 | -         |
| gateway A2A (`--a2a`) |    300 |       242.9 |    419.5/610.0 |      7.30 | 503: 1577 |

Above saturation the host answers 429 and the gateway 503 (its write slots). Nothing is
dropped by the generator.

**Soak.** At 200/s through TLS (AgentDB route), 3 intervals of 60 s: 200.0, 199.7 and
200.0 delivered/s, end-to-end p95 10.9, 11.0 and 10.3 ms, and PG 6.95, 6.92 and 6.70 ms
per message. All 36 000 messages got 202, none were dropped, and nothing was left
undelivered. `soak.jsonl` received one line per interval.

## Left open

- pg-boss `job_common_i5` bloat: `fetch` reads about 100 index pages of completed jobs.
  Tuning autovacuum for `pgboss.job_common` (or shorter completed-job retention) would
  remove about 0.45 ms per claim transaction; it is an operational setting, not part of
  this change.
- Batch size: per-statement costs are divided by the batch, so the gain per message
  is largest at low concurrency, where batches are small.
