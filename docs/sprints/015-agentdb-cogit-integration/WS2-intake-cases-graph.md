# Sprint 015 — WS2: Intake, Arbitrary Cases, and Graph Linking

**Status:** Complete (Gate 2 closed)
**Workstream:** WS2 — intake through case graph and granularity proof
**Gate target:** Gate 2 — Intake and cases ready
**Authority:** `docs/agentdb-build-spec.md` §1.2 (case intake); proposal §11; active tracker §4.
**Merged:** [PR #264](https://github.com/osnova-gmbh/agent-db/pull/264) as `2b424f8` (2026-09-10). Schema head `000096__case_graph_queries`.

Do not use archived Sprint 001 as execution authority. WS0 (Gate 0) and WS1 (Gate 1) are complete. No further WS2 implementation work remains.

---

## Workstream ready frontier

| Track      | Tasks                   | Gate / lock notes                                                           |
| ---------- | ----------------------- | --------------------------------------------------------------------------- |
| **Closed** | **WS2-T01 through T09** | Gate 2 evidence in `tests/workspace/ws2-intake-case-graph.postgres.test.ts` |

**Next work is outside WS2:** WS3-T03 / WS3-T06, WS4-T02 (then T04, unblocked on graph queries), WS5-T03/T04/T05.

Migration slots used: T03 `000082`, T04 `000085`, T05 `000086`, T06 `000094`, T07 `000095`, T08 `000096`.

---

## Dependency order

```text
Gate 0
  └─ WS2-T01 case-type / relationship contracts [done]
  └─ WS2-T02 durable inbox + intake storage (000071) [done]
       └─ WS2-T03 intake accept / reject / quarantine (000082) [done]
            ├─ WS2-T04 pre-case triage admission (000085) [done]
            └─ WS2-T05 resolution candidates + decisions (000086) [done]
                 └─ WS2-T06 attach-or-create resolution (000094) [done]
                      ├─ WS2-T08 case graph + timeline queries (000096) [done]
                      └─ WS2-T07 optional case-start templates (000095) [done]
                           └─ WS2-T09 arbitrary granularity proof [done]
                                └─ Gate 2 [closed]
```

**Cross-workstream edges:** WS2-T08 unblocks WS4-T04 (still needs WS4-T02). WS2-T07 used WS3-T04 lineage. Gate 2 unblocks WS7-T07 orchestration consumers and WS8-T03 real-stack intake proof (those tasks remain blocked on later gates).

---

## Tasks

### WS2-T01 — Complete case-type and typed relationship contracts

| Field                   | Value                                            |
| ----------------------- | ------------------------------------------------ |
| **Evidence status**     | **done**                                         |
| **Dependencies / gate** | Gate 0                                           |
| **Resource locks**      | `database:case-core`, `contract:source-registry` |

**Purpose / outcome:** Bounded case state, lifecycle/completion policy references, classification, retention, relationship constraints; caller-selected granularity without domain-specific schema.

**Proof:** `packages/contracts/src/case-type-*`, `relationship-*`, `case-type-relationship.contract.test.ts`; commit `1ab3934`.

**Acceptance (met):**

- One case links many business objects; one object may participate in many authorized cases.
- Graph reachability never grants authority.

**Current action:** None — closed prerequisite.

---

### WS2-T02 — Add durable inbox and case-intake storage

| Field                   | Value                                             |
| ----------------------- | ------------------------------------------------- |
| **Evidence status**     | **done**                                          |
| **Dependencies / gate** | WS0-T05                                           |
| **Resource locks**      | `database:case-core`, `schema:migration-sequence` |

**Purpose / outcome:** Persist transport receipt, deduplication identity, raw artifact reference, source metadata, acceptance state, quarantine status; separate inbox transport from typed intake.

**Proof:** `migrations/core/000071__case_intake_storage.sql`, case-intake PostgreSQL tests; commit `2815d81`.

**Acceptance (met):**

- Duplicate delivery creates one accepted intake record at storage layer.
- Missing or mismatched artifact commitment fails closed.

**Current action:** None — closed prerequisite.

---

### WS2-T03 — Implement intake acceptance and quarantine vertical

| Field                   | Value                                                                    |
| ----------------------- | ------------------------------------------------------------------------ |
| **Evidence status**     | **done** — `000082__intake_acceptance_commands.sql`; PR #264 / `2b424f8` |
| **Dependencies / gate** | WS2-T02, WS1-T02                                                         |
| **Resource locks**      | `database:case-core`, `contract:operation-catalog`, `api:route-registry` |

**Purpose / outcome:** Typed commands, DB wrappers, HTTP routes, attributed events, and tests for accept, reject, and quarantine.

**Proof:** `packages/contracts/src/intakes.ts`, `packages/database/src/commands/intakes.ts`, `services/api/src/routes-m5.ts`, Gate 2 accept/reject/quarantine cases.

**Acceptance (met):**

- Each state transition is idempotent and attributed.
- Invalid or ambiguous input cannot create a case accidentally.
- Duplicate delivery converges on one intake transition.
- Malformed/unauthorized input cannot create partial intake state.

**Current action:** None — closed.

---

### WS2-T04 — Implement pre-case triage run and work admission

| Field                   | Value                                                                      |
| ----------------------- | -------------------------------------------------------------------------- |
| **Evidence status**     | **done** — `000085__triage_admission.sql`; PR #264 / `2b424f8`             |
| **Dependencies / gate** | WS2-T03                                                                    |
| **Resource locks**      | `database:case-core`, `database:worker-core`, `contract:operation-catalog` |

**Purpose / outcome:** Atomically create run-only triage work linked to intake and input artifact; resolve authorized orchestrator route; create dispatch, events, grants, reservations, outbox.

**Proof:** Public `AdmitCaseIntakeTriage` path; claim materialization includes `intakeId` + `runId`; `triage_run_id` binds claims. Gate 2 triage admission test.

**Acceptance (met):**

- Triage executes before a case exists.
- Claim reveals intake and artifact through authorized references.
- Duplicate admission cannot enqueue two logical triage jobs.
- Rollback leaves no work, dispatch, outbox, or events.

**Current action:** None — closed. WS3-T03 replay must preserve this intake-bound claim shape.

---

### WS2-T05 — Implement immutable resolution candidates and decisions

| Field                   | Value                                                               |
| ----------------------- | ------------------------------------------------------------------- |
| **Evidence status**     | **done** — `000086__resolution_candidates.sql`; PR #264 / `2b424f8` |
| **Dependencies / gate** | WS2-T03, WS2-T04                                                    |
| **Resource locks**      | `database:case-core`, `schema:migration-sequence`                   |

**Purpose / outcome:** Record candidate case IDs or create proposal, confidence, resolver version, evidence, accepted/rejected outcome; preserve prior candidates on decision change.

**Proof:** Discriminated candidate/resolution contracts; Gate 2 immutability and conflict-attention tests.

**Acceptance (met):**

- Prior candidates preserved when decision changes.
- Candidate graph evidence cannot confer case authority.
- Explicit accept/reject/attach/create decision records.

**Current action:** None — closed.

---

### WS2-T06 — Implement atomic attach-or-create resolution

| Field                   | Value                                                                     |
| ----------------------- | ------------------------------------------------------------------------- |
| **Evidence status**     | **done** — `000094__attach_or_create_resolution.sql`; PR #264 / `2b424f8` |
| **Dependencies / gate** | WS2-T01, WS2-T05, Gate 1                                                  |
| **Resource locks**      | `database:case-core`, `contract:operation-catalog`, `api:route-registry`  |

**Purpose / outcome:** Attach intake to authorized existing case or create new case with initial state, participants, evidence links, and one multi-attributed resolution event.

**Proof:** Gate 2 attach, concurrent-create, tenant-denial, and conflicting-candidate tests.

**Acceptance (met):**

- Source-key races converge on one case or explicit conflict.
- No accepted intake remains half-attached.
- Direct case creation without intake remains supported.

**Current action:** None — closed.

---

### WS2-T07 — Implement optional atomic case-start templates

| Field                   | Value                                                              |
| ----------------------- | ------------------------------------------------------------------ |
| **Evidence status**     | **done** — `000095__case_start_templates.sql`; PR #264 / `2b424f8` |
| **Dependencies / gate** | WS2-T06, WS3-T04                                                   |
| **Resource locks**      | `database:case-core`, `database:worker-core`                       |

**Purpose / outcome:** Versioned case-type start policy may instantiate tasks, work, dispatch, events, and outbox in the same commitment as resolution; ordinary `create_case` stays free of universal queue side effects.

**Proof:** Create-only typed template command; claimable `run_plus_task` work backed by the finalized intake artifact; Gate 2 crash/malformed-template rollback test. `startedWork.runId` is required on the contract.

**Acceptance (met):**

- Crash injection proves all-or-nothing case and initial work.
- Replay returns original case/work identities.
- `create_case` alone does not universally enqueue agent work.

**Current action:** None — closed. WS3-T06 settlement must treat template-started `run_plus_task` lineages the same as other WS3-T04 shapes.

---

### WS2-T08 — Implement case graph and timeline queries

| Field                   | Value                                                            |
| ----------------------- | ---------------------------------------------------------------- |
| **Evidence status**     | **done** — `000096__case_graph_queries.sql`; PR #264 / `2b424f8` |
| **Dependencies / gate** | WS2-T06, WS1-T06                                                 |
| **Resource locks**      | `database:case-core`, `api:route-registry`                       |

**Purpose / outcome:** Authorized case projection with participants, related objects, intakes, tasks, runs, waits, actions, artifacts, and keyset timeline queries.

**Proof:** Independent node (`limit`/`after`) and edge (`edgeLimit`/`edgeAfter`) pagination, including 4,100-link traversal; restricted intake nodes redacted; inaccessible candidate targets do not grant authority.

**Acceptance (met):**

- High-cardinality results paginate.
- Hidden objects and events do not leak.
- Query shape does not assume a particular case granularity.

**Current action:** None — closed. Unblocks WS4-T04 after WS4-T02.

---

### WS2-T09 — Prove arbitrary case granularity

| Field                   | Value                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| **Evidence status**     | **done** — Gate 2 suite in `tests/workspace/ws2-intake-case-graph.postgres.test.ts`; PR #264 / `2b424f8` |
| **Dependencies / gate** | WS2-T07, WS2-T08; closes **Gate 2**                                                                      |
| **Resource locks**      | none                                                                                                     |

**Purpose / outcome:** Integration proof that the case model supports caller-selected granularity without domain-specific invariants.

**Proof:** Long-lived many-task/object case, many cases on one parent object, nested relationships without authority, no AP-specific invariants, and end-to-end intake → triage → resolution → graph/timeline.

**Current action:** None — closed. Gate 2 is closed.

---

## Gate 2 — Integration closure checklist

| #   | Pass condition                                                    | Evidence                                      |
| --- | ----------------------------------------------------------------- | --------------------------------------------- |
| 1   | Duplicate delivery → one intake and idempotent accept path        | Gate 2 accept/dedupe test — **met**           |
| 2   | Pre-case triage runs without case; claim exposes intake/artifact  | Gate 2 triage admission test — **met**        |
| 3   | Resolution candidates immutable; evidence does not grant access   | Gate 2 candidate tests — **met**              |
| 4   | Attach-or-create atomic; multi-attributed resolution event        | Gate 2 attach/create tests — **met**          |
| 5   | Optional template startup all-or-nothing                          | Gate 2 template rollback test — **met**       |
| 6   | Authorized graph/timeline queries paginate without leakage        | Gate 2 pagination + redaction tests — **met** |
| 7   | Granularity proof scenarios (many tasks, many cases, nested rels) | Gate 2 granularity test — **met**             |
| 8   | No AP-specific case invariants in core                            | Gate 2 granularity/static review — **met**    |
| 9   | End-to-end intake → triage → resolution → query                   | Gate 2 e2e test — **met**                     |

**Gate 2 closed.** Downstream: WS7 orchestration protocols (intake resolution consumer), WS8-T03 real-stack intake proof, WS6-T02 full operation catalog (still waits on Gates 3–5 as well).

---

## Risks (historical — mitigated)

| Risk                                           | Status                                   |
| ---------------------------------------------- | ---------------------------------------- |
| Gate 1 blocks T06                              | Closed — Gate 1 and T06 both merged      |
| Seeded triage mistaken for T04                 | Closed — public admission command exists |
| Storage-only T02 mistaken for workflow         | Closed — T03–T09 landed                  |
| Graph reachability confused with authorization | Closed — T08/T09 denial tests            |
| Sparse slots 000082–000086                     | Closed — applied; current head `000096`  |

---

## Ambiguities and blockers

| Item                                   | Status                                                                                    |
| -------------------------------------- | ----------------------------------------------------------------------------------------- |
| Gate 1                                 | Closed                                                                                    |
| WS3-T04 for T07                        | Satisfied before merge                                                                    |
| Attention on low-confidence resolution | Implemented as attention/quarantine path in T05; WS4 may still add signal ingestion later |
| Contract regeneration                  | Feature fragments landed with PR #264; WS6-T02 still owns the later canonical-client flip |
| WS4-T04                                | Unblocked on T08; still requires WS4-T02                                                  |

---

## Verification commands (WS2 slice)

```text
pnpm test:postgres -- ws2-intake-case-graph case-intake
pnpm test:contract -- intake-case-graph
pnpm test:unit
```
