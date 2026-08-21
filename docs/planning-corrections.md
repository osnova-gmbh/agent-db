# Slice A planning corrections

Recorded before restarting Factory after the first hierarchical plan failed.

## What happened

`factory plan .\init-slice-a.md --hierarchical` produced a usable rough
product plan (`product-plan.md`) but every foundation sprint collapsed to a
one-task fallback stub:

```text
Fallback plan — LLM planning failed for this sprint
```

All six files under `.factory-artifacts/sprint-plans/` were those stubs.
No Factory process remained running after the plan command finished.

## Root cause

`factory/src/core/cycle-runner/parallel-planner.ts` budgets sprint-plan
output as `max(4096, min(16384, estimatedTasks * 300))`.

Slice A sprints estimate 14–22 tasks. That formula requested about
4.2k–6.6k completion tokens. The model hit `max_tokens`, the JSON was
truncated, parse failed, and the planner wrote the fallback stub.

The rough plan itself (8192-token one-shot) succeeded. The failure was
only the parallel sprint-detail step.

## Correction

Factory now budgets sprint plans as
`max(16384, min(32768, estimatedTasks * 800))` so a 14-task sprint
requests at least 16k completion tokens.

Do not start `factory build` on the fallback stubs. Re-run hierarchical
plan and reject the result if any sprint still contains the fallback
risk line.

## Second plan result (after token-budget fix)

Hierarchical replan exited 0. No sprint contains the fallback risk line.

| Sprint | Tasks | Notes                                             |
| ------ | ----- | ------------------------------------------------- |
| 1.0    | 8     | Repo, toolchain, Postgres 17, Compose skeleton    |
| 2.0    | 11    | Immutable migrations, checksums, advisory lock    |
| 3.0    | 11    | Roles, grants, core bootstrap only                |
| 4.0    | 7     | Dual pools, pg-boss transport boundary            |
| 5.0    | 7     | API/coordinator shells, probes, OpenAPI, manifest |
| 6.0    | 10    | Eight Slice A gates as blocking tests             |

Scope checks passed: no `agent_core` / `cogit_saas` / `cogit_rt_*` schema,
pg-boss stays transport-only, no synchronous `/query`, no Slice B
implementation. 30 recorded conflicts are shared-file extend-later notes,
not architectural forks.

## Role-name correction

The second plan collapsed the spec roles into `agentdb_deploy` and a single
`agentdb_queue`. That violates 04-database-contracts-and-security.md §2
(four runtime pools, distinct migrator/queue-owner identities).

`init-slice-a.md` now lists the normative role names. Factory must implement
those names, not the planner aliases. Do not treat `agentdb_deploy` or a
merged `agentdb_queue` as accepted.

## Scope still locked

- Slice A only
- schema `core`, no `agent_core` / `cogit_saas` / `cogit_rt_*`
- pg-boss is transport only
- agents get API credentials, not PostgreSQL credentials
- no application tables in `public`
