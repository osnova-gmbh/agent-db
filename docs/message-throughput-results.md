# Messaging throughput on the pilot: results, 11–13 December 2026

What was measured, tried and decided while trying to raise end-to-end throughput of agent
messaging (gateway → AgentDB message host → PostgreSQL and pg-boss → `cogit-message-peer` →
recipient) on the 4 vCPU / 8 GB pilot VM beyond about 283 messages per second. The work has
stopped; this records where it ended.

Related: [Postgres CPU per delivered message](message-postgres-cpu.md),
[gateway to AgentDB batching](proposals/gateway-agentdb-batching.md),
[pilot runbook](runbooks/message-load-pilot.md).

## In short

- **Throughput did not rise.** The 4-caller closed-loop baseline was 281–284 msg/s on
  11 December (AgentDB `40a3517e`) and 244–263 msg/s on 13 December (`e1320fe3` + migration
  340). The fall tracks the database's growth from load tests, not a code change.
- **No change measured on the pilot moved throughput beyond run-to-run noise.** That covers
  migrations 340 and 341, an empty-claim skip, five PostgreSQL settings, gateway request
  logging and smaller pg-boss tables.
- **One real defect was found and fixed.** The message host leaked about 420 MB per hour
  (#381, merged).
- **The box is CPU-bound,** with PostgreSQL the largest consumer. Gains have to come from less
  CPU per message, mainly per transaction in PostgreSQL, or from a larger box.

## Baseline and final numbers

All figures are from the pilot VM: 4 callers in a closed loop (`run-348.sh`), the echo recipient
answering in 0 ms and 12 ms, and two 2-minute ladders per run.

| date   | stack                          | msg/s, 4 callers          | msg/s, 1 caller | PostgreSQL CPU per message |
| ------ | ------------------------------ | ------------------------- | --------------- | -------------------------- |
| 11 Dec | `40a3517e` (migrations to 293) | 281 / 284 (repeat: 291)   | 366–391         | 5.7 ms                     |
| 12 Dec | `e1320fe3` + 340               | 275 / 271                 | 365–373         | 5.8 ms                     |
| 13 Dec | `e1320fe3` + 340               | 244–263 (14 measurements) | 248–288         | 6.5–6.85 ms                |

Over the same days the pilot's `core.message_outbound` grew to about 5 GB (90-day retention), and
`pgboss.job_common` grew to about 2 GB of completed jobs.

### Where the CPU goes (4 callers, 281 msg/s)

| component                            | cores     | ms CPU per message |
| ------------------------------------ | --------- | -----------------: |
| PostgreSQL                           | 1.62      |               5.77 |
| message host, without peer processes | 0.51      |               1.81 |
| `cogit-message-peer`                 | 0.19      |               0.68 |
| gateway                              | 0.45      |               1.60 |
| echo recipient                       | 0.09      |               0.32 |
| load generator, kernel, sampling     | ~0.80     |              ~2.85 |
| **box**                              | 3.66 of 4 |              ~13.0 |

### Open loop, 50 callers off the box (12–13 Dec)

These runs used a fixed arrival rate, 50 callers and an SSH tunnel to the gateway. The TLS proxy
limits one address to about 30 msg/s, so it measures the TLS path only.

| run                      | result                                                                              |
| ------------------------ | ----------------------------------------------------------------------------------- |
| through :443 at 10, 25/s | clean; end-to-end p95 59, 65 ms                                                     |
| ladder 50–400/s          | clean to 100 msg/s (p95 53 ms); 503s from 125; saturates at 130–140 delivered/s     |
| PostgreSQL CPU           | 15–21 ms per message: each caller sends ~1.6 msg/s, so every call carries 1 message |
| 4 h soak at 80/s         | all 1,144,564 admitted delivered; 503s from hour 2 (148, 1,488, 2,413 per hour)     |
| 1 h at 80/s (13 Dec)     | 287,998 × 200, 0 × 503, p95 38–54 ms                                                |

## What was tried

| change                                                                                         | where                                    | result                                                                                                                | verdict                      |
| ---------------------------------------------------------------------------------------------- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Queue name hashed without `rfc8785_jsonb`; one grant check per recipient (migration 340, #358) | local, pilot A/B (3 rounds)              | admit call 2.52 → 2.22 ms locally; `rfc8785_jsonb` 3.38 → 0 calls per message; pilot 291/278/297 vs 272/285/287 msg/s | merged; no throughput change |
| Backlog counted by row triggers that fire only on pending changes (migration 341, #376)        | local, pilot A/B (50 callers)            | PostgreSQL 7.03 → 6.19 ms/msg locally at batch 1 (−12%); pilot 15.1/15.5 vs 15.5/16.0 ms/msg                          | merged; within pilot noise   |
| Skip the claim transaction when pg-boss has no ready job (#380)                                | local, pilot A/B (2 rounds)              | empty claims 1.14 → 0.13 per message at 40/s; PostgreSQL CPU unchanged; pilot 135/s +3–4 % delivered, p95 worse       | closed, no gain              |
| `jit = off`                                                                                    | pilot sweep, ×2 days                     | 239/244 msg/s vs baseline 244–263                                                                                     | no gain                      |
| `wal_compression = on` (pglz)                                                                  | pilot sweep, ×2 days                     | 251/227 msg/s; PostgreSQL +8 %                                                                                        | worse                        |
| `commit_delay = 200`, `commit_siblings = 5`                                                    | pilot sweep, ×2 days                     | 259/258 msg/s                                                                                                         | within noise                 |
| aggressive autovacuum on pg-boss job tables                                                    | pilot sweep, ×2 days                     | 242/253 msg/s                                                                                                         | within noise                 |
| `shared_buffers` = RAM/4 (1939 MB)                                                             | pilot sweep, ×2 days                     | 254/254 msg/s                                                                                                         | within noise                 |
| gateway `requestLog: problems` (no per-request INFO line)                                      | local, pilot (×2 each)                   | gateway 1.80 vs 1.78 ms/msg locally; pilot gateway 0.41–0.44 cores either way, journald 0.032 → 0.022 cores           | no gain                      |
| delete 3.7 M completed pg-boss jobs of the load tests                                          | pilot                                    | idle PostgreSQL ~1 → 0.15 cores; 503 bursts in the next hour remained                                                 | one-off cleanup              |
| completed outbound jobs kept 15 min instead of 7 days (#382)                                   | local A/B (3 rounds), supervisor running | at 120 msg/s p95 158–239 vs 370–505 ms, PostgreSQL 5.17–5.42 vs 5.42–5.92 ms/msg; no difference at 80 msg/s           | draft, see below             |

Each A/B alternated the two sides. A measurement counts only if it beats the spread of the
baseline runs around it. On the pilot that spread is about ±5 %.

## Memory leak in the message host (#381, merged)

With `AGENTDB_TELEMETRY_EXPORTER=none`, as on the pilot, `createRuntimeTelemetry` fell back to
the in-memory recorder that tests use. That recorder appends every telemetry record to an
array nobody reads, and the message host records about 20 per delivered message.

- **Heap snapshots** of the host under load (50 callers, 80 msg/s) were taken 10 minutes apart.
  1.06 million objects were added between them, 687,557 of them `{name, attributes}` events,
  retained by `events` → `record` → runtime telemetry.
- **Locally,** the host grew 7–9 MB per minute until it was killed at the sandbox's 1 GB limit.
  With the fix it levelled off at about 154 MB.
- **On the pilot,** the host's Node process grew about 420 MB per hour on the production
  image. With the fix it grew about 40 MB per hour, still settling (249 → 255 MB in 8
  minutes).

The fix discards records when no exporter is configured. Prometheus is unchanged.

## Drafts and their verdicts

- **#380, skip empty claims: closed.** It removes about one empty transaction per message at
  low rates, but no PostgreSQL CPU, because those transactions were cheap. On the pilot it
  delivered 3–4 % more at saturation, within noise, and had a higher p95.
- **#382, completed outbound jobs kept for 15 minutes: left as a draft.**
  - **What it does:** pg-boss's maintenance and monitoring scan the whole of
    `pgboss.job_common` every minute. On the pilot that is 1.0–1.5 million blocks read per
    minute over about 2.1 million completed jobs. Keeping completed outbound jobs for minutes
    keeps that table small. `core.message_outbound` stays the record, and recovery is
    unaffected.
  - **Evidence so far:** locally it halves p95 at 120 msg/s and cuts PostgreSQL CPU per message
    by about 7 %.
  - **Why it stays a draft:** it was not measured on the pilot. The pilot's table is mostly
    completed jobs from earlier load tests, and measuring there needs a fresh pilot database,
    or deleting those jobs and running `VACUUM FULL`.
  - **Effect on deploy:** the first host start updates every existing outbound queue.

## Pilot migration ledger

Current main cannot be deployed to the pilot as it stands. The pilot recorded migration 340
before main gained 320–322. The migrator refuses a ledger whose applied prefix differs from
the code's ("applied migration prefix diverged at 000340\_\_message_admission_cost").

A deployment attempt on 13 December was rolled back: nothing was migrated, and the ledger stayed
at head 340 with 226 rows. Deploying main there needs a fresh pilot database (backed up first).
Editing the ledger was ruled out.

## Open leads

1. **Per-transaction cost in PostgreSQL.** With many small callers every message pays three to
   four transactions.
   - `core.begin_request` runs 3–4 times per message, at about 0.9 ms each under load.
   - Each admit, claim and settle call carries one message.
   - This is the largest remaining lever for open-loop traffic.
2. **The 503 bursts in long runs.** They appeared from the second hour of a 4-hour soak, and
   their cause is not confirmed. The likeliest cause is the growth of `pgboss.job_common`
   (#382) and `core.message_outbound` (90-day retention at load-test rates). A 1-hour run on
   13 December had no 503s.
3. **#382 on a pilot database** whose `pgboss.job_common` is small.
4. **Load generator off the box** frees about 0.8 of 4 cores in the closed-loop baseline.
5. **Gateway → AgentDB batching:** not now. It saves at most about 1.4 ms per message, and only
   when a caller has several sends in flight. Every measured profile has one per request.
6. **A larger pilot box** (billable) would lift the CPU ceiling directly.
