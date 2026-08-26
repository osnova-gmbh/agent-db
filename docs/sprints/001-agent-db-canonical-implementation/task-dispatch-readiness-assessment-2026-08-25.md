# Sprint 001 Task Dispatch Readiness Assessment

**Date:** 2026-08-25  
**Scope:** Phase 0 and Phases A–G  
**Canonical authority:** `cogit-core/docs/proposals/012-agent-db/agent.db -- full spec.md`, version 1.1  
**Overall verdict:** **BLOCK automated implementation dispatch**

## Executive conclusion

The new Phase 0 tickets are a useful mechanical repair plan, but they do not
yet reconcile the implementation backlog with AgentDb specification 1.1.
Running Phase 0 through `001O` as written would produce a valid scheduler over
an invalid backlog.

Continue with manual Phase 0 remediation only. Do not dispatch implementation
tasks in Phases A–G until:

1. the canonical specification is synchronized into this repository;
2. the publication, event, run, reservation, and optional-profile models are
   regenerated from specification 1.1;
3. the task tree is resliced around canonical Stages 0–7;
4. requirement, decision, prohibition, and acceptance-test coverage is
   regenerated;
5. the machine-readable DAG passes after those semantic changes.

## Inventory and structural health

| Item                                                         | Result                              |
| ------------------------------------------------------------ | ----------------------------------- |
| Executable tickets                                           | 923: 15 in Phase 0 and 908 in A–G   |
| Markdown files under `tasks/`                                | 932: 923 tickets and 9 README files |
| Duplicate ticket IDs                                         | 0                                   |
| Explicit broken dependency targets                           | 0                                   |
| Explicit dependency cycles                                   | 0                                   |
| YAML frontmatter coverage                                    | 0 / 923                             |
| Tasks containing Unicode dependency ranges                   | 149                                 |
| Gate files with materialized membership                      | 0 / 7                               |
| Mandatory tasks absent from gate ancestor closure            | 510                                 |
| Parent/composition relationships not encoded as dependencies | 450                                 |
| Resource-lock declarations                                   | 0 / 923                             |
| Existing sprint DAG scripts                                  | 0                                   |
| Existing scheduler/worker workflows                          | 0                                   |

The ID and link structure is usable. The semantic source and executable
scheduling metadata are not.

## Phase 0 verdict

**Verdict:** **REVISE, then execute manually**

Phase 0 may remain the repair spine, but most tickets need edits and additional
semantic-reconciliation tickets must be inserted before `001O`.

### Required edits to existing Phase 0 tickets

| Ticket | Decision | Required change                                                                                                                                                                                                        |
| ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `001A` | Change   | Use `core` for the protected schema across the settled Sprint 001 documentation tree including overview, architecture boundaries, READMEs, gate excerpts, and Phase 0; require zero sprint-wide obsolete-name matches. |
| `001B` | Change   | Point to the consolidated specification 1.1 dated 2026-08-25, not the old split/draft normative document. Depend on new `001P`. Mark embedded line excerpts stale until `001V`.                                        |
| `001C` | Change   | Do more than text replacement. Split or rename `A-012` and `A-DB-001` into distinct `schema_migrations` and `component_versions` contracts, then update migrator, readiness, audit, and NFR dependencies.              |
| `001D` | Change   | Define one machine-readable gate-membership format and one worked example. Fix `B-FR-019` by moving it to its actual execution phase. Depend on the Stage 0–7 mapping from new `001T`.                                 |
| `001E` | Change   | Define the full YAML schema first and apply it to all 923 tickets, including Phase 0. Use dynamic file discovery rather than a hard-coded count. Depend on `001B` and the semantic regeneration.                       |
| `001F` | Change   | Re-audit all range expressions and expand both Markdown and YAML dependencies. Support multiple ranges on one line and recalculate the edge count from source.                                                         |
| `001G` | Change   | Derive locks only after canonical ticket identities stabilize. Include migration slots, OpenAPI/contract sources, golden fixtures, normative documents, `state.json`, and `sprint-manifest.json`.                      |
| `001H` | Keep     | Reconcile Sprint 013 evidence with current repository state. Keep this independent from canonical task regeneration.                                                                                                   |
| `001I` | Split    | Create an optional early commit ticket for mechanical fixes and a final authoritative commit ticket after `001P`–`001V`, YAML, dependencies, and resource locks. Never label the early commit dispatch-ready.          |
| `001J` | Change   | Compile a dynamic task set and validate all required YAML fields. Treat `unlocks` as derived information, not scheduling authority.                                                                                    |
| `001K` | Change   | Validate materialized gate membership, Stage/profile tags, resource locks, phase monotonicity, and semantic authority version in addition to cycles and missing dependencies.                                          |
| `001L` | Change   | Document manual `workflow_dispatch` bootstrap. Require scheduler concurrency protection around `state.json`. Block live dispatch until `001N`.                                                                         |
| `001M` | Change   | Define the exact integration with `codex-factory.yml`: reusable workflow or synthetic issue adapter. Specify how completion is detected after merge and where `pnpm check` runs.                                       |
| `001N` | Change   | Make branch protection and CODEOWNERS mandatory before non-dry dispatch. Protect the canonical spec, manifest, state, migrations, contracts, and workflow files.                                                       |
| `001O` | Change   | The initial Phase A ready frontier is `{A-001}`, not `A-001`–`A-008`. Fail if old entities or old specification versions remain. Block unless all new semantic-remediation tickets pass.                               |

### Missing Phase 0 tickets

Add these before considering Phase 0 complete:

| Proposed ID | Required ticket                                                                                                                                                                                                      |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `001P`      | Synchronize the consolidated AgentDb specification 1.1 into this repository and make it the sole task-generation source.                                                                                             |
| `001Q`      | Regenerate the publication model: publishers, definitions, immutable versions, installations, deployments, pools, and pool workers.                                                                                  |
| `001R`      | Remove tenant `agents`, `register_agent`, and related contracts; replace them with definition/version/installation/principal commands and the `/v1/agents` compatibility projection.                                 |
| `001S`      | Regenerate the event model: event type versions, platform/tenant scope, event stream heads, platform and tenant audit streams, run/execution streams, typed platform links, encoding fixtures, and append algorithm. |
| `001T`      | Map every sprint phase and gate to canonical Stages 0–7 and profile-gated tracks.                                                                                                                                    |
| `001U`      | Regenerate trace tickets for 65 FRs, 17 NFRs, 31 decisions, 30 prohibitions, and all current acceptance bullets.                                                                                                     |
| `001V`      | Regenerate or semantically diff all schema, command, API, integration, and QA tickets against specification 1.1.                                                                                                     |
| `001W`      | Add capability-profile selection, absence behavior, and `capability_not_installed` gates for optional physical contracts.                                                                                            |
| `001X`      | Reconcile ticket counts, phase READMEs, registries, gate lists, and overview tables after regeneration.                                                                                                              |

## Phase A — executable foundation

**Verdict:** **BLOCK**

The toolchain and security scaffolding is reusable, but the identity and event
verticals target the pre-reconciliation architecture.

### Ticket changes

| Ticket group                                                                                          | Required change                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `A-012`, `A-DB-001`, `A-013`, `A-019`, `A-020`, `A-088`, `A-NFR-010`                                  | Replace the combined migration ledger with separate `schema_migrations` and `component_versions` contracts and tests.                                                                            |
| `A-015`, `A-032`, `A-DEC-002`, `A-093`, `A-106`                                                       | Use `core` and `tenant_t_<opaque>`; refresh decisions and gates from specification 1.1.                                                                                                          |
| `A-050`–`A-056`, `A-DB-011`, `A-DB-012`, `A-DB-018`, `A-CMD-010`–`A-CMD-013`, `A-FR-004`, `A-API-006` | Remove the tenant-agent model. Replace or move these into the Stage 2 publisher/definition/version/installation/deployment/pool model. `/v1/agents` becomes a compatibility projection.          |
| `A-058`, `A-DB-019`                                                                                   | Split stable `object_types` from immutable `object_type_versions`; operational objects pin a version.                                                                                            |
| `A-069`–`A-076`, `A-DB-024`–`A-DB-029`, `A-CMD-022`, `A-CMD-023`                                      | Rewrite for `scope_kind`, `event_type_versions`, `event_stream_heads`, null-safe platform allocation, platform/tenant audit streams, typed platform links, unified append, and external anchors. |
| `A-071`                                                                                               | Freeze the exact `agentdb-event-v1` encoding and cross-language golden fixtures.                                                                                                                 |
| `A-091`, `A-093`, `A-106`                                                                             | Replace the old Phase A gate with canonical Stage 0 and Stage 1 gates.                                                                                                                           |
| `A-099`–`A-105`                                                                                       | Keep only the minimal baseline catalog/module seed mandatory. Defer expanded governance contracts behind profiles.                                                                               |

### Phase A tasks that are mostly reusable after source refresh

- `A-001`–`A-011`: package, CI, image, and toolchain scaffolding;
- `A-021`–`A-030`: roles, RLS, and security harness;
- `A-031`–`A-049`: tenant, organization, workspace, principal, and membership
  foundations;
- `A-057`–`A-068`: selective object registry and relationships, after adding
  immutable type versions;
- `A-077`–`A-081`: inbox, outbox, idempotency, and maintenance foundations;
- `A-082`–`A-087`: API transaction wrapper and generated-contract pipeline.

## Phase B — publication/query, work, and cases

**Verdict:** **BLOCK AND RESLICE**

Phase B currently jumps to cases and Stage 3 coordination while canonical
Stage 2—the executable publication/query vertical—is absent.

### Ticket changes and moves

| Ticket group                                        | Required change                                                                                                                                                |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `B-001`–`B-018`                                     | Move case types, cases, participants, state, and completion work to the Stage 4 slice. Refresh source-less case and object/type-version rules.                 |
| `B-027`–`B-031`                                     | Rewrite work/execution parents for run-only, task-only, and run-plus-task cases; inherit publication routing and require attempts before production execution. |
| `B-034`                                             | Add immutable `model_call_intents` and model-call budget reservations before provider dispatch.                                                                |
| `B-038`–`B-047`                                     | Keep queue adapter work in Stage 2, but make it depend on run admission, publication routing, and deterministic dispatch identity.                             |
| `B-048`–`B-057`, `B-073`–`B-075`, `B-082`           | Retain relevant claim/heartbeat/settlement work in Stage 2 after adding runs, grants, reservations, and pool-worker context.                                   |
| `B-058`–`B-065`, `B-075`, `B-076`, `B-080`, `B-081` | Move park, redrive, dead-letter, checkpoints, and coordination hardening to Stage 3.                                                                           |
| `B-CMD-024`–`B-CMD-028`, `B-066`                    | Move schedule/timer command ownership to Phase C or add hard dependencies on the Phase C implementation.                                                       |
| `B-077`                                             | Rewrite the vertical as query → run → grant → reservations → run-only work → dispatch → pool claim → attempt → execution → result artifact → restart.          |
| `B-083`                                             | Replace its gate with the canonical Stage 2 publication/run/admission gate.                                                                                    |
| `B-FR-019`                                          | Move to the phase containing its actual dependency instead of depending forward on `C-041`.                                                                    |

### New Stage 2 ticket slice

Create schema, command, API, integration, and QA tickets for:

- publishers, definitions, immutable versions, installations, deployments,
  deployment pools, and worker identities;
- entitlement and quota snapshots;
- object-backed runs, exclusive `run_access_grants`, and `run_event_stream`;
- usage, occupancy, and model-call budget reservations;
- query route selection and the atomic `accept_query` transaction;
- `/v1/queries`, `/v1/runs/*`, publication/install/deploy/pool resources, and
  the `/v1/agents` compatibility projection;
- shared-pool claim-derived tenant context;
- every test in canonical §33.10.

## Phase C — long-running coordination

**Verdict:** **BLOCK**

The feature coverage is close to Stage 4, but command ownership, intake,
provenance, and gate dependencies are incomplete.

### Exact command-parent corrections

| Command leaves           | Required parent |
| ------------------------ | --------------- |
| `C-CMD-006`, `C-CMD-007` | `C-017`         |
| `C-CMD-009`–`C-CMD-011`  | `C-021`         |
| `C-CMD-012`–`C-CMD-014`  | `C-025`         |
| `C-CMD-015`–`C-CMD-018`  | `C-026`         |

Update the matching dependencies and Phase C README rows.

### Other Phase C changes

| Ticket           | Required change                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `C-037`, `C-040` | Treat context-manifest linkage as nullable until Phase D, then add a full-resume proof dependency.                                     |
| `C-041`          | Remove action mutation from this phase or move that part to Phase D. Include all current decision/attempt paths in the fencing matrix. |
| `C-046`          | Replace direct ingress-to-case behavior with inbox → `case_intakes` → resolution candidates → explicit resolution/quarantine.          |
| `C-048`          | Depend on all coordination integrations and `C-QA-001`–`C-QA-003`, not only two parent tickets.                                        |

Add command/API tickets for handoff expiry/completion, schedule/timer commands,
waits, signals, attention, decisions, and handoffs.

Add or pull forward missing prerequisites:

- `case_intakes` and `case_resolution_candidates`;
- intake acceptance/proposal/resolution/quarantine commands;
- immutable `case_state_facts`;
- `event_stream_heads`, `run_event_stream`, and `platform_audit_stream`.

## Phase D — actions, context, evidence

**Verdict:** **PARTIAL; BLOCK AS A GATE**

Most Stage 5 actions/context/evidence work is correctly placed and can be
retained. It cannot close until event streams and artifact upload fencing exist.

| Ticket                   | Required change                                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `D-052`                  | Block stream tests on `event_stream_heads`, `run_event_stream`, and the unified append implementation.            |
| `D-057`                  | Add an explicit dependency on `C-047` completion-registry integration.                                            |
| `D-058`–`D-062`          | Keep projection/history distinctions, but make them required by the Stage 4/5 release gate.                       |
| `D-064`                  | Include `D-058`–`D-062` and all Stage 5 acceptance members.                                                       |
| `D-CMD-004`, `D-CMD-005` | Ensure approval/rejection commands depend on the actual action approval implementation, not only the HTTP parent. |

Add:

- `D-065`: `artifact_upload_leases` plus allocate, extend, finalize, abort, and
  consume behavior;
- `D-066`: upload fencing, orphan-cleanup race, run-grant authorization, and
  event lock-order tests.

## Phase E — domain platform and optional analytics

**Verdict:** **BLOCK; PROFILE GATING IS INVERTED**

Keep the baseline catalog/reference-data slice mandatory. Make optional physical
families profile-gated and absent from baseline migrations.

### Mechanical ticket groups

| Group                       | Tickets                                                                                                         | Required change                                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Ingestion/analytics profile | `E-024`–`E-034`, `E-048`, `E-049`, `E-DB-004`–`E-DB-008`, `E-FR-038`, `E-FR-039`                                | Mark optional, add signed profile dependency, and require no baseline DDL.                                  |
| Learning profile            | `E-035`–`E-038`, `E-050`, `E-DB-001`, `E-CMD-001`–`E-CMD-011`, `E-API-002`, `E-FR-041`, `E-QA-001`, `E-PRO-018` | Mark optional and install commands/routes only after profile acceptance.                                    |
| Reference modules           | `E-016`, `E-017`, `E-023`                                                                                       | Remove from mandatory phase gate; treat as explicitly selected reference modules.                           |
| Module installation         | `E-010`–`E-012`, `E-CMD-012`–`E-CMD-014`                                                                        | Split migrator-owned baseline seed from profile-gated tenant module installation.                           |
| Over-broad API hub          | `E-039`, `E-API-001`, `E-FR-040`                                                                                | Split baseline eval behavior from optional learning/module administration; move FR-040 evidence to Phase D. |
| Gate                        | `E-051`                                                                                                         | Add baseline negative tests for absent optional APIs/tables and `capability_not_installed`.                 |

Add a signed capability-profile manifest, profile-acceptance workflow, and
FR-065 verification ticket.

## Phase F — governed schema evolution

**Verdict:** **BLOCK; ENTIRE PHASE MUST BE PROFILE-GATED**

The workflow decomposition is useful, but it must not create governance tables
or commands in the baseline release.

| Ticket group                                                                               | Required change                                                                                                     |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| `F-003`–`F-029`, `F-DB-001`–`F-DB-006`, `F-CMD-001`–`F-CMD-004`, related FR/DEC/PRO leaves | Mark optional and require an accepted governance profile. Baseline migrations must omit these tables.               |
| `F-030`                                                                                    | Remove learning-command verification owned by Phase E; retain runtime-DDL denial and schema-planning separation.    |
| `F-034`                                                                                    | Rewrite as the canonical Stage 6 positive gate after profile acceptance and add an explicit baseline negative gate. |
| Phase entry                                                                                | Depend on the Stage 5 gate, baseline catalog, and profile-acceptance ticket.                                        |

Add one mandatory baseline test proving runtime DDL fails and schema-change
commands/routes return `capability_not_installed`.

## Phase G — hosted migration and final verification

**Verdict:** **BLOCK AS FINAL RELEASE GATE**

Migration and one-writer cutover coverage is strong. Traceability and release
aggregation still target the old specification.

### Required ticket changes

| Ticket                    | Required change                                                                                                                                                              |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `G-063`                   | Expand from 48 to 65 FRs and add FR-049–FR-065 children.                                                                                                                     |
| `G-064`                   | Expand from 12 to 17 NFRs and add NFR-013–NFR-017.                                                                                                                           |
| `G-065`                   | Expand from 21 to 31 resolved decisions and regenerate every decision leaf.                                                                                                  |
| `G-067`                   | Expand and renumber the prohibition suite to all 30 current prohibitions.                                                                                                    |
| `G-DEC-019`               | Rewrite for current decision 19: independent usage, occupancy, and model-call reservation lifecycles.                                                                        |
| `G-QA-015`                | Test installation, definition/version, deployment, pool, worker, and attempt-route mismatches.                                                                               |
| `G-057`                   | Add run-scope grant negative tests.                                                                                                                                          |
| `G-066`                   | Replace the obsolete spike with the tenant-schema operational-envelope measurement spike.                                                                                    |
| `G-070`                   | Aggregate every §33 suite and all phase gates, including the new publication/run/admission suite.                                                                            |
| `G-072`                   | Rewrite against canonical Stage 7: revision/tombstone races, one-writer cutover, public gateway boundary, restore drill, operational envelope, dedicated fallback, and SLOs. |
| `G-037`, `G-061`, `G-069` | Refresh `core` naming and release-consistency requirements.                                                                                                                  |

### Missing final-verification tickets

Add:

- FR-049–FR-065 verification;
- NFR-013–NFR-017 verification;
- decisions 22–31;
- the missing/renumbered prohibitions;
- all sixteen §33.10 publication/run/admission tests;
- two run-grant scope tests from §33.2;
- public gateway/no-duplicate-ledger verification;
- operational-envelope publication;
- Proposal 013 end-to-end trace;
- release-blocking spec/migration/OpenAPI/SDK/test consistency.

## Cross-phase scheduler and dependency changes

1. Define whether `parent` is informational or a hard scheduling relationship.
   If integration parents aggregate leaves, encode `requiredLeaves` explicitly
   and make completion depend on those leaves.
2. Materialize every gate member rather than assuming all same-phase tasks.
3. Assign a unique migration slot or owned migration path to every schema leaf.
4. Use resource locks for:
   - migration sequences;
   - generated OpenAPI/SDK sources;
   - canonical encoding fixtures;
   - shared state-machine definitions;
   - normative documents;
   - scheduler state and manifest files.
5. Store machine states as `pending`, `ready`, `dispatched`, `in_progress`,
   `completed`, `failed`, or `blocked`; derive readiness from dependencies and
   locks.
6. Make canonical specification version/checksum a manifest field and fail the
   compiler when a ticket was generated from another version.

## Safe execution order

1. `001P`: synchronize specification 1.1 into this repository.
2. `001Q` + `001R` + `001S`: reconcile publication, tenant-agent removal, and
   events in parallel.
3. `001T`: reslice Stages 0–7.
4. `001U`: regenerate requirements, decisions, prohibitions, and acceptance
   suites.
5. `001V`: regenerate/diff all implementation tickets.
6. `001W`: add capability-profile gating.
7. `001X`: reconcile counts and indexes.
8. Run revised `001A`–`001D` and `001H`.
9. Run revised `001E`, then `001F` + `001G`.
10. Run final `001I` commit.
11. Run `001J` → `001K` → `001L` → `001M` → `001N`.
12. Run revised `001O`; require ready frontier `{A-001}`.
13. Dispatch canonical Stage 0, then Stage 1.
14. Dispatch the new Stage 2 publication/query vertical.
15. Continue through Stages 3–7 only after each canonical gate passes.

## Work that may continue now

Safe work is limited to:

- revised Phase 0 authority and semantic reconciliation;
- DAG/compiler/validator design after the semantic ticket tree stabilizes;
- low-risk repository/toolchain scaffolding that does not encode schema,
  command, event, or API identities.

Do not implement Phase A–G schema, command, API, or gate tickets as currently
written.

## Cogit-core synchronization

The canonical reconciliation was committed and synchronized separately:

- documentation commit: `22f2d479`
- merge commit on `main`: `8176b6ad`
- non-force push completed successfully
- local and remote `main` are synchronized

The AgentDb repository should sync its normative copy from that committed
authority before regenerating Sprint 001.
