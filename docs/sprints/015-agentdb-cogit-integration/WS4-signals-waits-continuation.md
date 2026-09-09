# Sprint 015 — WS4: Signals, waits, timers, and continuation

**Status:** Planning  
**Authority:** `docs/proposals/agentdb-cogit-integration-sprint.md` (task definitions)  
**Evidence:** `docs/proposals/sprint-assessment.md`, `assessment.md`, `docs/proposals/agentdb-cogit-integration-remaining-work.md`  
**Lifecycle binding:** `docs/agentdb-build-spec.md` §10.11 (wait continuation, dead work), `docs/proposals/evidence/agentdb-cogit-lifecycle-decisions.md`

This document plans execution for WS4 only. It does not authorize scope changes or weaken acceptance criteria from the accepted proposal.

---

## Workstream summary

| Done | Partial | Not started | Total |
| ---: | ------: | ----------: | ----: |
|    1 |       2 |           3 |     6 |

**Gate 4** closes when WS4-T06 completes. Automatic continuation is **not** proven by existing manual resume tests.

---

## Manual resume vs automatic continuation (critical distinction)

| Behavior                                                                                 | Status                   | Evidence                                                      |
| ---------------------------------------------------------------------------------------- | ------------------------ | ------------------------------------------------------------- |
| Worker parks; no active attempt/transport lease during wait                              | **Implemented**          | `query-wait-resume.postgres.test.ts` — six-month virtual wait |
| Timer advances; wait becomes satisfiable                                                 | **Implemented**          | Same test advances clock                                      |
| Client calls `POST /v1/tasks/{taskId}/resume` to create successor work                   | **Implemented (manual)** | Same test explicitly invokes resume endpoint                  |
| Coordinator materializes exactly one successor from wait template on satisfaction/expiry | **Missing**              | WS4-T05; build spec §10.11 gap                                |
| Duplicate timer + signal converge to one continuation                                    | **Missing**              | WS4-T05/T06                                                   |
| Signal/event predicate wait matching                                                     | **Missing**              | WS4-T04 (`000097`)                                            |
| Normalized signal ingestion for external conditions                                      | **Missing**              | WS4-T02 (`000081`)                                            |

**Binding rule:** `query-wait-resume.postgres.test.ts` and manual resume in `work-lineage-settlement-kind.*.postgres.test.ts` prove **park + manual resume**, not Gate 4. Gate 4 requires coordinator-owned continuation without a client resume call.

---

## Dependency graph (binding)

```text
Gate 0 ──► WS4-T01 (done)
              │
              └──► WS4-T02 (ingestion) ──► WS4-T03 (controller mapping) ──► WS3-T08 (dead work)
                        │
                        ├──► WS4-T04 (wait matching) ◄── WS2-T08 (case graph queries)
                        │         │
                        │         └──► WS4-T05 (exactly-one continuation) ◄── WS3-T04 (work lineage)
                        │                   │
                        │                   └──► WS4-T06 (race tests) ──► Gate 4
                        │
WS1-T02 (event append) ─┘
```

**Chain:** T02 ingestion → T03 controller mapping → (feeds WS3-T08)  
**Chain:** T02 + WS2-T08 → T04 wait matching → T05 exactly-one continuation → T06 / Gate 4

---

## Ready frontier

| Priority | Task        | Why now                                                                                                 |
| -------- | ----------- | ------------------------------------------------------------------------------------------------------- |
| 1        | **WS4-T02** | Unblocks T03, T04, and all downstream continuation work; depends only on WS4-T01 + WS1-T02 (both done). |
| 2        | **WS4-T03** | Unblocks WS3-T08; depends on T02 ingestion surface.                                                     |
| —        | WS4-T04     | Blocked on WS4-T02 and **WS2-T08** (`000096` case graph queries).                                       |
| —        | WS4-T05     | Blocked on WS4-T04 and WS3-T04 (done).                                                                  |
| —        | WS4-T06     | Blocked on WS4-T05.                                                                                     |

---

## Safe parallelism

| May run concurrently                                            | Must serialize                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------ |
| WS4-T02 (case-core + routes) with WS3-T03 (worker-core only)    | WS4-T02 + WS4-T04 (both `database:case-core` wait/signal surfaces) |
| WS4-T03 (coordinator:scheduler only) after T02 contracts stable | WS4-T03 + WS4-T05 (both `coordinator:scheduler`)                   |
| WS4-T02 with WS2-T03/T05 if case-core branches coordinated      | Two tasks holding `schema:migration-sequence`                      |
| WS5-T05 with WS4-T02 (disjoint resources)                       | WS4-T05 implementation before T04 wait matching predicates exist   |

**Migration slots (reserved):** `000081` (T02), `000097` (T04), `000098` (T05). WS4-T03 and WS4-T06 are class C — no migration slot.

---

## Task sections

### WS4-T01 — Define normalized signal types and instances

| Field                          | Value                                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **done** — `000070__signal_types.sql`, `signal-type-*`, `signal-instance-*` contracts and PostgreSQL tests; commit `b28f8d5`.                               |
| **Dependencies / gate**        | Gate 0                                                                                                                                                      |
| **Purpose / outcome**          | Immutable signal-type versions and normalized signal instance contracts: severity, recoverability, source evidence, affected objects, status, supersession. |
| **Acceptance**                 | Signals do not replace events; raw provider/database strings are not agent recovery policy.                                                                 |
| **Resources / write surfaces** | `contract:source-registry`, `database:case-core` — signal type/instance contract schemas                                                                    |
| **Focused verification**       | `pnpm test:contract`, `pnpm test:postgres` (signal-type tests)                                                                                              |
| **Current action**             | None — baseline complete. Ingestion persistence is WS4-T02, not T01.                                                                                        |

---

### WS4-T02 — Implement typed signal ingestion

| Field                          | Value                                                                                                                                                                  |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — `000081` absent; signal contracts exist without durable ingestion vertical.                                                                          |
| **Dependencies / gate**        | WS4-T01, WS1-T02 (multi-attribution append — done)                                                                                                                     |
| **Purpose / outcome**          | Authorized internal/external signal ingestion with deduplication, normalization provenance, multi-attributed events, bounded details; durable signal instance storage. |
| **Acceptance**                 | Duplicate source signal → one active normalized instance; changed normalization → superseding instance; attributed events emitted.                                     |
| **Resources / write surfaces** | `database:case-core`, `contract:operation-catalog`, `api:route-registry` — migration `000081__signal_ingestion.sql`, ingestion commands/routes                         |
| **Focused verification**       | `pnpm test:postgres -- signal-ingestion`; dedupe and supersession cases                                                                                                |
| **Current action**             | **Implement** — allocate `000081`, branch `integration/ws4-t02-signal-ingestion`. **Frontier task** for WS4.                                                           |

---

### WS4-T03 — Map recoverability to controller behavior

| Field                          | Value                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — scheduler families exist; no normalized signal-policy controller mapping.                                                                                                     |
| **Dependencies / gate**        | WS4-T02 (**ingestion → controller mapping chain**)                                                                                                                                              |
| **Purpose / outcome**          | Versioned bounded mappings: automatic retry, agent replan, user input, operator attention, nonrecoverable failure; coordinator applies deterministically from normalized signal recoverability. |
| **Acceptance**                 | Controller behavior deterministic and versioned; agents do not infer retry from untyped errors.                                                                                                 |
| **Resources / write surfaces** | `coordinator:scheduler` — TypeScript controller modules under `services/coordinator/src/scheduler/` (no SQL migration)                                                                          |
| **Focused verification**       | Coordinator unit/integration tests for mapping tables, unknown-version failure, and action dispatch                                                                                             |
| **Current action**             | **Implement** after WS4-T02 ingestion API stable. **Unblocks WS3-T08** (dead work + attention).                                                                                                 |

---

### WS4-T04 — Implement wait matching and satisfaction

| Field                          | Value                                                                                                                                                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **partial** — time/manual wait commands exist; authorized event/signal predicates and satisfying evidence record in `000097` absent.                                                                              |
| **Dependencies / gate**        | WS4-T02, **WS2-T08** (authorized case graph/wait queries — **blocker**)                                                                                                                                           |
| **Purpose / outcome**          | Schema-validated predicates and correlation keys for time, human, API, external-status, event, and signal waits; record exact satisfying event/signal/decision; enforce tenant/case/object/purpose authorization. |
| **Acceptance**                 | Unauthorized or unrelated signals cannot satisfy a wait; approval timeout never implies approval.                                                                                                                 |
| **Resources / write surfaces** | `database:case-core` — migration `000097__wait_matching.sql`, wait satisfaction commands                                                                                                                          |
| **Focused verification**       | `pnpm test:postgres -- wait-matching`; negative authorization, timeout-not-approval, unrelated signal rejection                                                                                                   |
| **Current action**             | **Blocked** on WS2-T08. After T02 + T08, allocate `000097`, branch `integration/ws4-t04-wait-matching`.                                                                                                           |

**Existing vs target:** Timer release in coordinator may mark waits satisfiable; **matching predicates and evidence recording** for signal/event waits are missing.

---

### WS4-T05 — Materialize exactly one continuation

| Field                          | Value                                                                                                                                                                                                                                                                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Evidence status**            | **not-started** — `000098` absent; scheduler has timer release but not accepted wait-continuation materialization per §10.11.                                                                                                                                                          |
| **Dependencies / gate**        | WS4-T04, WS3-T04 (work lineage — done)                                                                                                                                                                                                                                                 |
| **Purpose / outcome**          | Under wait + case lock, idempotency `(tenant, wait_id, 'wait.continuation')`: settle predecessor parked work with `settlement_kind = continued`; create exactly one successor work item/dispatch with higher generation; outbox after canonical commit; obsolete predecessor dispatch. |
| **Acceptance**                 | Simultaneous timer and external signal → one continuation; duplicate coordinator retries converge; no old attempt lease revived.                                                                                                                                                       |
| **Resources / write surfaces** | `database:worker-core`, `coordinator:scheduler` — migration `000098__wait_continuation.sql`, coordinator continuation job                                                                                                                                                              |
| **Focused verification**       | `pnpm test:postgres -- wait-continuation`; timer∥signal, double-coordinator, stale-claim failpoints                                                                                                                                                                                    |
| **Current action**             | **Implement** after WS4-T04 — allocate `000098`, branch `integration/ws4-t05-wait-continuation`. Replace reliance on client `POST .../resume` for production continuation path.                                                                                                        |

**Existing vs target:** Manual resume creates successor work via client command. T05 moves creation to **coordinator-owned** materialization with deterministic idempotency — the binding Gate 4 behavior.

---

### WS4-T06 — Add timer, wait, and continuation race tests

| Field                          | Value                                                                                                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Evidence status**            | **partial** — six-month no-lease test passes with **manual** resume; timer-vs-signal and two-coordinator automatic continuation proof missing.                                                               |
| **Dependencies / gate**        | WS4-T05                                                                                                                                                                                                      |
| **Purpose / outcome**          | Prove virtual long wait consumes no live worker; two coordinators converge; stale timer/wait claims cannot publish replacement work.                                                                         |
| **Acceptance**                 | Virtual six-month wait consumes no live worker; two coordinators converge; stale timer/wait claims cannot publish replacement work; signal-vs-timer, cancellation-vs-satisfaction, retry failpoints covered. |
| **Resources / write surfaces** | _(none)_ — `tests/workspace/wait-continuation*.postgres.test.ts`, extend/replace manual-resume scenarios                                                                                                     |
| **Focused verification**       | `pnpm test:postgres -- wait-continuation query-wait-resume` (updated to assert **no** client resume call where automatic path expected)                                                                      |
| **Current action**             | **Implement** after WS4-T05 — add race matrix; refactor `query-wait-resume` or sibling test to validate coordinator continuation without `POST /v1/tasks/{taskId}/resume`.                                   |

---

## Gate 4 — Durable continuation ready

**Dependencies:** WS4-T06

### Gate closure checklist

- [ ] WS4-T02: durable signal ingestion with dedupe/supersession
- [ ] WS4-T03: recoverability → controller actions versioned and deterministic
- [ ] WS4-T04: all wait kinds match with authorization; satisfying evidence recorded
- [ ] WS4-T05: satisfied/expired wait materializes exactly one successor lineage
- [ ] WS4-T06: six-month virtual wait, timer∥signal, two-coordinator, stale-claim races pass **without manual resume**
- [ ] WS3-T08 can consume T03 recoverability mapping for dead work (cross-gate dependency)
- [ ] Focused suites: `signal-ingestion`, `wait-matching`, `wait-continuation`
- [ ] Documented: manual resume remains supported but is not the automatic continuation proof

---

## Risks

| Risk                                       | Impact                                         | Mitigation                                                              |
| ------------------------------------------ | ---------------------------------------------- | ----------------------------------------------------------------------- |
| Closing Gate 4 on manual resume tests      | False production readiness                     | T06 must assert coordinator path; distinguish from `POST .../resume`    |
| WS4-T04 before WS2-T08                     | Wait matching without authorized graph context | Hard-block T04 on T08                                                   |
| T03 after T08 instead of after T02         | WS3-T08 blocked indefinitely                   | Prioritize T02 → T03 before long T04/T05 chain                          |
| Duplicate continuation on timer + signal   | Two workers, double effects                    | T05 idempotency key `(tenant, wait_id, 'wait.continuation')` per §10.11 |
| Signal ingestion without event attribution | Broken audit trail                             | Require WS1-T02 multi-attribution on ingest                             |
| Scheduler timer release without T05        | Thinks continuation exists                     | Timer release ≠ continuation materialization                            |
| WS4-T05 ∥ WS4-T03 on scheduler             | Merge conflicts                                | Serialize scheduler edits: T03 mapping first, then T05 job              |

---

## Cross-workstream coupling

| Partner     | Relationship                                                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------- |
| **WS3-T08** | Blocked on WS4-T03 recoverability mapping for dead work + attention signals                           |
| **WS3-T04** | Done — lineage fields required by WS4-T05 predecessor settle + successor create                       |
| **WS3-T05** | Park releases leases; continuation assumes parked predecessor state from T05                          |
| **WS2-T08** | Blocker for WS4-T04 wait matching queries                                                             |
| **WS7-T04** | Cogit runtime must treat waiting as checkpoint + park + **automatic** continuation when Gate 4 passes |
| **WS8-T05** | Real-stack long-wait proof depends on Gate 4, not manual resume                                       |

---

## Ambiguities and blockers

| Item                                | Status                                                                                           |
| ----------------------------------- | ------------------------------------------------------------------------------------------------ |
| WS2-T08 not merged                  | **Blocker** for WS4-T04                                                                          |
| Manual resume retention             | Proposal does not remove client resume; Gate 4 adds automatic path — clarify both coexist        |
| Timer scheduler vs continuation job | Existing timer release may need refactor to invoke T05 materialization                           |
| WS4-T03 without SQL migration       | Controller-only; confirm recoverability table/version storage location (config vs DB) during T02 |
| WS3-T08 sequencing                  | Can start WS4-T02/T03 while WS3-T06/T07 proceed in parallel                                      |
