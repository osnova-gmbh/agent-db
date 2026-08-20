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

## Scope still locked

- Slice A only
- schema `core`, no `agent_core` / `cogit_saas` / `cogit_rt_*`
- pg-boss is transport only
- agents get API credentials, not PostgreSQL credentials
- no application tables in `public`
