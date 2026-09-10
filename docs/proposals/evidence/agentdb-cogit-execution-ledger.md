# WS0-T05 — Migration slots, resource ownership, and execution ledger

**Status:** Accepted (dispatcher authority for WS1–WS5 SQL work)
**Date:** 2026-09-04
**Task:** WS0-T05 — Allocate migration slots and resource ownership
**Branch:** `feature/agentdb-cogit-integration`
**Recorded at commit:** `bc74aef9d0fd9bd5bbf4afe74649f847b7ec6e99` (`bc74aef`)
**Working tree note:** WS0-T03/T04 build-spec and evidence edits may be uncommitted
at ledger update time; they do not alter migration head evidence below.

**Authority:** `docs/proposals/agentdb-cogit-integration-sprint.md` §7.4–§7.6,
§WS0-T05; `docs/agentdb-build-spec.md` §1.1–§1.4, §10.11; this document is the
collision-free allocation map required before parallel SQL subagents run.

---

## 1. Accepted proposal baseline

| Field                                    | Value                                                                                                                                                                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proposal                                 | `docs/proposals/agentdb-cogit-integration-sprint.md` (accepted for execution 2026-09-04; scope admitted in build spec §1.1–§1.2)                                                                                                               |
| Integration branch                       | `feature/agentdb-cogit-integration`                                                                                                                                                                                                            |
| Last committed WS0 work                  | `bc74aef` — WS0-T01 authority amendment                                                                                                                                                                                                        |
| Evidence artifacts (WS0)                 | `docs/proposals/evidence/agentdb-cogit-operation-matrix.md` (WS0-T02), `docs/proposals/evidence/agentdb-cogit-lifecycle-decisions.md` (WS0-T03), `docs/proposals/evidence/agentdb-cogit-package-ownership.md` (WS0-T04), this ledger (WS0-T05) |
| Sprint 014                               | Prerequisite; not duplicated by this sprint                                                                                                                                                                                                    |
| Next migration sequence (reserved start) | `000069`                                                                                                                                                                                                                                       |

---

## 2. Gate 0 task status

| Task                                        | Status       | Evidence                                                                                |
| ------------------------------------------- | ------------ | --------------------------------------------------------------------------------------- |
| WS0-T01 — Accept scope / amend build spec   | **Complete** | Build spec §1.1–§1.2; commit `bc74aef`                                                  |
| WS0-T02 — Operation matrix                  | **Complete** | `docs/proposals/evidence/agentdb-cogit-operation-matrix.md`                             |
| WS0-T03 — Lifecycle reconciliation          | **Complete** | Build spec §1.3, §10.11; `docs/proposals/evidence/agentdb-cogit-lifecycle-decisions.md` |
| WS0-T04 — Package names / release ownership | **Complete** | Build spec §1.4; `docs/proposals/evidence/agentdb-cogit-package-ownership.md`           |
| WS0-T05 — Migration slots / resource map    | **Complete** | This document                                                                           |

**Gate 0 — Baseline ready:** **Passed (objective evidence checks).** All five WS0
tasks are complete on branch `feature/agentdb-cogit-integration`. Coordinating agent
should review and commit outstanding WS0 evidence (build spec §1.3–§1.4, evidence
docs) before spawning WS1–WS5 SQL subagents.

**Product SQL work (WS1–WS5):** Authorized after coordinating-agent commit of Gate 0
artifacts. Until then, no `migrations/core/` writes.

---

## 2a. Current head (reconciled 2026-09-10)

The 2026-09-04 snapshot in §3 is historical. Do not treat `000068` as the live
head.

| Surface                 | Value                                                                          |
| ----------------------- | ------------------------------------------------------------------------------ |
| Live head identity      | `000104__cancellation_propagation`                                             |
| Gate 1 slot             | `000084__projection_rebuild` — applied                                         |
| Gate 2 slots            | `000082`, `000085`, `000086`, `000094`, `000095`, `000096` — applied (PR #264) |
| WS3 forward slots       | `000101`–`000104` — claim replay, settlement, dependencies, cancellation       |
| Still reserved / unused | `000079`–`000081`, `000087`, `000091`, `000093`, `000097`–`000100`, `000105`+  |

Next SQL work must read the filesystem head and reserve one unused slot. Never
edit a released migration. Reservations below the live head are historical only:
the prefix-verifying runner requires all new migrations to sort after the head.

---

## 3. Immutable migration head evidence (read 2026-09-04)

| Surface                                         | Value                                                              |
| ----------------------------------------------- | ------------------------------------------------------------------ |
| Filesystem corpus                               | 66 files under `migrations/core/`                                  |
| Head identity                                   | `000068__scheduler_security_hardening`                             |
| Head SHA-256 (normalized SQL)                   | `98d7d40decc63296e54eb70a43260242211be37800be46bf6a7b59dbc2f88781` |
| `RELEASE_MANIFEST.components.schema`            | `000068__scheduler_security_hardening`                             |
| `docs/release-manifest.json` ↔ discover parity | **Match** (`discoverCoreMigrations('.')` vs manifest)              |
| Next free slot                                  | `000069`                                                           |

### Naming and checksum rules (binding)

- Filename: `NNNNNN__slug.sql` — six-digit sequence; slug `[a-z][a-z0-9]*(?:_[a-z0-9]+)*`
- Checksum: SHA-256 lowercase hex after UTF-8 BOM strip and CRLF/CR → LF only
  (`packages/db-core/src/migration/normalize.ts`, `migrations/core/README.md`)
- Applied migrations are immutable; forward fixes use a new slot only
- Each new slot requires updating **three surfaces**: filesystem,
  `packages/platform-runtime/src/release-manifest.ts`, `docs/release-manifest.json`

### Corpus gaps relevant to WS1–WS5 (confirmed absent)

No matches in `migrations/core/` for: `case_intake`, `resolution_candidate`,
`signal_type`, `signal_instance`, `model_call`, `tool_call` tables. Intake transport
only: `core.inbox_messages` (`000013__reliability_and_rls.sql`). Event append today
is single-object / single-stream (`core.append_event` in `000014__command_helpers.sql`).

---

## 4. WS1–WS5 task inventory and classification

The proposal enumerates **42 tasks** across WS1–WS5 (not 43):

| Workstream | Tasks   |  Count |
| ---------- | ------- | -----: |
| WS1        | T01–T08 |      8 |
| WS2        | T01–T09 |      9 |
| WS3        | T01–T10 |     10 |
| WS4        | T01–T06 |      6 |
| WS5        | T01–T09 |      9 |
| **Total**  |         | **42** |

### Classification key

| Class                                     | Meaning                                                                             | Reserved slot? |
| ----------------------------------------- | ----------------------------------------------------------------------------------- | :------------: |
| **A — DDL / primitive forward migration** | New tables, types, indexes, or a new internal SQL primitive                         |      Yes       |
| **B — Command-only forward migration**    | `CREATE OR REPLACE FUNCTION` / query SQL only; no new persistent relations          |      Yes       |
| **C — No forward migration (no SQL)**     | Contracts, TypeScript coordinator logic, HTTP routes without new SQL, or tests only |       No       |

Every class **A** or **B** task receives exactly one reserved slot. Class **C**
tasks ship no `migrations/core/` file.

**Reconciliation:** 32 reserved slots (A + B) + 10 no-slot tasks (C) = **42 total**.

Earlier preflight narrative was inconsistent when it implied 43 WS1–WS5 tasks while
reporting 32 + 10 = 42. The correct arithmetic is **32 + 10 = 42**; there is no
43rd WS1–WS5 task in the proposal.

### 4.1 Class A — DDL or primitive (12 tasks)

| Task    | Evidence                                                                                                                                                                          |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WS1-T02 | `schema:migration-sequence`; multi-object/multi-stream append primitive; likely `*__event_multi_attribution.sql`                                                                  |
| WS2-T02 | `schema:migration-sequence`; persist case-intake storage (no intake tables today)                                                                                                 |
| WS2-T05 | `schema:migration-sequence`; resolution candidates / decisions storage                                                                                                            |
| WS3-T02 | `schema:migration-sequence`; complete claim materialization                                                                                                                       |
| WS3-T04 | **Binding lifecycle correction:** persistent work lineage and settlement-kind fields on `work_items` (build spec §10.11 task settlement; proposal WS3-T04 dispatch normalization) |
| WS3-T07 | **Binding lifecycle correction:** typed dependency condition DDL on `task_dependencies` (proposal WS3-T07 “typed dependency conditions”; build spec §10.11 dependency unblocking) |
| WS4-T01 | Normalized signal-type versions; no signal DDL in corpus                                                                                                                          |
| WS4-T02 | Signal instances + ingestion; depends on WS4-T01 DDL                                                                                                                              |
| WS5-T02 | Exact compiled-context binding; extends `compiled_context_snapshots` (`000051__context.sql`)                                                                                      |
| WS5-T03 | Model-call intent/result trace tables                                                                                                                                             |
| WS5-T04 | Tool-call intent/result trace tables                                                                                                                                              |
| WS5-T07 | Searchable transcript projection tables/indexes (optional `vector` profile)                                                                                                       |

### 4.2 Class B — Command-only forward migration (20 tasks)

| Task    | Evidence                                                                                             |
| ------- | ---------------------------------------------------------------------------------------------------- |
| WS1-T03 | `schema:migration-sequence`; rewrite case/task event producers                                       |
| WS1-T04 | `schema:migration-sequence`; rewrite run/work/attempt/execution producers                            |
| WS1-T05 | `schema:migration-sequence`; rewrite artifact/context/action producers                               |
| WS1-T06 | Authorized event/timeline projection SQL + routes (`database:event-core`)                            |
| WS1-T07 | Projection rebuild command; lifecycle doc: no new tables (`agentdb-cogit-lifecycle-decisions.md` §1) |
| WS2-T03 | Database wrappers for intake accept/reject/quarantine                                                |
| WS2-T04 | Pre-case triage admission commands                                                                   |
| WS2-T06 | Attach-or-create resolution commands                                                                 |
| WS2-T07 | Case-start template commands                                                                         |
| WS2-T08 | Case graph / timeline query functions                                                                |
| WS3-T03 | Same-worker claim replay (`database:worker-core`)                                                    |
| WS3-T05 | Park / checkpoint settlement (requires WS5-T05 checkpoint v2)                                        |
| WS3-T06 | Deterministic task settlement (commands only; settlement-kind fields in WS3-T04)                     |
| WS3-T08 | Exhausted work / attention                                                                           |
| WS3-T09 | Cancellation propagation                                                                             |
| WS4-T04 | Wait matching / satisfaction SQL (commands; depends on WS2-T08 queries)                              |
| WS4-T05 | Exactly-one continuation materialization                                                             |
| WS5-T01 | Require finalized artifact bytes (command guard changes)                                             |
| WS5-T05 | Checkpoint format v2 reader/writer (`agentdb.checkpoint.v1` today in `000045__resume_and_query.sql`) |
| WS5-T08 | Bind claim / execution to context and trace                                                          |

### 4.3 Class C — No forward migration (10 tasks)

| Task    | Evidence                                                                                       |
| ------- | ---------------------------------------------------------------------------------------------- |
| WS1-T01 | Event envelope contract only (`contract:source-registry`)                                      |
| WS1-T08 | Tests only (`Resources: none`)                                                                 |
| WS2-T01 | Case-type / relationship contracts only                                                        |
| WS2-T09 | Tests only                                                                                     |
| WS3-T01 | Claim payload contract only                                                                    |
| WS3-T10 | Semantic queue HTTP projection only; no `database:*` resource; no database wrappers in outcome |
| WS4-T03 | Controller recoverability mapping (`coordinator:scheduler` TypeScript only)                    |
| WS4-T06 | Tests only                                                                                     |
| WS5-T06 | Reasoning / transcript retention contract only                                                 |
| WS5-T09 | Restart / security tests only                                                                  |

---

## 5. Reserved migration slot ledger (topologically ordered)

Sequence numbers define **apply order**. Only one subagent may hold
`schema:migration-sequence` when authoring or merging a migration file.

| Slot   | Task    | Branch                                             | Reserved slug                  | Class |
| ------ | ------- | -------------------------------------------------- | ------------------------------ | ----- |
| 000069 | WS1-T02 | `integration/ws1-t02-event-multi-attribution`      | `event_multi_attribution`      | A     |
| 000070 | WS4-T01 | `integration/ws4-t01-signal-types`                 | `signal_types`                 | A     |
| 000071 | WS2-T02 | `integration/ws2-t02-case-intake-storage`          | `case_intake_storage`          | A     |
| 000072 | WS5-T01 | `integration/ws5-t01-artifact-finalize-required`   | `artifact_finalize_required`   | B     |
| 000073 | WS5-T02 | `integration/ws5-t02-compiled-context-exact`       | `compiled_context_exact`       | A     |
| 000074 | WS3-T04 | `integration/ws3-t04-work-lineage-settlement-kind` | `work_lineage_settlement_kind` | A     |
| 000075 | WS3-T02 | `integration/ws3-t02-claim-materialization`        | `claim_materialization`        | A     |
| 000076 | WS1-T03 | `integration/ws1-t03-case-task-event-producers`    | `case_task_event_producers`    | B     |
| 000077 | WS1-T04 | `integration/ws1-t04-worker-event-producers`       | `worker_event_producers`       | B     |
| 000078 | WS1-T05 | `integration/ws1-t05-context-event-producers`      | `context_event_producers`      | B     |
| 000079 | WS5-T03 | `integration/ws5-t03-model-call-trace`             | `model_call_trace`             | A     |
| 000080 | WS5-T04 | `integration/ws5-t04-tool-call-trace`              | `tool_call_trace`              | A     |
| 000081 | WS4-T02 | `integration/ws4-t02-signal-ingestion`             | `signal_ingestion`             | A     |
| 000082 | WS2-T03 | `integration/ws2-t03-intake-acceptance-commands`   | `intake_acceptance_commands`   | B     |
| 000083 | WS1-T06 | `integration/ws1-t06-event-timeline-projection`    | `event_timeline_projection`    | B     |
| 000084 | WS1-T07 | `integration/ws1-t07-projection-rebuild`           | `projection_rebuild`           | B     |
| 000085 | WS2-T04 | `integration/ws2-t04-triage-admission`             | `triage_admission`             | B     |
| 000086 | WS2-T05 | `integration/ws2-t05-resolution-candidates`        | `resolution_candidates`        | A     |
| 000087 | WS5-T05 | `integration/ws5-t05-checkpoint-format-v2`         | `checkpoint_format_v2`         | B     |
| 000088 | WS3-T03 | `integration/ws3-t03-claim-replay`                 | `claim_replay`                 | B     |
| 000089 | WS3-T06 | `integration/ws3-t06-task-settlement`              | `task_settlement`              | B     |
| 000090 | WS3-T07 | `integration/ws3-t07-task-dependency-conditions`   | `task_dependency_conditions`   | A     |
| 000091 | WS3-T08 | `integration/ws3-t08-exhausted-work-attention`     | `exhausted_work_attention`     | B     |
| 000092 | WS3-T09 | `integration/ws3-t09-cancellation-propagation`     | `cancellation_propagation`     | B     |
| 000093 | WS3-T05 | `integration/ws3-t05-park-checkpoint-settlement`   | `park_checkpoint_settlement`   | B     |
| 000094 | WS2-T06 | `integration/ws2-t06-attach-or-create-resolution`  | `attach_or_create_resolution`  | B     |
| 000095 | WS2-T07 | `integration/ws2-t07-case-start-templates`         | `case_start_templates`         | B     |
| 000096 | WS2-T08 | `integration/ws2-t08-case-graph-queries`           | `case_graph_queries`           | B     |
| 000097 | WS4-T04 | `integration/ws4-t04-wait-matching`                | `wait_matching`                | B     |
| 000098 | WS4-T05 | `integration/ws4-t05-wait-continuation`            | `wait_continuation`            | B     |
| 000099 | WS5-T07 | `integration/ws5-t07-transcript-projections`       | `transcript_projections`       | A     |
| 000100 | WS5-T08 | `integration/ws5-t08-claim-context-trace-bind`     | `claim_context_trace_bind`     | B     |
| 000101 | WS3-T03 | `feature/ws3-queue-settlement`                     | `claim_replay`                 | B     |
| 000102 | WS3-T06 | `feature/ws3-queue-settlement`                     | `task_settlement`              | B     |
| 000103 | WS3-T07 | `feature/ws3-queue-settlement`                     | `task_dependency_conditions`   | A     |
| 000104 | WS3-T09 | `feature/ws3-queue-settlement`                     | `cancellation_propagation`     | B     |

**Forward-slot correction (2026-09-10):** `000088`, `000089`, `000090`, and
`000092` were reserved before Gate 2 advanced the live head to `000096`. Adding
those files later would diverge the applied migration prefix on upgraded
databases. WS3 therefore landed their immutable replacements at `000101`–`000104`.
The lower reservations are retired and must never be authored. Blocked WS3-T05
and WS3-T08 must likewise receive new forward slots when their prerequisites land.

**Topological fix (000095–000100):** WS2-T08 (000096) now precedes WS4-T04 (000097),
satisfying the WS2-T08 → WS4-T04 dependency. WS2-T07 (000095) follows WS2-T06 (000094)
and WS3-T04 (000074).

### Schema version tracking after slot 000100

No slot is pre-reserved beyond `000100`. Every migration in this ledger updates
`core.component_versions.schema` to its own identity, and the coordinating
integration agent advances both release-manifest `components.schema` values and
`SCHEMA_SURFACE` to the highest integrated migration. This preserves build
specification §9.1's rule that the schema surface is the highest applied core
migration.

WS6-T06 does **not** invent a schema milestone beyond `000100`. It may allocate
the next slot only if Gate 6 requires a real forward schema change; otherwise
the schema surface remains the highest migration already integrated.

---

## 6. Exclusive resource ownership map

Tasks sharing any resource below must **not** run concurrently (proposal §7.4).

### 6.1 Global exclusive resources

`authority:build-spec`, `schema:migration-sequence`, `database:event-core`,
`database:case-core`, `database:worker-core`, `database:context-core`,
`contract:source-registry`, `contract:operation-catalog`,
`contract:generated-artifacts`, `api:route-registry`, `coordinator:scheduler`,
`artifact:storage-contract`, `release:manifest`, `cogit:agent-sdk-contracts`,
`cogit:runtime-agentdb`, `cogit:python-client`, `cogit:typescript-client`,
`stack:standalone-compose`

### 6.2 Per-task resource claims (WS1–WS5)

| Task    | Exclusive resources                                                        |
| ------- | -------------------------------------------------------------------------- |
| WS1-T01 | `contract:source-registry`                                                 |
| WS1-T02 | `database:event-core`, `schema:migration-sequence`                         |
| WS1-T03 | `database:case-core`, `schema:migration-sequence`                          |
| WS1-T04 | `database:worker-core`, `schema:migration-sequence`                        |
| WS1-T05 | `database:context-core`, `schema:migration-sequence`                       |
| WS1-T06 | `database:event-core`, `api:route-registry`                                |
| WS1-T07 | `database:event-core`, `coordinator:scheduler`                             |
| WS1-T08 | _(none)_                                                                   |
| WS2-T01 | `database:case-core`, `contract:source-registry`                           |
| WS2-T02 | `database:case-core`, `schema:migration-sequence`                          |
| WS2-T03 | `database:case-core`, `contract:operation-catalog`, `api:route-registry`   |
| WS2-T04 | `database:case-core`, `database:worker-core`, `contract:operation-catalog` |
| WS2-T05 | `database:case-core`, `schema:migration-sequence`                          |
| WS2-T06 | `database:case-core`, `contract:operation-catalog`, `api:route-registry`   |
| WS2-T07 | `database:case-core`, `database:worker-core`                               |
| WS2-T08 | `database:case-core`, `api:route-registry`                                 |
| WS2-T09 | _(none)_                                                                   |
| WS3-T01 | `contract:source-registry`                                                 |
| WS3-T02 | `database:worker-core`, `schema:migration-sequence`                        |
| WS3-T03 | `database:worker-core`                                                     |
| WS3-T04 | `database:worker-core`, `contract:operation-catalog`                       |
| WS3-T05 | `database:worker-core`, `database:context-core`                            |
| WS3-T06 | `database:worker-core`, `database:case-core`                               |
| WS3-T07 | `database:case-core`                                                       |
| WS3-T08 | `database:worker-core`, `database:case-core`                               |
| WS3-T09 | `database:worker-core`, `database:case-core`                               |
| WS3-T10 | `contract:operation-catalog`, `api:route-registry`                         |
| WS4-T01 | `contract:source-registry`, `database:case-core`                           |
| WS4-T02 | `database:case-core`, `contract:operation-catalog`, `api:route-registry`   |
| WS4-T03 | `coordinator:scheduler`                                                    |
| WS4-T04 | `database:case-core`                                                       |
| WS4-T05 | `database:worker-core`, `coordinator:scheduler`                            |
| WS4-T06 | _(none)_                                                                   |
| WS5-T01 | `artifact:storage-contract`, `database:context-core`                       |
| WS5-T02 | `database:context-core`, `contract:source-registry`                        |
| WS5-T03 | `database:context-core`, `contract:operation-catalog`                      |
| WS5-T04 | `database:context-core`, `contract:operation-catalog`                      |
| WS5-T05 | `database:context-core`                                                    |
| WS5-T06 | `contract:source-registry`                                                 |
| WS5-T07 | `database:context-core`                                                    |
| WS5-T08 | `database:worker-core`, `database:context-core`                            |
| WS5-T09 | _(none)_                                                                   |

### 6.3 Branch ownership rule

- **One branch per task:** `integration/ws{N}-t{NN}-{kebab-slug}` (matches §5).
- **One writer per exclusive resource** at a time; dispatcher assigns branch + slot
  before spawning a subagent.
- **Merge order:** ascending slot number on `feature/agentdb-cogit-integration`
  (or integration PRs targeting it); never reorder applied migrations.
- **`schema:migration-sequence`:** global serialization for migration **file creation
  and merge** even when other resources differ.

### 6.4 Serialization edges (mandatory)

| Edge                                                                                 | Reason                                                                                                |
| ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| **WS5-T05 → WS3-T05**                                                                | Slot 000087 must apply before 000093; park/settlement requires checkpoint v2                          |
| **WS1-T02 → WS1-T03/T04/T05**                                                        | Producers depend on multi-attribution primitive                                                       |
| **WS1-T03/T04/T05 → WS1-T06/T07**                                                    | Projection/rebuild depends on migrated producers                                                      |
| **WS2-T02 → WS2-T03**                                                                | Intake commands depend on intake DDL                                                                  |
| **WS2-T03 → WS2-T04/T05**                                                            | Triage and resolution depend on intake vertical                                                       |
| **WS3-T02 → WS3-T03/WS5-T08**                                                        | Replay and context bind depend on claim materialization                                               |
| **WS3-T04 → WS2-T07/WS4-T05**                                                        | Case-start templates and continuation depend on dispatch normalization                                |
| **WS4-T01 → WS4-T02**                                                                | Ingestion depends on signal-type DDL                                                                  |
| **WS4-T02 → WS4-T04**                                                                | Wait matching depends on normalized signals                                                           |
| **WS2-T08 → WS4-T04**                                                                | Slots 000096 before 000097; wait matching depends on case graph queries                               |
| **WS3-T04 → WS3-T07**                                                                | Settlement-kind / lineage fields (000074) precede dependency-condition DDL (000090)                   |
| **Gate 1 (WS1-T08) → WS2-T06**                                                       | Attach-or-create requires event spine gate                                                            |
| **WS4-T03 → WS3-T08**                                                                | Exhausted-work controller behavior should land before/alongside dead-work SQL (cross-workstream edge) |
| **`contract:source-registry`:** WS1-T01, WS2-T01, WS3-T01, WS4-T01, WS5-T02, WS5-T06 | Single contract writer                                                                                |
| **`contract:operation-catalog`:** WS2-T03/T04/T06, WS3-T04/T10, WS4-T02, WS5-T03/T04 | Serialize OpenAPI operation fragments                                                                 |
| **`api:route-registry`:** WS1-T06, WS2-T03/T06/T08, WS3-T10, WS4-T02                 | Serialize HTTP route registration                                                                     |
| **`release:manifest` migration/schema surfaces:** coordinating agent per wave        | Feature subagents must not append migration identities; see §6.5                                      |
| **Final standard-generated clients and package artifact digests:** WS6-T06 (Gate 6)  | Canonical generator flip, package version, and immutable artifact digests                             |

### 6.5 Release manifest and generated-artifact ownership (proposal §7.6)

#### Per-wave coordinating integration agent (parent dispatcher)

For each integration wave, **one coordinating agent** (not feature subagents) owns:

- Appending each new migration identity to **both** manifest migration lists:
  `docs/release-manifest.json` (`core.migrations`) and
  `packages/platform-runtime/src/release-manifest.ts` (`RELEASE_MANIFEST.core.migrations`)
- Advancing `components.schema` in both release manifests and `SCHEMA_SURFACE`
  in `packages/contracts/src/catalog.ts` to the highest integrated migration;
  each migration itself updates `core.component_versions.schema` to the same
  identity
- Running manifest parity / migration contract tests after each SQL merge
- When contract source changes in the wave, regenerating the current OpenAPI,
  Python client, and TypeScript client exactly once and updating their source
  digests before the wave gate

**Rule:** Every applied forward migration must appear in both lists or
`discoverCoreMigrations` parity checks fail (`verify-run.ts`,
`extension-manifest.static.test.ts`). Feature subagents deliver SQL files only;
the coordinating agent merges migration-list and schema-surface updates in the
same integration PR as the migration. Contract feature agents edit source
schemas and operation fragments only; the coordinating agent owns generated
parity for that wave.

#### WS6-T06 at Gate 6 (exclusive final client-release surfaces)

**WS6-T06 — Flip canonical client outputs and release metadata** alone owns:

- Replacing interim generated trees with the standard-generator outputs after
  shadow parity passes
- Building Python and TypeScript publication artifacts
- Final `RELEASE_MANIFEST.components.openapi`, `generatedClients.*`, package
  versions, and immutable wheel/tarball artifact digests
- Binding package/import names from WS0-T04 (build spec §1.4)
- A schema-surface change only when accompanied by a real forward migration;
  no metadata-only schema bump

#### WS1–WS5 feature subagents

Edit **source schemas and operation fragments only**. Do not regenerate clients,
mutate `docs/openapi.json`, `packages/sdk/src/generated.ts`, or client trees.
Do not edit manifest migration lists, compatibility constants, or generated
artifacts; the per-wave coordinating agent owns those integration surfaces.

---

## 7. Verification commands

Run after any migration slot is populated or before declaring a SQL task complete.

| Purpose                              | Command                                                                                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Discover corpus + digests            | `node -e "const {discoverCoreMigrations}=require('./packages/db-core/dist/migration/index.js'); const m=discoverCoreMigrations('.'); console.log(m[m.length-1]);"` |
| Migration verify (requires PG)       | `node scripts/migrate-core.mjs verify`                                                                                                                             |
| Migration status                     | `node scripts/migrate-core.mjs status`                                                                                                                             |
| Filename / checksum unit tests       | `pnpm exec vitest run tests/workspace/migration-input.contract.test.ts`                                                                                            |
| Runner immutability (PG integration) | `pnpm exec vitest run tests/workspace/migration-runner.postgres.test.ts`                                                                                           |
| Manifest ↔ filesystem contract      | `pnpm exec vitest run tests/workspace/extension-manifest.static.test.ts tests/workspace/security-boundaries.contract.test.ts`                                      |
| Normative / spec provenance          | `pnpm check:spec-provenance`                                                                                                                                       |
| Static product gates                 | `pnpm verify`                                                                                                                                                      |
| Full Docker gate suite               | `node scripts/verify-gates.mjs` (see `scripts/gate-manifest.json`)                                                                                                 |

---

## 8. WS0-T05 acceptance checklist

| Criterion                                       | Status                       |
| ----------------------------------------------- | ---------------------------- |
| Read actual migration head                      | ✅ §3                        |
| Every SQL-owning task has unique slot           | ✅ 32 slots §5               |
| Class C tasks documented with no slot           | ✅ §4.3                      |
| 32 + 10 = 42 WS1–WS5 tasks reconciled           | ✅ §4                        |
| Parallel tasks non-overlapping or explicit edge | ✅ §6.4                      |
| Collision-free resource map published           | ✅ §6                        |
| Generated-artifact single-writer named          | ✅ §6.5                      |
| No unowned slot beyond 000100                   | ✅ §5                        |
| Topological slot order dependency-safe          | ✅ §5 (000096 before 000097) |
| Class A/B counts reconciled (12 + 20 = 32)      | ✅ §4                        |

---

## 9. Remaining blockers

| ID  | Blocker                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| B1  | **Gate 0 commit pending** — coordinating agent must commit WS0 evidence (build spec §1.3–§1.4, evidence docs, this ledger) before WS1–WS5 SQL merges |
| B2  | **WS5-T07 optional `vector` extension** — confirm environment before slot 000099                                                                     |
| B3  | **WS1-T02 hash-chain** — golden vectors may require explicit versioning (proposal acceptance)                                                        |
| B4  | **INC-01..INC-07 wire reconciliation** — package identity resolved (WS0-T04); HTTP/model mismatches remain WS1–WS6 scope (operation matrix)          |

---

## 10. WS0-T05 subagent return (evidence)

### Files changed

- `docs/proposals/evidence/agentdb-cogit-execution-ledger.md` _(created; must-fix review applied)_

### Behavior implemented

- Published collision-free migration slot ledger (`000069`–`000100`): **12 class A**,
  **20 class B**, **10 class C** (42 WS1–WS5 tasks).
- Fixed topological violation: WS2-T08 (000096) precedes WS4-T04 (000097).
- Reclassified WS3-T04 and WS3-T07 as class A per binding lifecycle corrections.
- Updated Gate 0 to passed (objective checks); WS0-T04 complete.
- Split release-manifest ownership: coordinating agent per wave (migration lists);
  WS6-T06 alone (schema milestone + client digests).

### Generated artifacts

- None (documentation only).

### Migration / compatibility implications

- Next applied migration must be `000069__event_multi_attribution` (WS1-T02) after Gate 0 commit.
- Each merge through slot `000100` requires coordinating-agent manifest list append (both surfaces).
- The coordinating agent advances `components.schema` and `SCHEMA_SURFACE` with
  each integrated migration; no metadata-only Gate 6 schema bump is allowed.

### Blockers

- See §9.
