# Sprint 015 — WS1: Immutable Events and Reconstruction

**Status:** Planning (execution-ready)
**Workstream:** WS1 — event spine and declared rebuild
**Gate target:** Gate 1 — Event spine ready
**Authority:** `docs/agentdb-build-spec.md` §1.1–1.2; task definitions in `docs/proposals/agentdb-cogit-integration-sprint.md` §10; active status in `docs/proposals/agentdb-cogit-integration-remaining-work.md` §3; evidence in `docs/proposals/sprint-assessment.md` §3 and `assessment.md` §3.

Do not use archived Sprint 001 as execution authority. WS0 (Gate 0) is complete.

---

## Workstream ready frontier

| Priority              | Task        | Why now                                                                                   |
| --------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| **1 (critical path)** | **WS1-T07** | Only open WS1 implementation task; blocks Gate 1 and WS2-T06 attach-or-create             |
| **2 (critical path)** | **WS1-T08** | Closes Gate 1; must prove rebuild safety and extend existing redaction/integrity coverage |
| —                     | WS1-T01–T06 | Closed prerequisites; baseline for T07/T08                                                |

**Immediate dispatch order:** T07 → T08 → Gate 1 evidence.

Migration head: `000083__event_timeline_projection`. Reserved slot for T07: `000084` (`projection_rebuild`). Branch: `integration/ws1-t07-projection-rebuild` per `docs/proposals/evidence/agentdb-cogit-execution-ledger.md` §5.

---

## Dependency order

```text
Gate 0 (WS0 complete)
  └─ WS1-T01 event envelope contract
       └─ WS1-T02 atomic multi-attribution (000069) [done]
            ├─ WS1-T03 case/task producers (000076) [done]
            ├─ WS1-T04 worker/execution producers (000077) [done]
            └─ WS1-T05 context/action producers (000078) [done]
                 └─ WS1-T06 authorized timelines (000083) [done]
                      └─ WS1-T07 declared rebuild (000084) ← frontier
                           └─ WS1-T08 integrity/rebuild tests
                                └─ Gate 1
```

Serialization: hold `database:event-core` for T07; T08 has no exclusive locks but must not overlap T07 merge on event-core surfaces.

---

## Tasks

### WS1-T01 — Define the event-envelope and attribution contract

| Field                   | Value                      |
| ----------------------- | -------------------------- |
| **Evidence status**     | **done**                   |
| **Dependencies / gate** | Gate 0                     |
| **Resource locks**      | `contract:source-registry` |

**Purpose / outcome:** One versioned event envelope with multi-object links, multi-stream membership, classification, retention, bounded payload, optional payload artifact, correlation, causation, and source identity.

**Baseline (exists):** `packages/contracts/src/event-envelope*.ts`, contract tests; commit `13b4483`.

**Missing accepted behavior:** None for this task.

**Acceptance (bounded):**

- One fact can appear in tenant, case, task, run, and execution streams without duplicating the event.
- Credentials and full bodies are structurally excluded from ordinary event payloads.

**Likely write surfaces:** Contract source only (class C — no migration).

**Focused verification:** Event-envelope contract tests; `pnpm test:contract` (envelope slice).

**Current action:** None — closed prerequisite.

---

### WS1-T02 — Implement multi-object and multi-stream atomic append

| Field                   | Value                                              |
| ----------------------- | -------------------------------------------------- |
| **Evidence status**     | **done**                                           |
| **Dependencies / gate** | WS1-T01, WS0-T05                                   |
| **Resource locks**      | `database:event-core`, `schema:migration-sequence` |

**Purpose / outcome:** Internal SQL append primitive: same-tenant link validation, stable-order stream locks, one atomic event + positions, idempotent source identity.

**Baseline (exists):** `migrations/core/000069__event_multi_attribution.sql`, event-multi-attribution PostgreSQL tests; commit `d039b5d`.

**Missing accepted behavior:** None for this task.

**Acceptance (bounded):**

- Rollback leaves no partial links or stream entries.
- Repeated source identity is idempotent.
- Concurrent reversed stream input cannot deadlock under documented lock order.

**Likely write surfaces:** `migrations/core/000069__event_multi_attribution.sql`; event command helpers in `packages/database/`.

**Focused verification:** `pnpm test:postgres` — event-multi-attribution project.

**Current action:** None — closed prerequisite.

---

### WS1-T03 — Migrate case and task event producers

| Field                   | Value                                             |
| ----------------------- | ------------------------------------------------- |
| **Evidence status**     | **done**                                          |
| **Dependencies / gate** | WS1-T02                                           |
| **Resource locks**      | `database:case-core`, `schema:migration-sequence` |

**Purpose / outcome:** Emit one multi-linked event per case/task/participant/wait/attention transition; remove duplicate per-stream emission.

**Baseline (exists):** `migrations/core/000076__case_task_event_producers.sql`, producer tests; commit `7bf3f50`. Wait producers remain here (not WS4).

**Missing accepted behavior:** None for this task.

**Acceptance (bounded):**

- Case timeline retains complete ordering.
- Task events appear in case and task views using one event ID.

**Likely write surfaces:** `migrations/core/000076__case_task_event_producers.sql`; case/task event producer SQL.

**Focused verification:** Case/task event producer PostgreSQL tests.

**Current action:** None — closed prerequisite.

---

### WS1-T04 — Migrate run, work, attempt, and execution event producers

| Field                   | Value                                               |
| ----------------------- | --------------------------------------------------- |
| **Evidence status**     | **done**                                            |
| **Dependencies / gate** | WS1-T02                                             |
| **Resource locks**      | `database:worker-core`, `schema:migration-sequence` |

**Purpose / outcome:** Attribute events across run, case, task, work, attempt, execution, and tenant audit streams with worker fencing on every write.

**Baseline (exists):** `migrations/core/000077__worker_event_producers.sql`, worker-event tests; commit `0242993`.

**Missing accepted behavior:** None for this task.

**Acceptance (bounded):**

- Run-plus-task execution produces one causally connected trace.
- Task-only park and settlement always have a valid subject.

**Likely write surfaces:** `migrations/core/000077__worker_event_producers.sql`; worker event producer SQL.

**Focused verification:** Worker event producer PostgreSQL tests.

**Current action:** None — closed prerequisite.

---

### WS1-T05 — Migrate artifact, context, and action producers

| Field                   | Value                                                |
| ----------------------- | ---------------------------------------------------- |
| **Evidence status**     | **done**                                             |
| **Dependencies / gate** | WS1-T02                                              |
| **Resource locks**      | `database:context-core`, `schema:migration-sequence` |

**Purpose / outcome:** Attach evidence artifacts, manifests, snapshots, and actions to causing events and affected objects. Signal ingestion → WS4-T02; model/tool producers → WS5-T03/T04.

**Baseline (exists):** `migrations/core/000078__context_event_producers.sql`, context-event tests; PR #260 scope reconciliation.

**Missing accepted behavior:** None for this task scope (downstream signal/model/tool verticals are separate tasks).

**Acceptance (bounded):**

- Trace navigates from execution event to evidence and back without embedding artifact bodies.

**Likely write surfaces:** `migrations/core/000078__context_event_producers.sql`; context/action event producers.

**Focused verification:** Context event producer PostgreSQL tests.

**Current action:** None — closed prerequisite.

---

### WS1-T06 — Implement authorized event and timeline projection

| Field                   | Value                                       |
| ----------------------- | ------------------------------------------- |
| **Evidence status**     | **done**                                    |
| **Dependencies / gate** | WS1-T03, WS1-T04, WS1-T05                   |
| **Resource locks**      | `database:event-core`, `api:route-registry` |

**Purpose / outcome:** Authorized projection for tenant, case, task, run, execution, and object timelines with classification/purpose/retention enforcement, redaction, and keyset pagination.

**Baseline (exists):** `migrations/core/000083__event_timeline_projection.sql`, database timeline adapter, routes/catalog entries; three passing timeline PostgreSQL tests (PR #261).

**Missing accepted behavior:** None for read projection (rebuild is WS1-T07).

**Acceptance (bounded):**

- Tenant B receives no existence signal.
- Artifact-only grant reveals no sibling events.
- Authorized readers receive stable redaction metadata.
- Cursor pagination by canonical stream position.

**Likely write surfaces:** `migrations/core/000083__event_timeline_projection.sql`; `packages/database/` timeline adapters; `services/api/` routes; contract operation fragments.

**Focused verification:** `event-timeline-projection.postgres.test.ts`; timeline authorization/redaction cases.

**Current action:** None — closed prerequisite for T07/T08 and WS2-T08.

---

### WS1-T07 — Define and implement declared projection rebuild

| Field                   | Value                                                     |
| ----------------------- | --------------------------------------------------------- |
| **Evidence status**     | **not-started**                                           |
| **Dependencies / gate** | WS1-T03, WS1-T04 (T06 done strengthens read/compare path) |
| **Resource locks**      | `database:event-core`, `coordinator:scheduler`            |

**Purpose / outcome:** Register rebuildable projections; coordinator-only fenced rebuild into isolated shadow projections; compare commitments before atomic replacement; prohibit work/model/tool/action/timer/queue dispatch during rebuild.

**Baseline (exists):** Multi-attribution append (T02), migrated producers (T03–T05), authorized timeline reads (T06). Lifecycle doc notes no new tables for rebuild (`agentdb-cogit-lifecycle-decisions.md` §1).

**Missing accepted behavior:**

- Rebuildable projection registry.
- Coordinator fenced rebuild command and scheduler integration.
- Shadow projection build, commitment compare, conditional swap.
- Explicit failure for unsupported/incomplete history.
- Rebuild audit event (identity, version, source bounds, result).

**Acceptance (bounded):**

- Rebuilt supported case/task/run projections match source commitments.
- Unsupported history fails explicitly.
- No external effect or queue publication occurs during rebuild.

**Likely write surfaces:**

- `migrations/core/000084__projection_rebuild.sql` (class B — command-only)
- Coordinator rebuild handler in `services/coordinator/`
- Rebuild SQL/commands in `packages/database/` (event-core)
- Optional contract/coordinator operation registration (serialize with `api:route-registry` if exposed)

**Focused verification:** New PostgreSQL tests — supported projection rebuild match; unsupported history explicit failure; failpoint before/after shadow swap; assert no outbox/queue side effects during rebuild.

**Current action:** **Implement now.** Reserve slot 000084, branch `integration/ws1-t07-projection-rebuild`, hold `database:event-core` + `coordinator:scheduler` until merge.

---

### WS1-T08 — Add event integrity, redaction, and rebuild tests

| Field                   | Value                               |
| ----------------------- | ----------------------------------- |
| **Evidence status**     | **partial**                         |
| **Dependencies / gate** | WS1-T06, WS1-T07; closes **Gate 1** |
| **Resource locks**      | none                                |

**Purpose / outcome:** Executable proof that the event spine satisfies Gate 1 pass conditions.

**Baseline (exists):** Multi-stream hash/attribution tests; concurrent append tests; WS1-T06 authorization, non-existence-leak, and redaction timeline tests.

**Missing accepted behavior:**

- Golden vectors against **final** post-T07 event/rebuild shape.
- Reversed stream/object lock order concurrency coverage (if not fully covered).
- Deterministic rebuild commitment tests and unsupported-history failure tests.
- Failpoints before and after shadow replacement.
- Gate 1 closure checklist evidence bundle.

**Acceptance (bounded):**

- Multi-stream hash vectors pass.
- Concurrent append tests pass.
- Redaction and negative authorization tests pass (complete WS1-T06 boundary set).
- Projection rebuild produces deterministic commitments.
- Gate 1: one fact → one identity; atomic links/streams; authorized/redacted reads; safe declared rebuild.

**Likely write surfaces:** `tests/workspace/*event*`, `*projection*`, `*rebuild*` PostgreSQL tests only (class C).

**Focused verification:** `pnpm test:postgres` (WS1-focused suite); re-run timeline authorization tests after T07 merge.

**Current action:** **Start after T07 lands.** Extend existing integrity tests; do not claim Gate 1 until T07 behavior is proven.

---

## Gate 1 — Integration closure checklist

| #   | Pass condition                                                                           | Evidence required                                               |
| --- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| 1   | One accepted fact has one immutable event identity                                       | Multi-stream tests; no duplicate per-stream IDs for same source |
| 2   | All applicable object links and stream positions appended atomically                     | T02 rollback/idempotency tests still pass at head               |
| 3   | Case/task/work/context producers emit single multi-attributed events                     | T03–T05 producer tests green                                    |
| 4   | Timeline reads enforce grants, classification, purpose, retention                        | T06 three-test matrix + T08 negative authorization              |
| 5   | Redaction hides payload fields and links without existence leakage                       | Tenant B / artifact-only grant cases                            |
| 6   | Declared projections rebuild into shadow, compare, swap only on match                    | T07 + T08 rebuild tests                                         |
| 7   | Rebuild dispatches no work, model calls, tools, actions, timers, or queue jobs           | Coordinator/outbox assertions in rebuild tests                  |
| 8   | Unsupported or incomplete history fails explicitly; live projection untouched on failure | T08 failpoint tests                                             |

**Gate 1 blocks:** WS2-T06 (attach-or-create resolution event), WS6-T02 full operation integration, WS8-T07 reconstruction proof.

---

## Risks

| Risk                                                   | Mitigation                                                                                              |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Treating timeline reads (T06) as rebuild (T07)         | T07 is the only open implementation; T08 cannot close Gate 1 without it                                 |
| Rebuild triggers side effects                          | Explicit prohibition in T07 acceptance; test outbox/queue in T08                                        |
| Concurrent T07 with WS2 routes on `api:route-registry` | T07 prefers coordinator path; serialize any HTTP exposure with WS2-T03/T06 per ledger §6.4              |
| Sparse migration head / slot drift                     | Confirm head `000083` before authoring `000084`; follow pre-release rewrite policy in remaining-work §1 |
| Partial T08 coverage mistaken for Gate 1               | Require rebuild + failpoint proof, not only existing attribution/timeline tests                         |
| Downstream WS2-T06 blocked indefinitely                | Prioritize T07→T08; WS2 can advance T03–T05 in parallel (see WS2 doc)                                   |

---

## Verification commands (WS1 slice)

```text
pnpm test:postgres -- event-multi-attribution event-timeline-projection projection-rebuild
pnpm test:contract
pnpm test:unit
```

Full gate owner runs complete suites per proposal §18 and `assessment.md` verification boundary.
