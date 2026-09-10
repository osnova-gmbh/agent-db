# AgentDb-Cogit integration sprint assessment

Assessed checkout: `e900eb3` (PR #261), 2026-09-08.

**Later evidence (not part of the original pass):** Gate 1 closed with WS1-T07/T08
(`000084`). Gate 2 closed with WS2-T03–T09 in [PR #264](https://github.com/osnova-gmbh/agent-db/pull/264)
(`2b424f8`, 2026-09-10). Schema head is `000096__case_graph_queries`. Live count
is **29 / 73**. Use `docs/proposals/agentdb-cogit-integration-remaining-work.md`
and the WS1/WS2 workstream docs for current status. The tables below remain the
2026-09-08 snapshot except the WS1-T07/T08 and WS2-T03–T09 rows, which were
reconciled to that later evidence.

Sources:

- `agentdb-cogit-integration-sprint.md`: accepted plan and task dependencies.
- `agentdb-cogit-integration-remaining-work.md`: active execution tracker.
- `../agentdb-build-spec.md`: release authority.
- `../sprints/014-agentdb-production-readiness/014-agentdb-production-readiness.md`: production prerequisites.
- `../../assessment.md`: prototype interpretation and verification detail.

## 1. Sprint overview

Goal: make AgentDb the sole durable coordination authority consumed by Cogit, using one canonical contract and released clients, with restart-safe cases, work, waits, context, artifacts, and execution evidence.

The plan contains 73 tasks across WS0-WS8, organized into six waves: authority, independent foundations, vertical behavior, canonical clients, Cogit migration, real-stack cutover. It is substantially larger than a minimal backend prototype.

The original document's completed status means planning completed, not all implementation completed. The active tracker's baseline lists 18 completed tasks. WS1-T05 producer completion/scope reconciliation and WS1-T06 authorized timelines bring the current evidence-backed count to 20. Five of these are WS0 planning/control tasks.

| Workstream                     | Complete / planned |
| ------------------------------ | -----------------: |
| WS0 authority and controls     |              5 / 5 |
| WS1 event spine                |              8 / 8 |
| WS2 intake and cases           |              9 / 9 |
| WS3 work and settlement        |             3 / 10 |
| WS4 signals and continuation   |              1 / 6 |
| WS5 exact context and traces   |              2 / 9 |
| WS6 canonical clients          |              1 / 6 |
| WS7 Cogit migration            |             0 / 10 |
| WS8 real-stack cutover/release |             0 / 10 |
| Total                          |            29 / 73 |

The 44 incomplete tasks include reusable baseline implementations; they are not 44 equally sized greenfield tasks. Task-count completion is approximately 40%, not an effort-weighted estimate or whole-AgentDb progress percentage. The 2026-09-08 snapshot below this addendum was 20 / 73.

## 2. Fitness scores

| Dimension          | Score / 10 | Evidence                                                                                                                                                                                                                                 |
| ------------------ | ---------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Plan fidelity      |          7 | Accepted scope and ownership are explicit. Full release sequencing is coherent but much broader than a first demo; several historical current-gap statements are stale.                                                                  |
| Execution coverage |          4 | 29 of 73 planned units complete; Gates 0–2 closed. Remaining production gates 3–8 are open.                                                                                                                                              |
| Status honesty     |          8 | Tracker explicitly rejects schema-only completion and explains planning completion. Baseline count is historical rather than a live total.                                                                                               |
| Dependency health  |          6 | Gate 0 complete and next tasks identifiable; migration allocation ledger is historical and ascending-merge wording no longer describes the sparse head. Canonical clients and consumer migration remain behind substantial dependencies. |
| Verification       |          6 | Strong focused unit/PostgreSQL suites and drift checks. Full generated-client/Cogit/packaged restart evidence remains absent.                                                                                                            |

## 3. Item status

### Reading the table

- `done`: named implementation outcome exists with supporting tests or, for WS0, documentary evidence. Not a claim that every test was rerun here.
- `partial`: reusable or directly relevant implementation exists, but accepted behavior or proof is incomplete. This does not imply an active branch.
- `not-started`: no material implementation of the named new outcome was found in the inspected scope. Dependencies may still hold it back.
- Claimed `baseline` means the active tracker includes it among its 18 completed tasks; `checked` means subsequently checked complete; `open` means incomplete in the tracker.

Paths are repository-relative unless explicitly prefixed with the external Cogit checkout. Migration numbers refer to files under `migrations/core/`; source plan sections retain full dependencies, resource locks, acceptance criteria, and likely write sets. No task status was changed by this assessment.

### WS0 - authority, inventory, execution controls

| Task                                  | Claimed  | Evidence status | Proof                                                                                                                                     |
| ------------------------------------- | -------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| WS0-T01 Accept scope                  | baseline | done            | Build spec sections 1.1-1.2; commit `bc74aef`.                                                                                            |
| WS0-T02 Operation matrix              | baseline | done            | `evidence/agentdb-cogit-operation-matrix.md`; maps runtime calls and wire incompatibilities. Snapshot counts are historical.              |
| WS0-T03 Lifecycle decisions           | baseline | done            | Build spec 10.11 and `evidence/agentdb-cogit-lifecycle-decisions.md`.                                                                     |
| WS0-T04 Package/release ownership     | baseline | done            | Build spec 1.4 and `evidence/agentdb-cogit-package-ownership.md`.                                                                         |
| WS0-T05 Migration/resource allocation | baseline | done            | `evidence/agentdb-cogit-execution-ledger.md`; allocation exists and foundation work is merged. Its original pending-commit note is stale. |

### WS1 - immutable events and reconstruction

| Task                                      | Claimed  | Evidence status | Proof                                                                                                                                                 |
| ----------------------------------------- | -------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| WS1-T01 Event envelope                    | baseline | done            | `packages/contracts/src/event-envelope*.ts`, event-envelope contract tests; commit `13b4483`.                                                         |
| WS1-T02 Atomic multi-attribution          | baseline | done            | `000069__event_multi_attribution.sql`, event-multi-attribution PostgreSQL tests; `d039b5d`.                                                           |
| WS1-T03 Case/task event producers         | baseline | done            | `000076__case_task_event_producers.sql`, corresponding producer tests; `7bf3f50`.                                                                     |
| WS1-T04 Worker/execution producers        | baseline | done            | `000077__worker_event_producers.sql`, worker-event tests; `0242993`.                                                                                  |
| WS1-T05 Artifact/context/action producers | checked  | done            | `000078__context_event_producers.sql`, context-event tests; `ccf6c8b`. PR #260 reconciles scope.                                                      |
| WS1-T06 Authorized timelines              | checked  | done            | `000083__event_timeline_projection.sql`, database timeline adapter, routes/catalog, three passing timeline PostgreSQL tests in this session; PR #261. |
| WS1-T07 Declared projection rebuild       | checked  | done            | `000084__projection_rebuild.sql`, fenced rebuild tests; PR #262 / `717474b`.                                                                          |
| WS1-T08 Integrity/redaction/rebuild proof | checked  | done            | Rebuild, failpoint, hash, and authorization coverage on `main`; Gate 1 closed.                                                                        |

### WS2 - intake, arbitrary cases, graph linking

| Task                                      | Claimed  | Evidence status | Proof                                                                                                                               |
| ----------------------------------------- | -------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| WS2-T01 Case/relationship contracts       | baseline | done            | `packages/contracts/src/case-type-*`, `relationship-*`, `case-type-relationship.contract.test.ts`; `1ab3934`.                       |
| WS2-T02 Durable intake storage            | baseline | done            | `000071__case_intake_storage.sql`, case-intake PostgreSQL tests; `2815d81`. Storage outcome only, not public intake resolution.     |
| WS2-T03 Accept/reject/quarantine vertical | checked  | done            | `000082__intake_acceptance_commands.sql`, intake contracts/routes; PR #264 / `2b424f8`.                                             |
| WS2-T04 Pre-case triage admission         | checked  | done            | `000085__triage_admission.sql`; public admission binds `triage_run_id` and intake/artifact claim refs.                              |
| WS2-T05 Resolution candidates/decisions   | checked  | done            | `000086__resolution_candidates.sql`; immutable candidates and explicit decisions.                                                   |
| WS2-T06 Attach-or-create resolution       | checked  | done            | `000094__attach_or_create_resolution.sql`; atomic attach/create with multi-attributed event.                                        |
| WS2-T07 Atomic case-start templates       | checked  | done            | `000095__case_start_templates.sql`; create-only templates start claimable `run_plus_task` work.                                     |
| WS2-T08 Authorized case graph queries     | checked  | done            | `000096__case_graph_queries.sql`; independent node/edge pagination and redaction.                                                   |
| WS2-T09 Arbitrary granularity proof       | checked  | done            | `tests/workspace/ws2-intake-case-graph.postgres.test.ts` closes Gate 2.                                                              |

### WS3 - semantic queue, attempts, settlement

| Task                                       | Claimed  | Evidence status | Proof                                                                                                                                                                 |
| ------------------------------------------ | -------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WS3-T01 Complete claim contract            | baseline | done            | `packages/contracts/src/claim-resource-*`, claim contract tests; `0e7cdff`.                                                                                           |
| WS3-T02 Claim materialization              | baseline | done            | `000075__claim_materialization.sql`, claim shape/concurrency/hardening tests; `9e6dacd`. Durable context binding is separately WS5-T08.                               |
| WS3-T03 Same-worker claim replay           | open     | partial         | Token redaction already exists in `000075`; repeated claim deliberately returns 409 in `claim-materialization.rejections.postgres.test.ts`. Rotation remains missing. |
| WS3-T04 Work/dispatch lineage              | baseline | done            | `000074__work_lineage_settlement_kind.sql`, work-lineage tests; `8f607d1`.                                                                                            |
| WS3-T05 Correct checkpoint/park settlement | open     | partial         | Baseline park/manual resume is tested and passed here; required checkpoint-v2-integrated settlement in reserved `000093` absent.                                      |
| WS3-T06 Deterministic task settlement      | open     | not-started     | No automatic accepted-policy task settlement found; reserved `000089` absent. Manual task transitions are not this outcome.                                           |
| WS3-T07 Dependency unblocking              | open     | not-started     | Insert-time blocking/cycle checks exist; condition_kind and automatic typed unblocking in reserved `000090` absent.                                                   |
| WS3-T08 Dead work/attention/redrive        | open     | not-started     | Retry/expiry baseline exists, but normalized exhausted-work outcome and reserved `000091` absent.                                                                     |
| WS3-T09 Cancellation propagation           | open     | not-started     | Individual cancel commands exist; compound accepted propagation in reserved `000092` absent.                                                                          |
| WS3-T10 Semantic queue projection          | open     | not-started     | No complete authorized queue/dead-work/redrive operation set in current catalog.                                                                                      |

### WS4 - signals, waits, continuation

| Task                                      | Claimed  | Evidence status | Proof                                                                                                                    |
| ----------------------------------------- | -------- | --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| WS4-T01 Signal types and contracts        | baseline | done            | `000070__signal_types.sql`, `signal-type-*`, `signal-instance-*`, related contract/PostgreSQL tests; `b28f8d5`.          |
| WS4-T02 Typed signal ingestion            | open     | not-started     | Reserved `000081` absent; signal contracts are not durable ingestion.                                                    |
| WS4-T03 Recoverability controller mapping | open     | not-started     | Existing scheduler families have no normalized signal-policy controller implementation.                                  |
| WS4-T04 Wait matching/satisfaction        | open     | partial         | Time/manual wait commands exist; authorized event/signal predicates and satisfying evidence in reserved `000097` absent. |
| WS4-T05 Exactly-one continuation          | open     | not-started     | Reserved `000098` absent; scheduler has timer release but not the accepted wait-continuation materialization.            |
| WS4-T06 Continuation races                | open     | partial         | Six-month no-lease/manual-resume test passed; timer-versus-signal/two-coordinator automatic continuation proof missing.  |

### WS5 - artifacts, context, execution trace

| Task                                        | Claimed  | Evidence status | Proof                                                                                                                                                  |
| ------------------------------------------- | -------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| WS5-T01 Finalized evidence bytes            | baseline | done            | `000072__artifact_finalize_required.sql`, artifact-finalization rejection/settlement tests; `12ba8c2`.                                                 |
| WS5-T02 Exact compiled context              | baseline | done            | `000073__compiled_context_exact.sql`, compiled-context exact contract/storage/immutability tests; `ae57710`.                                           |
| WS5-T03 Model-call intent/result            | open     | not-started     | Reserved `000079` absent; no normalized model-call SQL/operation vertical found.                                                                       |
| WS5-T04 Tool-call intent/result             | open     | not-started     | Reserved `000080` absent; no normalized tool-call SQL/operation vertical found.                                                                        |
| WS5-T05 Checkpoint format v2                | open     | partial         | V1 checkpoints and a v2 claim-contract enum exist; v2 writer, compatibility behavior, and reserved `000087` absent.                                    |
| WS5-T06 Capture and retention policy        | open     | not-started     | General classification exists; governed reasoning/transcript capture implementation and proof not found.                                               |
| WS5-T07 Transcript search                   | open     | not-started     | Reserved `000099` absent; no authorized extracted transcript index found.                                                                              |
| WS5-T08 Durable claim/context/trace binding | open     | partial         | Claim/context foundations exist; `000075` explicitly labels claim-local IDs ephemeral until this task. Reserved `000100` absent.                       |
| WS5-T09 Restart/retention trace proof       | open     | partial         | Artifact/context and restore tests exist; complete model/tool transcript restart and retention matrix cannot be proved without missing trace behavior. |

### WS6 - canonical clients

| Task                                      | Claimed  | Evidence status | Proof                                                                                                                                           |
| ----------------------------------------- | -------- | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| WS6-T01 Shadow standard generators        | baseline | done            | `scripts/shadow-clientgen/`, generator/runtime tests, commit `d90f8c0`.                                                                         |
| WS6-T02 Integrate all admitted operations | open     | partial         | Current source catalog/OpenAPI has 71 operations and drift check passes; missing new verticals prevent full admitted-operation parity.          |
| WS6-T03 Canonical Python client           | open     | partial         | Interim custom client and shadow generator exist; canonical typed release wheel/live API proof not established.                                 |
| WS6-T04 Canonical TypeScript client       | open     | partial         | Current generated SDK and shadow transport exist; full candidate publication/live-operation parity not established.                             |
| WS6-T05 Both-client live parity           | open     | partial         | Contract drift fixtures exist; packaged acceptance uses direct fetch, not comprehensive runtime-used operations through both canonical clients. |
| WS6-T06 Canonical release flip            | open     | not-started     | Interim `clients/python/agentdb/` remains; canonical 0.2.0 wheel/tarball digest cutover not established.                                        |

### WS7 - Cogit consumer migration

External spot-check: `C:/cogit/cogit-core/cogit-runtime/`. Existing provisional adapters count as partial reusable work, not completion of the canonical migration. Cogit tests were not run.

| Task                                       | Claimed | Evidence status | Proof                                                                                                                                                                             |
| ------------------------------------------ | ------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| WS7-T01 Pin canonical client candidate     | open    | not-started     | `pyproject.toml` still pins editable `../packages/agentdb-client-python`; Gate 6 candidate absent.                                                                                |
| WS7-T02 Canonical client/auth construction | open    | partial         | `agentdb/client.py` and config build provisional grouped APIs; no canonical cutover.                                                                                              |
| WS7-T03 Claim translation/active session   | open    | partial         | `agentdb/session.py`, `translate.py`, and worker exist but consume provisional claim models.                                                                                      |
| WS7-T04 Heartbeat/park/settlement          | open    | partial         | Existing coordinator calls provisional operations; `agentdb/worker.py` lacks a waiting-to-park settlement branch.                                                                 |
| WS7-T05 Artifact/context/trace seams       | open    | partial         | Provisional artifact/router seams exist; canonical normalized model/tool trace and exact context integration incomplete.                                                          |
| WS7-T06 Portable coordination protocols    | open    | partial         | Existing SDK RunHandle is reusable; full intake/case/wait/checkpoint orchestration protocol not established.                                                                      |
| WS7-T07 Implement orchestration protocols  | open    | not-started     | No demonstrated Cogit intake/attach-or-create consumer. AgentDb server verticals are on `main` (PR #264).                                                                         |
| WS7-T08 Persist/restore loop state         | open    | not-started     | No canonical checkpoint-v2 restore implementation found; required server protocol incomplete.                                                                                     |
| WS7-T09 Remove duplicate production truth  | open    | partial         | Production AgentDb profile rejects a simultaneous SQL store, but `app.py` still selects InMemoryRuntimeStore and constructs CaseService from it. Sole durable authority unproven. |
| WS7-T10 Cogit canonical runtime tests      | open    | partial         | Provisional adapter test infrastructure exists; no canonical-client/live-AgentDb full migration gate established.                                                                 |

### WS8 - real-stack cutover and release

| Task                                       | Claimed | Evidence status | Proof                                                                                                                          |
| ------------------------------------------ | ------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| WS8-T01 Verify Sprint 014 prerequisites    | open    | partial         | Packaging/auth/S3/scheduler/telemetry/restore implementations and tests exist; full named gate closure absent.                 |
| WS8-T02 Real Cogit stack harness           | open    | not-started     | Existing packaged harness does not include real Cogit worker, canonical clients, and the required OIDC integration proof.      |
| WS8-T03 Intake/triage/resolution proof     | open    | not-started     | Required server intake/resolution verticals absent.                                                                            |
| WS8-T04 Execution trace/artifact proof     | open    | partial         | Baseline evidence/artifact tests exist; real Cogit model/tool trace path absent.                                               |
| WS8-T05 Long wait/continuation proof       | open    | partial         | Manual-resume PostgreSQL proof exists; automatic continuation and real Cogit restore absent.                                   |
| WS8-T06 Fencing/retries/cancellation proof | open    | partial         | Baseline stale-worker/concurrent-claim tests exist; replay rotation, dead work, propagation, and real Cogit matrix incomplete. |
| WS8-T07 Reconstruction/security proof      | open    | partial         | Multi-stream authorization tests exist; declared reconstruction and full real-stack proof absent.                              |
| WS8-T08 Independent restart matrix         | open    | partial         | Process-restart and isolated restore tests exist; integrated Cogit/model/tool/all-service matrix absent.                       |
| WS8-T09 Cut over Cogit                     | open    | not-started     | Provisional dependency remains and upstream prerequisites are incomplete.                                                      |
| WS8-T10 Final docs/release evidence        | open    | partial         | Installation/runbooks/manifests exist; integration gate results and immutable release/cutover evidence absent.                 |

### Sprint 014 prerequisite reconciliation

These are outcome-level assessments, not closure of its acceptance gates.

| Outcome                              | Evidence status | Evidence / remaining proof                                                                                                                                                       |
| ------------------------------------ | --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Packaged CLI and real processes      | partial         | `services/agentdb/src/bin.ts` and wiring implement product processes. Older `services/api`/`coordinator` bins remain probe shells; complete packaged query/restart gate missing. |
| Empty-volume standalone deployment   | partial         | `infra/compose/standalone.yaml`, service Dockerfile, install commands, stack test exist; all Gate A requirements were not rerun.                                                 |
| OIDC/worker/callback identity        | partial         | Production verifier and unit tests exist. Packaged acceptance uses test bearer identities, not the full live OIDC matrix.                                                        |
| Concrete canonical contracts/clients | partial         | Current drift check passes; standard-client publication and both-client live parity incomplete.                                                                                  |
| S3 artifact lifecycle                | partial         | Adapter, public upload route, MinIO tests, packaged upload gate, and restore support exist; complete Gate E restart/negative matrix not certified here.                          |
| Scheduler/provider safety            | partial         | Eight scheduler families, leases, freeze behavior, provider registry exist; full multi-process proof and admitted continuation/dead-work behavior remain.                        |
| External metrics and redaction       | partial         | Prometheus exporter and 180 passing unit tests include observability checks; all Gate B-F paths are not exercised together under Gate G.                                         |
| Isolated restore and unfreeze        | partial         | Real dump/restore and S3 verification helpers/tests exist, contrary to the old dump-only gap. Complete packaged Gate H not established.                                          |
| Reproducible release evidence        | partial         | Normal CI runs separate suites including stack/restore. It does not execute `verify:pristine`; no Sprint 014 completion evidence record appended.                                |

## 4. Gaps and misleading signals

1. **Planning status is not implementation status.** The integration sprint explains this correctly; reading only its title/status is misleading.
2. **The foundation is ahead of old prose.** Sprint 014's initial gap inventory and several build-spec milestone boxes are stale. Existing API/S3/auth/restore code must not be reimplemented from scratch.
3. **The baseline count is not a live total.** 18 plus WS1-T05 and WS1-T06 yields 20. The count includes planning work.
4. **A seeded shape is not public admission.** This was true at `e900eb3`. PR #264 added the public intake-to-triage admission transaction.
5. **The long-wait test is manual.** `query-wait-resume.postgres.test.ts` advances the clock and then calls the resume endpoint explicitly. It cannot close automatic continuation gates.
6. **Claim replay failure is an explicit tested gap.** The current implementation protects bearer plaintext but does not rotate credentials and recover the active claim on replay.
7. **Contract generation is not consumer cutover.** Current OpenAPI/interim clients match one another, while Cogit continues to import a different provisional client.
8. **A packaged test is not the complete packaged release gate.** The validator lists three gates, not the full query/worker/intake/wait/restart/Cogit matrix.
9. **Migration head is sparse.** Current head is `000096`. Slots `000079`–`000081`, `000087`–`000093`, and `000097`+ remain reserved and unused. Follow current-head policy before authoring new SQL.
10. **Factory work is orthogonal.** Fixing Factory publication boundaries is necessary for safely using that automation, not a missing AgentDb product feature. Archived Sprint 001 tickets are not an additional backlog.

## 5. Recommended next actions

| Priority | Action using existing scope                                                                                                                                                                                    | Impact                                                                         | Effort                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | ------------------------------------------- |
| 1        | Prove the existing backend query-to-result path from packaged processes and a public-HTTP-only worker, with artifact upload, one restart, and Tenant B denial.                                                 | High: quickest truthful prototype and composition feedback.                    | Small-medium, contingent on failures found. |
| 2        | Independently develop WS3-T03, WS3-T06, WS4-T02, WS5-T03/T04, and WS5-T05 only where existing dependencies/resource ownership allow. Gates 1–2 are closed.                                                       | High: matches the active frontier, rather than resurrecting archived tickets.  | Large across the complete set.              |
| 3        | If an early Cogit prototype is the priority, explicitly approve a bounded development query-only slice of WS6/WS7. Do not call it canonical release or cutover before the current Gate 6-8 prerequisites pass. | High: user-visible integration sooner without hiding contract incompatibility. | Medium-large.                               |
| 4        | Before promising long-running unattended cases, complete accepted checkpoint/park/continuation, settlement, dependency, exhaustion, and cancellation behavior and their races.                                 | High: these are core durability semantics.                                     | Large, several dependent verticals.         |
| 5        | Reconcile status documents and the historical migration ledger when authorized, preserving the release requirements and keeping Factory work separate.                                                         | Medium: prevents incorrect progress estimates and duplicate implementation.    | Small.                                      |

No date forecast is justified without selecting which prototype behavior is required. A backend demo is much closer than a complete Cogit coordination platform; the latter is not a final polish task.

## Verification boundary

This assessment ran build, generated-contract drift, lint, all 180 unit tests, and 8 tests in three PostgreSQL files: `publication-runs`, `query-wait-resume`, and `event-timeline-projection`. All passed. It did not run the full release or Cogit suites. Full details and the local pnpm/Node runtime caveat are in `../../assessment.md`.

Only assessment files were added. No code, existing specification, ticket status, or external Cogit file was modified, and no commit was created.
