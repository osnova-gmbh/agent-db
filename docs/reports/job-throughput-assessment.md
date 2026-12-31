# Job throughput assessment: the claim/complete ceiling and the Wave 2 plan

Assessed tree: `origin/staging` at `4e1682b` (31 December 2026). This is a research
report: it changes no runtime code or migration. The benchmark harness and the SQL
candidates it measured are under [`scripts/bench/`](../../scripts/bench/).

## What was measured and how

- **Real PostgreSQL 17** (`postgres:17`, stock image, no TLS) in a throwaway container,
  migrated with `runCoreMigrations`, roles provisioned with `provisionRoleStatements` and
  hardened with `databaseHardenStatements`, exactly as the PostgreSQL suites do.
- **Real code:** `claimQueueWork` and `mutateQueueDelivery(..., 'complete', ...)` from
  `packages/database` over the `agentdb_api` role, W concurrent closed-loop workers, one
  tenant, one pool, one deployment, `kind = 'work'` rows without a run (the claim creates it).
- **Host:** a 4 vCPU sandbox shared by PostgreSQL and the load generator, the same shape as
  the messaging pilot. Absolute numbers are for this box; ratios are what carry over.
- **Not measured:** HTTP, OIDC/ML-DSA, the worker-credential resolver and PQ-TLS (the
  harness calls the database layer directly), and messaging (static analysis only).
- **Metrics:** jobs/s, claim/complete/job p50/p95/p99, PostgreSQL container CPU ms/job
  (cgroup), XIDs/job, commits/job, WAL bytes/job, driver statements/job,
  `pg_stat_statements` and a 20 ms `pg_stat_activity` wait-event sampler; `auto_explain`
  for plans.

```sh
pnpm build
node scripts/bench/jobs-throughput.mjs --workers 16 --jobs 8000 --statements --waits
# A/B: add --patch scripts/bench/candidates/NN-*.sql (repeatable, applied after migrations)
# latency sensitivity: --rtt-ms 1 ; driver pipeline mode: --pipeline
```

## Results (16 workers unless noted)

| configuration                                       | backlog |  jobs/s | PG CPU ms/job | claim p50 ms |
| --------------------------------------------------- | ------: | ------: | ------------: | -----------: |
| staging                                             |   3,000 |     235 |          8.64 |         49.3 |
| staging, 32 workers                                 |   8,000 |     146 |          17.2 |            — |
| + 01 shared run-admission lock                      |   6,000 |     338 |          9.68 |         26.9 |
| + 01, deeper backlog                                |  20,000 |     136 |          27.0 |            — |
| + 01 + 02 head index (alone: unused by the planner) |   6,000 |     330 |          10.3 |            — |
| + 01 + 02 + 03 claim pick via arrays                |   8,000 |     449 |          7.14 |            — |
| **+ 01 + 02 + 03 + 04 plan-cached module checks**   |   8,000 | **634** |      **4.59** |         12.0 |
| same, deeper backlog                                |  20,000 |     457 |          6.81 |            — |
| same, + 1 ms added round-trip time                  |   6,000 |     329 |          5.88 |         25.0 |
| same, node-postgres `pipeline: true`                |   6,000 |     572 |          4.75 |         13.2 |
| same, `pipeline: true` + 1 ms RTT                   |   6,000 |     155 |          7.05 |         60.1 |
| + 05 row-count autovacuum                           |  20,000 |     426 |          6.93 |            — |

Constant in every run: 11.0 driver statements, 2.0 XIDs, ~2 commits and 8.5–9 KB WAL per job.
On the 4-core box, PostgreSQL alone used 2.0 cores at baseline and 2.9–3.4 cores once the
lock was gone, so after fix 01 the box is CPU-bound and CPU per job is the lever.

## 1. Baseline hot path

Per job on the work queue (`core.queue`; pg-boss is **not** on this path: nothing in
production calls `send/fetch/complete`, and messaging claims from `core.message_outbound`).

| step     | HTTP                                     | driver statements, sequential                                                                                                                                          | transactions |
| -------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -----------: |
| auth     | every worker call                        | `SELECT core.resolve_worker_credential($1)` on its own checkout, uncached (`packages/database/src/worker-resolver.ts:10-19`)                                           |   autocommit |
| admit    | `POST /v1/queries`, `processing-items`   | `BEGIN`, `set_config`×4–6, `core.cmd_accept_query`/`cmd_admit_processing_intake`, `COMMIT` (`queue-delivery/admission.ts`, `transaction.ts:31-116`)                    |            1 |
| claim    | `POST /v1/worker/claims`                 | `BEGIN`, `set_config`, `pg_advisory_xact_lock` (`queue-delivery/claim.ts:36`), `core.queue_replay_claim`, `core.cmd_claim_work` (`commands/worker.ts:15-25`), `COMMIT` |            1 |
| complete | `POST /v1/worker/attempts/{id}/complete` | `BEGIN`, `set_config`, `core.verify_worker_attempt`, `core.cmd_complete_attempt`, `COMMIT` (`queue-delivery/mutate.ts:139-183`)                                        |            1 |

- **"Pipelined" setup is not pipelined.** `pipelineTransactionContext` (`packages/database/src/sql.ts:222-237`) and
  `withQueueTransaction` (`queue-delivery/transaction.ts:69-75`) issue `Promise.allSettled([client.query(a), client.query(b), …])`.
  Without `pipeline: true`, node-postgres 8.23 sends each query only after the previous ReadyForQuery
  (`pg/lib/client.js` `_pulseQueryQueue`), and no pool sets that option (`packages/platform-runtime/src/pools.ts:127-159`).
  So the "round trip 1" comments (`transaction.ts:69`, `mutate.ts:54-60`, `sql.ts:217-221`) are wrong.
  `hotpath-throughput.postgres.test.ts:484-553` counts microtask batches, not wire round trips, so its `<= 3` assertion passes while 4–5 go out.
  The only real single-Sync pipeline in the tree is `signals.ts:63-100`.
- **Measured: 11.0 sequential driver statements per job** (claim 6, complete 5), excluding auth and admission.
- **Inside `cmd_claim_work`** (`migrations/core/20261218000450__worker_claim_park_and_delivery.sql:135-238`):
  - pool-worker read, `claim_idempotency` (INSERT), the head pick, parent checks;
  - `INSERT core.runs`, which fires the tenant lock below, then a second `UPDATE core.queue` (`:186`);
  - the route join, `worker_module_grants`, and `worker_installation_ready`, which runs `worker_module_grants` again;
  - `INSERT work_attempts`, `UPDATE queue`, `UPDATE runs`, `finish_idempotency` (UPDATE).
- **Inside `cmd_complete_attempt`** (`:380-406`):
  - `attempt_receipt`, `live_worker_attempt … FOR UPDATE`, `claim_idempotency`;
  - updates to `work_attempts` (fires `work_attempts_release_reservations`), `executions`, `queue` and `runs`;
  - `record_tenant_event` (INSERT into 7 indexes, `sha256(payload::text)`), `finish_idempotency`.
- **No HOT updates.** After a run, `n_tup_hot_upd` was 0 for `core.queue`, `core.runs` and `core.work_attempts`. Causes:
  - `queue.updated_at` is the key of `queue_retention_idx`, and `state` is the predicate of three partial indexes (`20261218000400__cases_tasks_runs_and_waits.sql:154-161`);
  - `runs.lifecycle` and `work_attempts.lease_expires_at`/`lifecycle` are indexed;
  - no table sets `fillfactor`.

## 2. Root causes, ranked

1. **The per-tenant exclusive advisory lock on every `core.runs` INSERT serializes all run creation in a tenant.**
   - Trigger `runs_approved_module_admission` → `core.lock_approved_module_admission()` takes `pg_advisory_xact_lock(hashtextextended(tenant_id::text,168))` (`migrations/core/20261218010000__module_control_plane.sql:306-313`).
   - Every claim of a run-less item, and every query or message admission (`cmd_accept_query` inserts a run), holds it from the INSERT through the rest of the function, the `COMMIT` round trip and the WAL flush.
   - **Measured:** the lock statement averaged 41.1 ms of the 47.3 ms claim (`pg_stat_statements`) and capped the box at 235 jobs/s. Taking it shared: +44% (338 jobs/s).
   - **Model, not measured:** throughput per tenant ≈ 1 / (lock hold). A hold of about 1.1 ms (rest of the claim function + COMMIT round trip + fsync) on an uncontended larger box gives the observed ~900 jobs/s plateau, independent of core count.
   - Messaging admission holds the same lock across about 17 round trips (`packages/database/src/messaging/index.ts:189-283`), which fits ~280 msg/s and the fact that 4 callers were slower than 1 (`docs/message-throughput-results.md`).
   - The lock exists to exclude runs during module install. Install takes it exclusive (`packages/database/src/commands/module-control.ts:472`, `packages/deployment/src/modules/session.ts:73`), so a shared lock on the run side keeps that exclusion.
2. **The claim's head pick sorts the whole ready set, so claim cost is O(backlog).**
   - `auto_explain`: `Seq Scan on queue` → `Sort` of 3,160–5,858 rows per claim, `Sort Method: quicksort 1.3 MB`.
   - Cause: the planner estimates the `(definition_id, installation_id) IN (deployments ⋈ installations)` semi-join and the `(p_dispatch IS NULL OR item_id = p_dispatch)` disjunct at 1–11 rows (`…000450…sql:151-162`), so a sort looks free.
   - `queue_claim_idx` leads with `definition_id` and cannot serve `ORDER BY priority DESC, available_at` for a tenant. An index alone did not change the plan (candidate 02: 330 jobs/s).
   - The full scan also locks rows that turned non-ready under EvalPlanQual. That made completions wait on claimers: `Lock:transactionid` was 15–16% of samples on `cmd_complete_attempt`, and 2% after the fix.
   - **Measured:** 338 → 449 jobs/s at a 6–8k backlog. With fix 01 only, 20k queued drops to 136 jobs/s at 27 ms CPU per job.
3. **The module-authority checks are re-planned on every call.**
   - `core.worker_module_grants` and `core.worker_installation_ready` are `LANGUAGE sql STABLE` with a `SET search_path` clause (`20261218010000__module_control_plane.sql:149-162`, `…000450…sql:89-94`; the clause was re-set at `20261223000900__reservation_accounting.sql:48-56`).
   - That clause prevents inlining, and PostgreSQL 17 plans a SQL function body again for every call. The claim calls the jsonb export expansion twice (`…000450…sql:201-206`), even for installations with no modules.
   - **Measured:** 2.56 + 1.83 ms per claim. As plan-cached plpgsql with a no-module fast path: 449 → 634 jobs/s, 7.14 → 4.59 ms CPU per job.
4. **Round trips and connection hold time.**
   - 11 sequential statements per job, plus 1 for the uncached worker resolver per HTTP call and 4 more on a principal-directory miss (`principal-directory.ts:146-177`).
   - **Measured:** 1 ms of added RTT halves throughput (634 → 329).
   - Turning on driver `pipeline: true` is not the fix: −10% at 0 ms and −53% at 1 ms RTT, because every statement then carries its own Sync. Its `query_timeout` handling also destroys the connection (`client.js:723-725`).
   - The gain comes from fewer statements: a corked single-Sync frame as in `signals.ts:63-100`, or one statement per operation.
5. **Write amplification.**
   - Every command does an `idempotency_records` INSERT, then an UPDATE with the full jsonb response (`20261218000200__identity_tenants_groups_and_pq_principals.sql:169-206`). An empty claim poll does an INSERT then a DELETE (`…000450…sql:149,163-166`).
   - Claim updates the queue row twice when it creates the run (`:186`).
   - Non-HOT updates insert into every index: 3–10 index tuples per update.
   - Each `core.runs`/`queue`/`work_attempts`/`events` insert runs RI `FOR KEY SHARE` on the tenant row: 9 per job, measured, a MultiXact hot spot.
   - About 8.6 KB WAL and 2 XIDs per job.
6. **Attempt lookups without a fitting index.**
   - `verify_worker_attempt` filters `attempt_id` without `tenant_id` (`…000450…sql:850-870`). The planner walks `work_attempts_active_lease_idx`, so cost grows with live leases. Cheap at 16 leases, linear at production lease counts.
   - `core.executions` has no `(tenant_id, attempt_id)` index but is filtered by it on complete, fail, start and in the sweep (`:281,:392,:424,:685`).
7. **Pool and transport (static).**
   - Two 48-connection pools per service, plus two pg-boss pools of 10 that the API starts but never uses (`services/agentdb/src/wiring/api-runtime.ts:89-149`): up to 212 connections against `max_connections=100` (`infra/compose/compose.yaml:43`).
   - `idleTimeoutMillis` defaults to 10 s with `min` 0 and no TLS session reuse (`packages/platform-runtime/src/pq-tls.ts`), so every reconnect after a lull pays a full X25519MLKEM768 + ML-DSA handshake.
   - OIDC rebuilds the ML-DSA `KeyObject` on every request (`packages/deployment/src/auth/jwt.ts:170`).
   - One API event loop (`services/api/src/http.ts:194`).
8. **Measured as not a lever here:**
   - `05` row-count autovacuum on the queue tables (426 vs 457 jobs/s, within noise);
   - pg-boss (off the path).

## 3. Wave 2: parallel pull requests

One constraint shapes the split. A new migration moves the schema surface pinned in
`docs/release-manifest.json`, `packages/platform-runtime/src/release-manifest.ts`,
`packages/contracts/src/catalog.ts`, the generated SDK and the Python client, and needs a slot
block in `migrations/slots.json`, reserved and merged to `main` beforehand. So **only PR-1 adds a migration in Wave 2**; PR-5 is the
follow-up migration and waits for PR-1. The other PRs change TypeScript only and own disjoint files.

### PR-1 — Claim and run-admission SQL hot path (opus, highest ROI)

- **Prerequisite, separate from this PR:** reserve PR-1's migration slot block in
  `migrations/slots.json` (`node scripts/migration-slots.mjs reserve --work NAME --owner NAME`)
  and merge that one-line change to `main` before PR-1 starts, as `migrations/core/README.md`
  requires. PR-1 itself does not edit `migrations/slots.json`.
- **Tenant-lock fix:** item 1 below (candidate `01`) is owned by separate, already started
  work. PR-1 must not duplicate it; it rebases on that change, and its benchmark baseline
  includes it.
- **Files:**
  - one new `migrations/core/<reserved slot>__claim_hot_path.sql`;
  - the schema-surface files listed above, plus regenerated `docs/openapi.json` / SDK / Python client (`pnpm check:generated-contracts`);
  - a new `tests/workspace/claim-hot-path.postgres.test.ts`.
- **Change**, as `CREATE OR REPLACE` or `pg_get_functiondef` + `replace` with exact-anchor checks, as existing migrations do. Candidates `01`, `02`, `03`, `04` in `scripts/bench/candidates/` are the measured bodies:
  1. `lock_approved_module_admission` takes `pg_advisory_xact_lock_shared` (owned by the separate tenant-lock change; listed for completeness).
  2. `cmd_claim_work`:
     - resolve the pool's active pairs into arrays once, and pick with `installation_id = ANY(..) AND definition_id = ANY(..)`;
     - split the `p_dispatch` branch into its own exact-item query;
     - set `run_id` in the same UPDATE as `state = 'claimed'`;
     - call `worker_module_grants` once and derive readiness from that result;
     - check that a ready row exists before `claim_idempotency`, so empty polls write nothing.
  3. Add `queue_ready_head_idx (tenant_id, priority DESC, available_at) INCLUDE (definition_id, installation_id) WHERE state = 'ready'`; keep or drop `queue_claim_idx` after checking its other readers.
  4. Rewrite `worker_module_grants` and `worker_installation_ready` as plpgsql with the no-module fast path.
  5. Add an `executions (tenant_id, attempt_id)` index and a unique `work_attempts (attempt_id)` index. Use `CREATE INDEX` inside the migration transaction, which is fine at current table sizes; note the lock time in the PR.
- **Hypothesis:** measured 235 → 634 jobs/s (+170%) and 8.6 → 4.6 ms PG CPU per job on 4 vCPU. Claim cost stops growing with backlog depth. The per-tenant plateau (~900 jobs/s) lifts until CPU binds.
- **Must not break:**
  - Module install still excludes concurrent run creation (its exclusive lock versus the shared one).
  - `FOR UPDATE SKIP LOCKED` fencing; the generation and lease semantics.
  - Claim idempotency replay, including a retried claim after commit.
  - RLS: `tenant_visible` stays on `core.queue`.
  - Priority/FIFO order within a tenant across several definitions per pool.
  - `claim_release_compatibility` / schema-surface consistency.
- **Tests:**
  - existing `tests/workspace/*claim*`, `*park*`, `*module*` PostgreSQL suites;
  - a new test with a module-install versus run-insert race;
  - a two-definition priority-order test;
  - an empty-claim-writes-no-WAL test.

### PR-2 — Real single-flush transaction frames (opus)

- **Files:**
  - `packages/database/src/sql.ts`, `packages/database/src/queue-delivery/transaction.ts`, `packages/database/src/unit-of-work.ts`;
  - a new `packages/database/src/internal/frame.ts`;
  - `tests/workspace/hotpath-throughput.postgres.test.ts` (count real wire flushes; for example, assert on protocol `Sync` messages written).
- **Change:** send `BEGIN` + context `set_config` + (`verify_worker_attempt`) as one corked Parse/Bind/Execute sequence with a single `Sync`, as `signals.ts:63-100` does.
  - Use named statements for the fixed-text frame and the hot `SELECT core.cmd_*` texts. Bound the number per connection, as `preparedQueueStatement` does.
  - Do **not** set the driver's `pipeline` option.
  - Optional: a parameterized `COMMIT` piggy-back is impossible, but a step that is a single statement can go in the same frame, which leaves frame + `COMMIT` = 2 flushes.
- **Hypothesis:** 11 → 6–7 flushes per job (claim 6 → 3–4, complete 5 → 2–3). By the measured RTT sensitivity, that is about +20–35% at 0.3–0.5 ms RTT and more across hosts. It also holds connections and tuple locks for less time.
- **Must not break:**
  - an error in any frame statement aborts the transaction and the connection is reused only after `ROLLBACK` (`connection-recovery.ts`);
  - transaction-local GUCs never leak to the next checkout;
  - `statement_timeout`/deadline semantics;
  - the in-transaction attempt-token verification order (verify before the step).

### PR-3 — Worker-credential and pool hygiene (sonnet)

- **Files:**
  - `packages/database/src/worker-resolver.ts`, `packages/deployment/src/auth/worker-credential.ts`;
  - `packages/platform-runtime/src/pools.ts`, `packages/platform-runtime/src/pq-tls.ts`;
  - `services/agentdb/src/wiring/api-runtime.ts`, `packages/deployment/src/auth/jwt.ts`, plus their unit tests.
- **Change:**
  - A ≤ 3 s TTL cache of `resolve_worker_credential` keyed by token hash, flushed by the existing `agentdb_revocation` LISTEN channel and on listener reconnect.
  - Pools: set `idleTimeoutMillis` (≥ 60 s) and a small `min`; reuse the TLS session (the `session` option, keeping `X25519MLKEM768` and ML-DSA verification); cap the core and queue pools so their sum stays under `max_connections`.
  - Do not start the unused pg-boss API instance, or cap its `max`.
  - Cache `createPublicKey` results per JWKS `kid`.
- **Hypothesis:** one fewer checkout and round trip per worker HTTP call (3 per job), no reconnect handshake storms after lulls, and no `too many clients`.
- **Must not break:**
  - revocation takes effect immediately on NOTIFY and fails closed on listener loss;
  - TLS stays 1.3-only with `X25519MLKEM768`;
  - no secrets in logs.

### PR-4 — Messaging admission lock hold (opus)

- **Files:** `packages/database/src/messaging/index.ts`, `packages/database/src/messaging/native-support.ts`, `packages/database/src/commands/begin-request.ts`.
- **Change:**
  - Take the per-(tenant, principal, recipient) advisory lock as late as possible.
  - Fold the duplicate `require_message_capability` calls into one.
  - Replace the `switch_request_principal` pairs with one frame (PR-2's helper once merged; until then, keep statements but drop the redundant ones).
  - Move `project` reads after `COMMIT`.
- **Hypothesis:** the admission transaction drops from about 17 to 8 or fewer statements while the lock is held. With PR-1's shared run lock, the 280 msg/s ceiling should rise toward the CPU limit; measure with `scripts/message-load` (`docs/runbooks/message-load-pilot.md`).
- **Must not break:**
  - per-recipient admission ordering and idempotent replay;
  - the pending-count bound;
  - receipts and signatures.

### PR-5 — HOT-eligible state transitions and idempotency (opus, after PR-1)

- **Files:** the next migration in PR-1's slot block, `packages/database/src/commands/worker.ts`, the retention sweep (`…000450…sql:709-756` replacement).
- **Change:**
  - Retention index on a terminal `done_at` set once, instead of `updated_at`.
  - Drop `lifecycle` from `runs_installation_lifecycle_idx`, or make it partial.
  - Lease expiry from a separate small table or a partial index that heartbeat does not rewrite.
  - `fillfactor = 80` on `queue`, `runs` and `work_attempts`.
  - Store idempotency responses for claim/complete as a resource pointer, with the response rebuilt on replay, rather than full jsonb.
- **Hypothesis:** a HOT ratio above 0.5 on the three tables, fewer index inserts and less WAL per job (8.6 KB baseline), and less vacuum load. Measure `n_tup_hot_upd/n_tup_upd` and WAL per job with the harness.
- **Must not break:** retention correctness (the lineage and evidence `NOT EXISTS` probes), and byte-identical idempotent replay responses.

### PR-6 — Land the harness (sonnet, independent)

- **Files:**
  - `scripts/bench/**`, a `bench:jobs` entry in `package.json`;
  - a manual-dispatch CI workflow (new file under `.github/workflows/`) that runs baseline vs head on the same runner and uploads the JSON;
  - this report.
- **Change:**
  - Add an admission phase (`processing.admit` with pre-seeded finalized artifacts) and a heartbeat option.
  - Add a multi-definition pool.
  - Add an HTTP mode that drives the API process, so PR-3 is measured too.

**Order and conflicts:** PR-1, PR-2, PR-3, PR-4 and PR-6 own disjoint files and can start together. PR-4 picks up PR-2's frame helper if it lands first. PR-5 rebases on PR-1.

## 4. Before/after harness specification

- **Workload:**
  - 1 tenant, 1 pool, 1 deployment, N `kind = 'work'` ready rows without runs;
  - W workers in a closed loop of claim → complete through `packages/database` on `agentdb_api`;
  - defaults W = 16 and N = 8,000; also N = 20,000 for backlog sensitivity and `--rtt-ms 1` for latency sensitivity.
- **Metrics:** jobs/s; p50/p95/p99 for claim, complete and job; PG CPU ms/job from the container cgroup; XIDs/job; commits/job; WAL bytes/job; driver statements/job; the top statements and wait events.
- **Procedure:**
  - Build both trees (`pnpm build`).
  - Alternate base/head runs at least 3× each on the same host; a result counts only if it beats the spread of the runs around it (the rule used in `docs/message-throughput-results.md`).
  - Report the medians and the spread.
- **Command:** `pnpm build && node scripts/bench/jobs-throughput.mjs --workers 16 --jobs 8000 --statements --waits`.
  - It needs Docker and the `postgres:17` image, and uses only its own container `agentdb-bench-<port>`.
  - For candidate SQL before a migration exists, add `--patch file.sql`.
