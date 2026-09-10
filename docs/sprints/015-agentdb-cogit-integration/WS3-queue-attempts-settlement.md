# Sprint 015 — WS3 remaining: park, exhaustion, queue projection

**Status:** Complete — Gate 3 closed
**Authority:** `docs/proposals/agentdb-cogit-integration-sprint.md`
**Lifecycle binding:** `docs/agentdb-build-spec.md` §10.10–§10.11
**Schema head when this remaining set was opened:** `000104__cancellation_propagation`
**Finish line:** `pnpm test:postgres -- park-exhaustion-queue-projection` passes.

Already landed and out of this document: WS3-T01 through T04, T06, T07, and T09 (`000075`, `000074`, `000101`–`000104`). Do not reopen them. Do not reuse retired slots `000088`–`000093`.

This document is the remaining WS3 work only. Completing it requires the listed WS4/WS5 prerequisites; those are in scope for the agent that finishes this workstream.

---

## Workstream summary

| Complete | Blocked on | Total remaining |
| -------: | ---------: | --------------: |
|        3 |          0 |               3 |

**Gate 3** closes when WS3-T05, WS3-T08, and WS3-T10 are complete. T07 and T09 already landed.

---

## Dependency graph (remaining)

```text
WS5-T05 ──► WS3-T05 ──┐
WS4-T02 ──► WS4-T03 ──► WS3-T08 ──┼──► WS3-T10 ──► Gate 3
```

| Task    | Status | Prerequisite                                    |
| ------- | ------ | ----------------------------------------------- |
| WS3-T05 | done   | **WS5-T05** checkpoint format v2                |
| WS3-T08 | done   | **WS4-T02** then **WS4-T03** recoverability map |
| WS3-T10 | done   | WS3-T05 and WS3-T08                             |

Allocate new forward migration slots after the live head. Do not insert below `000104`.

---

## Handoff for the implementing agent

1. Keep every assertion in `tests/workspace/park-exhaustion-queue-projection.postgres.test.ts`. Do not skip, todo, or weaken it.
2. Implement the prerequisites and remaining WS3 tasks until that file is green.
3. T05 must persist checkpoint **v2** before park releases leases. Do not ship v1-only park settlement.
4. T08 must stop silent requeue at five expirations per `root_work_item_id` and create attention through the WS4 recoverability mapping.
5. T10 must add only queue / dead-work / redrive operations. Reuse the WS2 intake, triage, resolution, template, and graph catalog entries. Do not expose pg-boss internals.
6. Close Gate 3 only after the finish-line suite passes and the landed suites still pass: `claim-replay`, `task-settlement`, `task-dependency-conditions`, `cancellation-propagation`, `query-wait-resume`, `publication-runs`, `work-lineage-settlement-kind`.

**Bound HTTP contract for T10** (also asserted by the finish-line test):

```text
GET  /v1/queue/items
GET  /v1/queue/dead-letter
POST /v1/queue/dead-letter/{workItemId}/redrive
```

---

## WS2 shapes to preserve

- Run-only triage claims stay `parentShape: 'run'` with required `runId` and `intakeId`.
- Template-started work stays `run_plus_task` with required `startedWork.runId`.
- T10 reads must keep `intakeId`, `triage_run_id`, and required `startedWork.runId` from PR #264.

---

## Task sections

### WS3-T05 — Correct park and checkpoint settlement

| Field                          | Value                                                                                                                                                                                          |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **done** — `000105__checkpoint_format_v2` and `000107__park_checkpoint_settlement`; park requires a current v2 checkpoint and v2 resume remains claimable.                                     |
| **Dependencies / gate**        | WS3-T02 (done), **WS5-T05** (checkpoint format v2)                                                                                                                                             |
| **Purpose / outcome**          | Require the current fence; persist checkpoint v2 and wait before releasing attempt and transport; obsolete the correct dispatch; valid task-only / run-plus-task attribution; no active lease. |
| **Acceptance**                 | Park without a current v2 checkpoint is rejected with no lifecycle change. After a valid park, no active attempt or transport lease remains. Stale park cannot replace current state.          |
| **Resources / write surfaces** | `database:worker-core`, `database:context-core` — new forward slot after WS5-T05; park / checkpoint commands                                                                                   |
| **Focused verification**       | `pnpm test:postgres -- park-exhaustion-queue-projection` (`rejects park without a current v2 checkpoint and releases every lease after a valid park`)                                          |
| **Current action**             | None. Manual `POST /v1/tasks/{taskId}/resume` remains supported but is not automatic continuation (WS4-T05).                                                                                   |

---

### WS3-T08 — Implement exhausted work and attention

| Field                          | Value                                                                                                                                                                 |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **done** — `000106__signal_ingestion` and `000108__exhausted_work_attention`; the fifth lineage expiration creates dead work, attention, and a normalized signal.     |
| **Dependencies / gate**        | WS3-T04 (done), **WS4-T02** then **WS4-T03** (recoverability controller mapping)                                                                                      |
| **Purpose / outcome**          | Policy v1 retry budget: five expirations per `root_work_item_id` lineage, then `dead`, obsolete dispatch, attention item, and a normalized recoverability signal.     |
| **Acceptance**                 | Dead work is retained and inspectable. Redrive requires explicit tenant authority and a new generation. Task settlement evaluates the new current leaf after redrive. |
| **Resources / write surfaces** | `database:worker-core`, `database:case-core` — new forward slot after WS4-T03; expiry coordinator integration                                                         |
| **Focused verification**       | `pnpm test:postgres -- park-exhaustion-queue-projection` (`marks work dead after five expirations and requires authorized redrive`)                                   |
| **Current action**             | None. The versioned recoverability mapping is covered by coordinator unit tests.                                                                                      |

---

### WS3-T10 — Expose the semantic queue projection

| Field                          | Value                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Evidence status**            | **done** — `000109__queue_projection`, `000110__dead_work_redrive`, generated contracts, effective-access filtering, and the three bound routes.             |
| **Dependencies / gate**        | WS3-T03, WS3-T05, WS3-T07, WS3-T08, WS3-T09 (T03 / T07 / T09 done)                                                                                           |
| **Purpose / outcome**          | Authorized HTTP projection of work, dispatch, attempt, generation, lease, settlement, watermarks, dead work, and redrive from AgentDb state alone.           |
| **Acceptance**                 | Operators can explain queued, claimed, parked, settled, obsolete, and dead work without pg-boss fields (`pgboss`, `pg-boss`, job names, vendor identifiers). |
| **Resources / write surfaces** | `contract:operation-catalog`, `api:route-registry` — class C, no SQL migration in the task outcome                                                           |
| **Focused verification**       | `pnpm test:postgres -- park-exhaustion-queue-projection` (`projects queue, dead work, and redrive without transport internals`)                              |
| **Current action**             | None.                                                                                                                                                        |

---

## Gate 3 — remaining checklist

- [x] WS3-T05: park requires checkpoint v2; park releases all leases; stale park rejected
- [x] WS3-T08: fifth expiration → `dead` + attention + recoverability signal; authorized redrive only
- [x] WS3-T10: `GET /v1/queue/items`, `GET /v1/queue/dead-letter`, `POST /v1/queue/dead-letter/{workItemId}/redrive`
- [x] `tests/workspace/park-exhaustion-queue-projection.postgres.test.ts` is green
- [x] No regression in the landed WS3 suites listed in the handoff

---

## Risks

| Risk                              | Mitigation                                              |
| --------------------------------- | ------------------------------------------------------- |
| T05 against checkpoint v1         | Hard-block on WS5-T05; finish-line test sends v2 only   |
| T08 before recoverability mapping | Implement WS4-T02/T03 first                             |
| T10 before T05/T08                | Projection would hide missing parked/dead semantics     |
| Silent requeue after budget       | Fifth expiry must become `dead`, not another dispatch   |
| pg-boss leakage in T10            | Finish-line test forbids `pgboss` / `pg-boss` in bodies |

---

## Ambiguities

| Item                        | Status                                                     |
| --------------------------- | ---------------------------------------------------------- |
| Durable claim context       | WS5-T08; does not block this remaining set                 |
| Automatic wait continuation | WS4-T05; out of WS3. Manual resume is not Gate 3 or Gate 4 |
| Cogit runtime park branch   | WS7-T04; out of WS3                                        |
