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

| where (perf, inclusive) | share of PG CPU | ms per message at 4 clients | cause |
| --- | ---: | ---: | --- |
| `fmgr_sql`: SQL-language function bodies | 27.0% | 3.5 | `core.current_tenant_id()`, `current_principal_id()`, `current_scope()`, `message_owner_tenant()`/`_principal()` are `LANGUAGE sql SECURITY DEFINER`: never inlined, so every call parses and plans its body again |
| planning (`pg_plan_query`) | 19.3% | 2.5 | the SQL functions above; pg-boss statements, sent unnamed with the queue name and batch size in the text (≈1.4 ms/msg in `pg_stat_statements` `total_plan_time`); `lookup_identity` and `list_active_memberships` (SQL functions as well) |
| RLS initplans (`ExecSetParamPlan`) | 17.3% | 2.3 | one initplan per policy per statement, each calling one of the SQL context functions |
| executor start (`ExecutorStart`, `ExecInitNode`) | 13.0% | 1.7 | many small statements inside the PL/pgSQL batch commands |
| `AfterTriggerEndQuery` | 8.7% | 1.1 | backlog and binding triggers (`count_message_backlog` 2.9 calls per message) |
| `ExecWithCheckOptions` (RLS `WITH CHECK`) | 8.7% | 1.1 | context functions again, per inserted or updated row |
| parse (`pg_parse_query`) | 5.9% | 0.8 | pg-boss unnamed statements, SQL function bodies |
| commit (`CommitTransactionCommand`, `XLogFlush`) | 3.5% | 0.5 | 3.66 transactions per delivered message |
| permission checks (`object_aclcheck`) | 2.5% | 0.3 | per-call EXECUTE checks of SECURITY DEFINER functions |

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

| # | change | where |
| --- | --- | --- |
| 1 | request-context readers in PL/pgSQL (plans kept per session); message owner readers read the context row directly | migration 290 |
| 2 | `begin_request` deletes its backend's rows by key; the one-hour sweep runs only when there were none | migration 291 |
| 3 | `core.resolve_request_principal`: identity and active memberships in one statement on one checkout, uncached | migration 292, `principal-directory.ts`, `auth/scope.ts` |
| 4 | the dispatcher rests a caller after a claim that came back short, unless `wake()` named it during the claim | `message-delivery-host.ts` |
| 5 | pg-boss SQL on the batch path as named prepared statements, at most 64 per connection | `queue-delivery/transaction.ts` |
| 6 | spend poll: `agentdb_queue_api` may execute `core.tenant_visible` | migration 293 |
| 7 | host error classes: stale settlements carry `stale_attempt`, node-pg connection loss is `database`; every `host_error` line names a bounded `error_code` | `message-host-metrics.ts`, `message-host.ts` |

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

<!-- RESULTS -->

## Left open

- pg-boss `job_common_i5` bloat: `fetch` reads about 100 index pages of completed jobs.
  Tuning autovacuum for `pgboss.job_common` (or shorter completed-job retention) would
  remove about 0.45 ms per claim transaction; it is an operational setting, not part of
  this change.
- Batch size: per-statement costs are divided by the batch, so the gain per message
  is largest at low concurrency, where batches are small.
