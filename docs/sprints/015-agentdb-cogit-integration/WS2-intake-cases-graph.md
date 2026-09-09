# Sprint 015 — WS2: Intake, Arbitrary Cases, and Graph Linking

**Status:** Planning (execution-ready)
**Workstream:** WS2 — intake through case graph and granularity proof
**Gate target:** Gate 2 — Intake and cases ready
**Authority:** `docs/agentdb-build-spec.md` §1.2 (case intake); proposal §11; active tracker §4; evidence in `docs/proposals/sprint-assessment.md` §3 and `assessment.md` §3.

Do not use archived Sprint 001 as execution authority. WS0 (Gate 0) is complete. **Gate 1 (WS1-T08) blocks WS2-T06 only**; other WS2 tasks may proceed in parallel where locks permit.

---

## Workstream ready frontier

| Track                                          | Tasks                   | Gate / lock notes                                                              |
| ---------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------ |
| **Intake vertical (parallel with WS1 Gate 1)** | **WS2-T03 → T04 → T05** | T03 first; T04/T05 after T03; need WS1-T02 (done) for attributed intake events |
| **Gate 1–blocked resolution**                  | **WS2-T06**             | Requires WS2-T01, T05, and **Gate 1**                                          |
| **Post-resolution sequencing**                 | **T07 → T08 → T09**     | T07 also needs WS3-T04; T08 needs T06 + WS1-T06 (done); T09 closes Gate 2      |

**Recommended parallel plan while WS1 finishes T07/T08:**

1. Implement WS2-T03 (intake accept/reject/quarantine).
2. Implement WS2-T04 (pre-case triage admission) and WS2-T05 (resolution candidates) after T03.
3. Hold WS2-T06 until Gate 1 passes.
4. After Gate 1 + T06: T08 graph queries, then T07 templates (needs WS3-T04), then T09 proof.

Migration slots: T03 `000082`, T04 `000085`, T05 `000086`, T06 `000094`, T07 `000095`, T08 `000096`. See `docs/proposals/evidence/agentdb-cogit-execution-ledger.md` §5.

---

## Dependency order

```text
Gate 0
  └─ WS2-T01 case-type / relationship contracts [done]
  └─ WS2-T02 durable inbox + intake storage (000071) [done]
       └─ WS2-T03 intake accept / reject / quarantine (000082) ← frontier
            ├─ WS2-T04 pre-case triage admission (000085)
            └─ WS2-T05 resolution candidates + decisions (000086)
                 └─ WS2-T06 attach-or-create resolution (000094) ← requires Gate 1
                      ├─ WS2-T08 case graph + timeline queries (000096) ← also WS1-T06 [done]
                      └─ WS2-T07 optional case-start templates (000095) ← also WS3-T04
                           └─ WS2-T09 arbitrary granularity proof
                                └─ Gate 2
```

**Cross-workstream edges:** WS2-T06 → Gate 1; WS2-T07 → WS3-T04; WS2-T08 → WS4-T04 (downstream, not Sprint 015 WS2 scope).

---

## Tasks

### WS2-T01 — Complete case-type and typed relationship contracts

| Field                   | Value                                            |
| ----------------------- | ------------------------------------------------ |
| **Evidence status**     | **done**                                         |
| **Dependencies / gate** | Gate 0                                           |
| **Resource locks**      | `database:case-core`, `contract:source-registry` |

**Purpose / outcome:** Bounded case state, lifecycle/completion policy references, classification, retention, relationship constraints; caller-selected granularity without domain-specific schema.

**Baseline (exists):** `packages/contracts/src/case-type-*`, `relationship-*`, `case-type-relationship.contract.test.ts`; commit `1ab3934`.

**Missing accepted behavior:** None for contracts (runtime intake/resolution verticals are T03–T06).

**Acceptance (bounded):**

- One case links many business objects; one object may participate in many authorized cases.
- Graph reachability never grants authority.

**Likely write surfaces:** Contract source only (class C).

**Focused verification:** Case-type/relationship contract tests.

**Current action:** None — closed prerequisite.

---

### WS2-T02 — Add durable inbox and case-intake storage

| Field                   | Value                                             |
| ----------------------- | ------------------------------------------------- |
| **Evidence status**     | **done**                                          |
| **Dependencies / gate** | WS0-T05                                           |
| **Resource locks**      | `database:case-core`, `schema:migration-sequence` |

**Purpose / outcome:** Persist transport receipt, deduplication identity, raw artifact reference, source metadata, acceptance state, quarantine status; separate inbox transport from typed intake.

**Baseline (exists):** `migrations/core/000071__case_intake_storage.sql`, case-intake PostgreSQL tests; commit `2815d81`. Storage and DDL only.

**Missing accepted behavior:** Public accept/reject/quarantine commands, triage, resolution, attach-or-create (T03–T06).

**Acceptance (bounded):**

- Duplicate delivery creates one accepted intake record at storage layer.
- Missing or mismatched artifact commitment fails closed.

**Likely write surfaces:** `migrations/core/000071__case_intake_storage.sql`; intake storage SQL.

**Focused verification:** Case-intake storage PostgreSQL tests (explicitly distinguish storage from resolution).

**Current action:** None — closed prerequisite for T03.

---

### WS2-T03 — Implement intake acceptance and quarantine vertical

| Field                   | Value                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| **Evidence status**     | **not-started**                                                          |
| **Dependencies / gate** | WS2-T02, WS1-T02 (multi-attribution for events)                          |
| **Resource locks**      | `database:case-core`, `contract:operation-catalog`, `api:route-registry` |

**Purpose / outcome:** Typed commands, DB wrappers, HTTP routes, attributed events, and focused tests for accept, reject, and quarantine.

**Baseline (exists):** Intake tables (`000071`); direct case creation elsewhere is not this vertical.

**Missing accepted behavior:**

- Authorized accept/reject/quarantine commands and idempotent transitions.
- Source identity, tenant, artifact commitment, classification, correlation normalization.
- Multi-attributed intake events with bounded details.
- API operations, contracts, routes, command wrappers, tests.

**Acceptance (bounded):**

- Each state transition is idempotent and attributed.
- Invalid or ambiguous input cannot create a case accidentally.
- Duplicate delivery converges on one intake transition.
- Malformed/unauthorized input cannot create partial intake state.

**Likely write surfaces:**

- `migrations/core/000082__intake_acceptance_commands.sql` (class B)
- `packages/database/` intake command wrappers
- `packages/contracts/` operation fragments
- `services/api/` intake routes
- `tests/workspace/*intake*acceptance*`

**Focused verification:** New PostgreSQL tests for accept/reject/quarantine idempotency, artifact commitment failure, unauthorized/malformed input; `pnpm test:contract` for new operations.

**Current action:** **Implement now** — first WS2 execution task; serialize `contract:operation-catalog` and `api:route-registry` with WS1 if exposing routes concurrently.

---

### WS2-T04 — Implement pre-case triage run and work admission

| Field                   | Value                                                                      |
| ----------------------- | -------------------------------------------------------------------------- |
| **Evidence status**     | **not-started**                                                            |
| **Dependencies / gate** | WS2-T03                                                                    |
| **Resource locks**      | `database:case-core`, `database:worker-core`, `contract:operation-catalog` |

**Purpose / outcome:** Atomically create run-only triage work linked to intake and input artifact; resolve authorized orchestrator route; create dispatch, events, grants, reservations, outbox.

**Baseline (exists):** Claim tests can seed triage-shaped records; work/dispatch lineage (WS3-T04); **not** a public intake→triage admission transaction.

**Missing accepted behavior:**

- Atomic admission command from accepted intake.
- Server-derived triage deployment/route resolution.
- Finalized intake artifact bound to triage claim materialization.
- Idempotent replay returning same semantic identities without double enqueue.

**Acceptance (bounded):**

- Triage executes before a case exists.
- Claim reveals intake and artifact through authorized references.
- Duplicate admission cannot enqueue two logical triage jobs.
- Rollback leaves no work, dispatch, outbox, or events.

**Likely write surfaces:**

- `migrations/core/000085__triage_admission.sql` (class B)
- Case + worker command SQL in `packages/database/`
- Contract operations (serialize catalog with T03/T06)
- PostgreSQL admission tests

**Focused verification:** Transaction rollback test; duplicate admission idempotency; case-less claim shape includes intake/artifact refs (coordinate with WS3-T02 claim tests).

**Current action:** **Implement after T03 merges.** Hold `database:case-core` + `database:worker-core`; branch `integration/ws2-t04-triage-admission`.

---

### WS2-T05 — Implement immutable resolution candidates and decisions

| Field                   | Value                                             |
| ----------------------- | ------------------------------------------------- |
| **Evidence status**     | **not-started**                                   |
| **Dependencies / gate** | WS2-T03, WS2-T04                                  |
| **Resource locks**      | `database:case-core`, `schema:migration-sequence` |

**Purpose / outcome:** Record candidate case IDs or create proposal, confidence, resolver version, evidence, accepted/rejected outcome; preserve prior candidates on decision change.

**Baseline (exists):** Intake tests expect resolution-candidate table **absent** today.

**Missing accepted behavior:**

- Immutable resolution-candidate and decision storage (000086).
- Candidate evidence that does not confer case access.
- Low-confidence/conflicting resolution → attention or quarantine path.
- Idempotency, immutability, tenant-boundary, concurrency tests.

**Acceptance (bounded):**

- Prior candidates preserved when decision changes.
- Candidate graph evidence cannot confer case authority.
- Explicit accept/reject/attach/create decision records.

**Likely write surfaces:**

- `migrations/core/000086__resolution_candidates.sql` (class A — DDL)
- Resolution candidate/decision commands in `packages/database/`
- PostgreSQL tests (table presence, immutability, tenant isolation)

**Focused verification:** Candidate immutability; cross-tenant candidate isolation; conflict/low-confidence quarantine or attention hooks (may integrate WS4 attention later).

**Current action:** **Implement after T03;** may overlap T04 once T03 is stable. Branch `integration/ws2-t05-resolution-candidates`.

---

### WS2-T06 — Implement atomic attach-or-create resolution

| Field                   | Value                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| **Evidence status**     | **not-started**                                                          |
| **Dependencies / gate** | WS2-T01, WS2-T05, **Gate 1**                                             |
| **Resource locks**      | `database:case-core`, `contract:operation-catalog`, `api:route-registry` |

**Purpose / outcome:** Attach intake to authorized existing case or create new case with initial state, participants, evidence links, and one multi-attributed resolution event.

**Baseline (exists):** Direct `create_case` and generic case/task SQL — **not** intake-driven attach-or-create with resolution candidates.

**Missing accepted behavior:**

- Atomic attach-or-create resolution command (000094).
- Source-key race convergence on one case or explicit conflict.
- No half-attached accepted intake.
- Multi-attributed resolution event (requires Gate 1 event spine).
- Cross-tenant attach rejection without existence leakage.

**Acceptance (bounded):**

- Source-key races converge on one case or explicit conflict.
- No accepted intake remains half-attached.
- Direct case creation without intake remains supported.

**Likely write surfaces:**

- `migrations/core/000086__resolution_candidates.sql` must precede 000094 apply order
- `migrations/core/000094__attach_or_create_resolution.sql` (class B)
- Resolution command wrappers, API routes, contract operations
- Integration tests: attach existing, create new, race, tenant denial

**Focused verification:** Concurrent source-key resolution; Gate 1 event identity in resolution event; partial-state rollback tests.

**Current action:** **Blocked on Gate 1.** Prepare contract/route design only until WS1-T08 closes; then branch `integration/ws2-t06-attach-or-create-resolution`.

---

### WS2-T07 — Implement optional atomic case-start templates

| Field                   | Value                                           |
| ----------------------- | ----------------------------------------------- |
| **Evidence status**     | **not-started**                                 |
| **Dependencies / gate** | WS2-T06, **WS3-T04** (normalized work/dispatch) |
| **Resource locks**      | `database:case-core`, `database:worker-core`    |

**Purpose / outcome:** Versioned case-type start policy may instantiate tasks, work, dispatch, events, and outbox in same commitment as resolution; ordinary `create_case` stays free of universal queue side effects.

**Baseline (exists):** WS3-T04 work lineage/dispatch normalization (000074); compound startup not implemented.

**Missing accepted behavior:**

- Case-start template contracts and command path (000095).
- All-or-nothing case + initial work on crash.
- Template replay returning original case/work identities.

**Acceptance (bounded):**

- Crash injection proves all-or-nothing case and initial work.
- Replay returns original case/work identities.
- `create_case` alone does not universally enqueue agent work.

**Likely write surfaces:**

- `migrations/core/000095__case_start_templates.sql` (class B)
- Case + worker template instantiation SQL
- Crash/replay PostgreSQL tests

**Focused verification:** Failpoint mid-transaction; idempotent template replay; verify no orphan dispatches.

**Current action:** **Schedule after T06 and WS3-T04** (000074 merged). Do not start before attach-or-create resolution exists.

---

### WS2-T08 — Implement case graph and timeline queries

| Field                   | Value                                      |
| ----------------------- | ------------------------------------------ |
| **Evidence status**     | **partial**                                |
| **Dependencies / gate** | WS2-T06, WS1-T06                           |
| **Resource locks**      | `database:case-core`, `api:route-registry` |

**Purpose / outcome:** Authorized case projection with participants, related objects, intakes, tasks, runs, waits, actions, artifacts, and keyset timeline queries.

**Baseline (exists):** Baseline case reads; WS1-T06 authorized event timelines (000083). **Not** complete graph/intake composite projection (000096 absent).

**Missing accepted behavior:**

- Full authorized graph query surface (000096).
- Bounded keyset pagination for high-cardinality cases.
- Hide inaccessible nodes/links without existence leakage.
- Query shape independent of case granularity assumptions.

**Acceptance (bounded):**

- High-cardinality results paginate.
- Hidden objects and events do not leak.
- Query shape does not assume a particular case granularity.

**Likely write surfaces:**

- `migrations/core/000096__case_graph_queries.sql` (class B)
- Graph/timeline query functions in `packages/database/`
- API routes (serialize `api:route-registry` with WS2-T03/T06)
- High-cardinality and cross-tenant tests

**Focused verification:** Pagination tests; Tenant B graph denial; artifact/classification-filtered subgraphs.

**Current action:** **Implement after T06.** WS1-T06 prerequisite satisfied; blocked on resolution vertical for meaningful intake-in-graph data.

---

### WS2-T09 — Prove arbitrary case granularity

| Field                   | Value                               |
| ----------------------- | ----------------------------------- |
| **Evidence status**     | **partial**                         |
| **Dependencies / gate** | WS2-T07, WS2-T08; closes **Gate 2** |
| **Resource locks**      | none                                |

**Purpose / outcome:** Integration proof that case model supports caller-selected granularity without domain-specific invariants.

**Baseline (exists):** Generic cases/tasks; relationship contracts (T01); partial graph/read behavior.

**Missing accepted behavior:**

- Test: one long-lived case with many tasks and objects.
- Test: many cases related to one parent object.
- Test: nested relationships do not grant authority.
- Test: no Accounts-Payable-specific invariants in core code.
- Gate 2 intake→resolution→query integration test.

**Acceptance (bounded):** All four proof scenarios above plus end-to-end intake/triage/attach-or-create/query path.

**Likely write surfaces:** `tests/workspace/*case*granularity*`, `*intake*resolution*integration*` (class C — tests only).

**Focused verification:** Single integration test file covering intake dedupe → triage → attach/create → graph query → timeline read; relationship reachability ≠ authorization assertions.

**Current action:** **Last WS2 task.** Execute after T07 and T08; aggregates Gate 2 evidence.

---

## Gate 2 — Integration closure checklist

| #   | Pass condition                                                    | Evidence required          |
| --- | ----------------------------------------------------------------- | -------------------------- |
| 1   | Duplicate delivery → one intake and idempotent accept path        | T03 tests                  |
| 2   | Pre-case triage runs without case; claim exposes intake/artifact  | T04 tests + claim shape    |
| 3   | Resolution candidates immutable; evidence does not grant access   | T05 tests                  |
| 4   | Attach-or-create atomic; multi-attributed resolution event        | T06 tests + Gate 1         |
| 5   | Optional template startup all-or-nothing                          | T07 crash/replay tests     |
| 6   | Authorized graph/timeline queries paginate without leakage        | T08 tests                  |
| 7   | Granularity proof scenarios (many tasks, many cases, nested rels) | T09 tests                  |
| 8   | No AP-specific case invariants in core                            | T09 static/scenario review |
| 9   | End-to-end intake → triage → resolution → query                   | T09 integration test       |

**Gate 2 blocks:** WS7 orchestration protocols (intake resolution consumer), WS8-T03 real-stack intake proof, WS6-T02 full operation catalog for intake/case routes.

---

## Risks

| Risk                                                           | Mitigation                                                                                                  |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **Gate 1 blocks T06**                                          | Advance T03–T05 in parallel with WS1 T07/T08; do not stub attach-or-create without multi-attribution events |
| Seeded triage-shaped claim data mistaken for T04 completion    | T04 requires public atomic intake→triage admission transaction                                              |
| Storage-only T02 mistaken for intake workflow                  | T03 is first behavioral vertical                                                                            |
| T07 before WS3-T04                                             | WS3-T04 (000074) already merged — verify dispatch normalization before template work                        |
| `contract:operation-catalog` / `api:route-registry` collisions | Serialize WS2-T03, T06, T08 with WS1 and WS4-T02 per ledger §6.4                                            |
| Graph reachability confused with authorization                 | T01/T05/T08/T09 explicitly test denial without existence leak                                               |
| Sparse slots 000082–000086 absent while head is 000083         | Reconfirm head before each migration; pre-release rewrite policy applies                                    |
| T08 partial baseline overclaimed                               | 000096 and composite graph queries still required                                                           |

---

## Ambiguities and blockers

| Item                                                  | Status                                                                                                                        |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **Gate 1 open**                                       | WS2-T06 and full resolution event semantics blocked until WS1-T07/T08 complete                                                |
| **WS3-T04 for T07**                                   | 000074 merged per baseline; confirm at execution time before T07                                                              |
| **Attention/quarantine on low-confidence resolution** | T05 acceptance references attention; WS3-T08/WS4 may supply hooks — coordinate at T05 implementation, do not invent new tasks |
| **Contract regeneration**                             | Feature tasks edit source fragments only; WS6-T02 owns full OpenAPI regen after Gates 1–5                                     |
| **Migration ledger staleness**                        | Follow `remaining-work.md` §1 pre-release policy; reconcile slot ownership before parallel SQL agents                         |

---

## Verification commands (WS2 slice)

```text
pnpm test:postgres -- case-intake intake-acceptance triage-admission resolution attach-or-create case-graph
pnpm test:contract
pnpm test:unit
```

Cross-workstream Gate 2 proof additionally requires WS1 timeline tests and, when available, claim materialization tests for triage claim shapes.
