# Sprint 015 — WS3: Semantic queue, attempts, and settlement

**Status:** Planning (WS2 Gate 2 closed — claim/intake contracts landed)  
**Authority:** `docs/proposals/agentdb-cogit-integration-sprint.md` (task definitions)  
**Evidence:** `docs/proposals/sprint-assessment.md`, `assessment.md`, `docs/proposals/agentdb-cogit-integration-remaining-work.md`  
**Lifecycle binding:** `docs/agentdb-build-spec.md` §10.10–§10.11, `docs/proposals/evidence/agentdb-cogit-lifecycle-decisions.md`  
**Current schema head:** `000096__case_graph_queries`. Next WS3 slots remain `000088` (T03), `000089` (T06), `000090`–`000093`.

This document plans execution for WS3 only. It does not authorize scope changes or weaken acceptance criteria from the accepted proposal.

---

## Workstream summary

| Done | Partial | Not started | Total |
| ---: | ------: | ----------: | ----: |
|    3 |       2 |           5 |    10 |

**Gate 3** closes when WS3-T05, WS3-T07, WS3-T08, WS3-T09, and WS3-T10 are complete. Settlement, dependency unblocking, exhaustion, and cancellation must land before WS3-T10 and Gate 3.

---

## Dependency graph (binding)

```text
Gate 0 ──► WS3-T01 (done) ──► WS3-T02 (done)
                │
                └──► WS3-T04 (done) ──┬──► WS3-T06 ──► WS3-T07 ──┐
                                      │                           ├──► WS3-T10 ──► Gate 3
WS3-T02 ──► WS3-T03 (frontier)        ├──► WS3-T09 ──────────────┤
                                      │                           │
WS5-T05 ──► WS3-T05 ──────────────────┘                           │
WS1-T04 ──► WS3-T06                                               │
WS4-T03 ──► WS3-T08 ──────────────────────────────────────────────┘
```

**Independent frontier:** WS3-T03 (same-worker claim replay) depends only on WS3-T02 and owns `database:worker-core` without blocking other WS3 SQL tasks.

**Cross-workstream gates:** WS3-T05 blocked on WS5-T05 (checkpoint v2). WS3-T08 blocked on WS4-T03 (recoverability controller mapping).

---

## Ready frontier

| Priority | Task        | Why now                                                                                                                                      |
| -------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1        | **WS3-T03** | Only open WS3 task with no upstream blockers beyond completed WS3-T02; unblocks transparent same-worker recovery and Gate 3 projection work. |
| 2        | **WS3-T06** | WS3-T04 and WS1-T04 are done; task settlement is prerequisite for WS3-T07, WS3-T09, and Gate 3.                                              |
| —        | WS3-T05     | Wait until WS5-T05 lands (`000087`).                                                                                                         |
| —        | WS3-T08     | Wait until WS4-T03 lands.                                                                                                                    |
| —        | WS3-T10     | Wait until WS3-T03, WS3-T05, WS3-T07, WS3-T08, WS3-T09 complete.                                                                             |

---

## Safe parallelism

| May run concurrently                                                                    | Must serialize                                                                                     |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| WS3-T03 with WS3-T06 (different resources: worker-core only vs worker-core + case-core) | Any pair sharing `database:worker-core` touching claim/park/settlement paths                       |
| WS3-T07 with WS3-T09 after WS3-T06 (both case-core; coordinate branch order)            | WS3-T03 + WS3-T05 (both mutate claim/credential model)                                             |
| WS3-T10 contract/routes after behavioral tasks complete                                 | WS3-T06/T07/T08/T09 while editing the same settlement command surfaces without branch coordination |
| WS4-T02, WS5-T03/T04/T05 in other workstreams while WS3-T03 runs                        | Two tasks holding `schema:migration-sequence`                                                      |

**Migration slots (reserved):** `000088` (T03), `000089` (T06), `000090` (T07), `000091` (T08), `000092` (T09), `000093` (T05). Read the current head (`000096`) before authoring; never reuse a slot.

## Claim and intake contract alignment (WS2)

WS2-T04/T07 landed public admission and template-start shapes that WS3 must keep:

- Run-only **triage** claims use `parentShape: 'run'` plus required `runId` and `intakeId`. The claim also exposes the finalized intake artifact. Materialization binds through `triage_run_id`.
- Template-started work is `run_plus_task` with a required `startedWork.runId`. Ordinary `create_case` still must not enqueue work.
- Discriminated intake/resolution request unions live in `packages/contracts/src/intakes.ts` and `claim-resource-*`. Do not flatten optional `None` fields back onto those unions.
- WS3-T03 replay must return the **same parent-shape union**, including `intakeId` and artifact refs. Dropping intake binding on rotate-and-succeed is a regression.
- WS3-T06 settlement must evaluate template-started lineages with the same WS3-T04 rules as other `run_plus_task` work.
- WS3-T10 adds queue/dead-work/redrive operations only. Intake, triage, resolution, template, and graph operations are already in the catalog from PR #264 — do not fork them.

---

## Task sections

### WS3-T01 — Define the complete claim payload

| Field                          | Value                                                                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **done** — `packages/contracts/src/claim-resource-*`, claim contract tests; commit `0e7cdff`.                                                                                                                                         |
| **Dependencies / gate**        | Gate 0, WS0-T02                                                                                                                                                                                                                       |
| **Purpose / outcome**          | Server-derived claim includes work, dispatch, attempt, generation, lease, route, case/task/run, input artifact, context manifest/snapshot, checkpoint, prior execution, and compatibility fields; inline vs fetch boundaries defined. |
| **Acceptance**                 | `cogit-runtime` can construct execution input without trusting queue payload fields or caller-supplied tenant identity.                                                                                                               |
| **Resources / write surfaces** | `contract:source-registry` — `packages/contracts/src/claim-resource*.ts`                                                                                                                                                              |
| **Focused verification**       | `pnpm test:contract` (claim-resource contract tests)                                                                                                                                                                                  |
| **Current action**             | None — baseline complete. Durable context binding deferred to WS5-T08 per `000075` comment. After WS2, the claim parent-shape union includes optional `intakeId` on run-only triage; keep that contract in T03 replay and T10 reads.  |

---

### WS3-T02 — Implement complete claim materialization

| Field                          | Value                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Evidence status**            | **done** — `000075__claim_materialization.sql`, shape/concurrency/hardening tests; commit `9e6dacd`. Claim-local context IDs remain ephemeral until WS5-T08. |
| **Dependencies / gate**        | WS3-T01, WS0-T05                                                                                                                                             |
| **Purpose / outcome**          | Lock and validate dispatch/work/routing; derive tenant and immutable route; create attempt/token hash/generation; return complete authorized claim.          |
| **Acceptance**                 | Case-less triage, task-only, run-only, and run-plus-task shapes pass; stale or mismatched dispatches create no attempt.                                      |
| **Resources / write surfaces** | `database:worker-core`, `schema:migration-sequence` — `migrations/core/000075__claim_materialization.sql`, claim materialization command adapters            |
| **Focused verification**       | `pnpm test:postgres -- claim-materialization ws2-intake-case-graph`                                                                                          |
| **Current action**             | None — baseline complete. Public WS2-T04 admission now produces the case-less triage shape (not only seeded fixtures). Preserve `triage_run_id` binding.     |

---

### WS3-T03 — Restore idempotent same-worker claim replay

| Field                          | Value                                                                                                                                                                                                                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — `000068`/`000075` redact stored tokens; `claim-materialization.rejections.postgres.test.ts` expects **409** on repeated claim without rotation. Target behavior in build spec §10.11 not implemented.                                                                                                                                         |
| **Dependencies / gate**        | WS3-T02 only — **independent frontier**                                                                                                                                                                                                                                                                                                                     |
| **Purpose / outcome**          | Same authenticated worker replaying an identical current claim receives the same `attemptId`/`generation` and a **fresh rotated** bearer token; competing workers and changed requests rejected; no plaintext token in idempotency records.                                                                                                                 |
| **Acceptance**                 | Redelivery obtains same active attempt identity and valid equivalent bearer; another worker or changed request rejected; generation, lease, dispatch, route fencing preserved.                                                                                                                                                                              |
| **Resources / write surfaces** | `database:worker-core` — migration `000088__claim_replay.sql`, claim/idempotency SQL in worker core                                                                                                                                                                                                                                                         |
| **Focused verification**       | `pnpm test:postgres -- claim-replay claim-materialization.rejections`; concurrent same-worker and competing-worker cases                                                                                                                                                                                                                                    |
| **Current action**             | **Implement** — allocate `000088`, branch `integration/ws3-t03-claim-replay`; implement atomic token rotation per §10.11; update rejection tests from 409-redelivery to rotate-and-succeed. Replay must preserve intake-bound triage claims (`intakeId`, artifact refs, `triage_run_id`) and template-started `run_plus_task` claims (`startedWork.runId`). |

---

### WS3-T04 — Normalize work creation and dispatch commands

| Field                          | Value                                                                                                                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Evidence status**            | **done** — `000074__work_lineage_settlement_kind.sql`, work-lineage tests; commit `8f607d1`.                                                                                                           |
| **Dependencies / gate**        | Gate 0                                                                                                                                                                                                 |
| **Purpose / outcome**          | Explicit task-only, run-only, run-plus-task creation; deterministic dispatch identity and queue-publication outbox; `root_work_item_id`, `supersedes_work_item_id`, `settlement_kind` on `work_items`. |
| **Acceptance**                 | Duplicate publication harmless; semantic work commits before queue I/O; queue names and vendor identifiers server-internal; parentless and case-only work prohibited.                                  |
| **Resources / write surfaces** | `database:worker-core`, `contract:operation-catalog` — work creation/dispatch commands, lineage columns                                                                                                |
| **Focused verification**       | `pnpm test:postgres -- work-lineage-settlement-kind`                                                                                                                                                   |
| **Current action**             | None — baseline complete. Manual `POST /v1/tasks/{taskId}/resume` uses lineage fields but is **not** automatic wait continuation (WS4-T05).                                                            |

---

### WS3-T05 — Correct park and checkpoint settlement

| Field                          | Value                                                                                                                                                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — baseline park and manual resume pass (`query-wait-resume.postgres.test.ts`, `publication-runs.postgres.test.ts`); parked work holds no active attempt. Checkpoint-v2-integrated settlement in `000093` absent. |
| **Dependencies / gate**        | WS3-T02, **WS5-T05** (checkpoint format v2 — **hard blocker**)                                                                                                                                                               |
| **Purpose / outcome**          | Require current fence; persist checkpoint and wait before releasing attempt and transport; obsolete correct dispatch; valid task-only/run-plus-task event attribution; no active lease during long wait.                     |
| **Acceptance**                 | No active attempt or transport lease during long wait; stale park cannot replace current state; task-only park always has valid subject.                                                                                     |
| **Resources / write surfaces** | `database:worker-core`, `database:context-core` — migration `000093__park_checkpoint_settlement.sql`, park/settlement commands                                                                                               |
| **Focused verification**       | `pnpm test:postgres -- park-checkpoint-settlement query-wait-resume`; failpoint: park without checkpoint rejected                                                                                                            |
| **Current action**             | **Blocked** — wait for WS5-T05 (`000087`). Do not implement v1-only park settlement that conflicts with v2 checkpoint writer.                                                                                                |

**Existing vs target:** Today workers park and clients call `POST /v1/tasks/{taskId}/resume` after timer advance. That proves no-lease wait holding, **not** coordinator-owned automatic continuation (WS4-T05).

---

### WS3-T06 — Implement deterministic task settlement

| Field                          | Value                                                                                                                                                                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — no automatic policy-v1 task settlement on work settle; `000089` absent. Manual `tasks.transition` exists but is not this outcome.                                                                                                               |
| **Dependencies / gate**        | WS3-T04, WS1-T04                                                                                                                                                                                                                                                  |
| **Purpose / outcome**          | When linked work settles, evaluate all required lineages' current leaves under case lock; apply precedence (dead/cancelled/failed outrank success); transition task to `completed`/`failed`/`waiting` per policy v1; emit `task.settled`; invoke dependency hook. |
| **Acceptance**                 | One task requiring multiple work items does not premature-success; failed/retryable work does not incorrectly terminalize task; case completion stays explicit.                                                                                                   |
| **Resources / write surfaces** | `database:worker-core`, `database:case-core` — migration `000089__task_settlement.sql`, work complete/fail settlement hooks                                                                                                                                       |
| **Focused verification**       | `pnpm test:postgres -- task-settlement`; multi-lineage, precedence, and retryable-failure race tests                                                                                                                                                              |
| **Current action**             | **Implement** after confirming WS3-T04 lineage columns at head — allocate `000089`, branch `integration/ws3-t06-task-settlement`. Include WS2-T07 template-started `run_plus_task` work in the multi-lineage fixtures.                                            |

---

### WS3-T07 — Implement dependency unblocking

| Field                          | Value                                                                                                                                                                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — insert-time blocking/cycle checks exist; typed `condition_kind` and automatic unblocking in `000090` absent.                                                                                                                |
| **Dependencies / gate**        | WS3-T06                                                                                                                                                                                                                                       |
| **Purpose / outcome**          | `task_dependencies.condition_kind` (`completed` \| `terminal`); on predecessor terminalization, evaluate blocked successors under case lock; emit `task.unblocked` and optional work-start outbox atomically; attention on unsatisfied edges. |
| **Acceptance**                 | Concurrent predecessor settlement produces one ready transition; cycles and cross-case edges rejected; cancelled predecessor with `completed` edge does not unblock silently.                                                                 |
| **Resources / write surfaces** | `database:case-core` — migration `000090__task_dependency_conditions.sql`, dependency evaluation on task settlement                                                                                                                           |
| **Focused verification**       | `pnpm test:postgres -- task-dependency-conditions`; concurrent settlement convergence                                                                                                                                                         |
| **Current action**             | **Implement** after WS3-T06 — allocate `000090`, branch `integration/ws3-t07-task-dependency-conditions`.                                                                                                                                     |

---

### WS3-T08 — Implement exhausted work and attention

| Field                          | Value                                                                                                                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — expiry requeues work; `dead` lifecycle and `000091` absent; no normalized attention on exhaustion.                                                                                              |
| **Dependencies / gate**        | WS3-T04, **WS4-T03** (recoverability controller mapping — **hard blocker**)                                                                                                                                       |
| **Purpose / outcome**          | Server policy v1 retry budget (default five expirations per `root_work_item_id` lineage) transitions work to `dead`, obsoletes dispatch, creates attention item and normalized signal via recoverability mapping. |
| **Acceptance**                 | Dead work retained and inspectable; redrive requires explicit authority and new generation; task settlement evaluates new current leaf after redrive.                                                             |
| **Resources / write surfaces** | `database:worker-core`, `database:case-core` — migration `000091__exhausted_work_attention.sql`, expiry coordinator integration                                                                                   |
| **Focused verification**       | `pnpm test:postgres -- exhausted-work-attention`; exhaustion → dead → attention → explicit redrive                                                                                                                |
| **Current action**             | **Blocked** — wait for WS4-T03. Coordinate with coordinator scheduler owner to wire recoverability class → attention/dead transition.                                                                             |

---

### WS3-T09 — Implement cancellation propagation

| Field                          | Value                                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — individual cancel commands exist; compound case/run/task propagation in `000092` absent.                                                                                                          |
| **Dependencies / gate**        | WS3-T06                                                                                                                                                                                                             |
| **Purpose / outcome**          | Case/run/task cancellation blocks new work; cancels eligible waits and undispatched work; requests current attempt cancellation; routes uncertain actions to reconciliation; append `case.cancellation.propagated`. |
| **Acceptance**                 | Terminal success vs cancellation race has one winning event set; stale workers cannot settle after cancellation; idempotent and tenant-scoped.                                                                      |
| **Resources / write surfaces** | `database:worker-core`, `database:case-core` — migration `000092__cancellation_propagation.sql`, compound cancel commands                                                                                           |
| **Focused verification**       | `pnpm test:postgres -- cancellation-propagation`; success/cancel race, stale fence after cancel                                                                                                                     |
| **Current action**             | **Implement** after WS3-T06 — allocate `000092`, branch `integration/ws3-t09-cancellation-propagation`. May parallel WS3-T07 with branch coordination.                                                              |

---

### WS3-T10 — Expose the semantic queue projection

| Field                          | Value                                                                                                                                                                              |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — no complete authorized queue/dead-work/redrive operation set in current catalog.                                                                                 |
| **Dependencies / gate**        | WS3-T03, WS3-T08, and **all** settlement verticals (WS3-T05, WS3-T07, WS3-T09) before Gate 3                                                                                       |
| **Purpose / outcome**          | HTTP/API projection of work, dispatch, attempt, generation, lease, settlement state, watermarks, dead work, and authorized redrive without pg-boss internals.                      |
| **Acceptance**                 | Operators explain queued, claimed, parked, settled, obsolete, and dead work from AgentDb state alone.                                                                              |
| **Resources / write surfaces** | `contract:operation-catalog`, `api:route-registry` — routes, OpenAPI fragments, read adapters (no new SQL migration in task outcome)                                               |
| **Focused verification**       | `pnpm test:contract`, `pnpm test:postgres` (operator/redrive scenarios); no `database:*` wrapper in outcome per execution ledger class C                                           |
| **Current action**             | **Defer** until WS3-T03, T05, T07, T08, T09 complete. Draft queue/dead-work/redrive operations only; reuse the WS2 intake/case/graph catalog entries already published in PR #264. |

---

## Gate 3 — Queue and settlement ready

**Dependencies:** WS3-T05, WS3-T07, WS3-T08, WS3-T09, WS3-T10 (WS3-T03 required for projection/redrive UX but not listed in proposal gate deps — treat as prerequisite for T10).

### Gate closure checklist

- [ ] WS3-T03: same-worker replay rotates token, preserves attempt identity, rejects competitors
- [ ] WS3-T05: park releases all leases; checkpoint v2 persisted before park completes
- [ ] WS3-T06: work settle drives task terminalization per policy v1
- [ ] WS3-T07: typed dependency conditions unblock exactly once
- [ ] WS3-T08: exhaustion → `dead` + attention + recoverability signal (requires WS4-T03)
- [ ] WS3-T09: cancellation propagates to waits, work, attempts, actions
- [ ] WS3-T10: authorized queue/dead-work/redrive API without pg-boss leakage
- [ ] Focused suites: `claim-replay`, `task-settlement`, `task-dependency-conditions`, `exhausted-work-attention`, `cancellation-propagation`, `park-checkpoint-settlement`, queue projection tests
- [ ] No regression: `publication-runs`, `work-lineage-settlement-kind`, stale-worker rejection

---

## Risks

| Risk                                    | Impact                                         | Mitigation                                                                                |
| --------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Implementing WS3-T05 before WS5-T05     | Park/checkpoint mismatch; rework               | Hard-block T05 on T05 checkpoint v2                                                       |
| Treating manual resume as continuation  | False Gate 3/4 closure                         | `query-wait-resume` uses explicit `POST .../resume`; automatic materialization is WS4-T05 |
| WS3-T08 before WS4-T03                  | Dead work without deterministic recoverability | Serialize; controller mapping owns attention/retry class                                  |
| Concurrent `database:worker-core` edits | Merge conflicts on claim/park/settle           | T03 first; serialize T05/T06/T08/T09 branches                                             |
| Gate 3 before settlement chain          | Projection exposes incomplete semantics        | Enforce T05/T07/T08/T09 before T10                                                        |
| Idempotency stores bearer plaintext     | Security regression                            | T03 must redact idempotency bodies per §10.11                                             |
| Retry requeue vs dead                   | Operators see infinite retries                 | T08 replaces silent requeue at budget exhaustion                                          |

---

## Ambiguities and blockers

| Item                       | Status                                                                                                              |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| WS5-T05 not merged         | **Blocker** for WS3-T05                                                                                             |
| WS4-T03 not merged         | **Blocker** for WS3-T08                                                                                             |
| WS3-T10 vs Gate 3 dep list | Proposal lists T05/T07/T08/T09/T10; T03 implied by T10 dependency — plan treats T03 as mandatory pre-Gate hardening |
| Durable claim context      | WS5-T08 separate; does not block WS3 settlement chain                                                               |
| WS2 intake-bound claims    | T03/T06/T10 must preserve `intakeId`, `triage_run_id`, and required `startedWork.runId` from PR #264                |
| Cogit runtime park branch  | WS7-T04; out of WS3 scope but consumers assume waiting = checkpoint + park                                          |
