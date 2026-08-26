---
id: 001W
phase: '0'
stage: null
executionPhase: '0'
kind: implementation
optional: false
profile: control-plane
controlPlane: true
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: false
dependencies:
  - 001V
unlocks:
  - 001A
  - 001C
  - 001D
  - 001O
  - 001X
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships: []
resources: []
migrationSlot: null
---

# 001W: Add capability-profile gating tickets

**Phase:** 0 — Pre-dispatch semantic reconciliation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `blocked` until `001V` completes  
**Dependencies:** [`001V`](001v-regenerate-or-diff-implementation-tickets-against-spec-v1-1.md)  
**Unlocks:** [`001A`](001a-bulk-rename-agent-core-to-core-in-all-sprint-001-task-files.md), [`001C`](001c-replace-schema-versions-references-with-normative-table-names.md), [`001D`](001d-fix-phase-inversion-and-materialize-gate-membership.md), [`001X`](001x-reconcile-ticket-counts-readmes-registries-gate-lists.md), [`001O`](001o-dry-run-scheduler-and-validate-ready-frontier.md)  
**Canonical source:** `§§18.8, 20, 23.10, 30, 31 FR-065, 33, 34 Stage 6` in [`docs/normative/agent.db -- full spec.md`](../../../../normative/agent.db%20--%20full%20spec.md)

## Objective

Make substantive edits to the regenerated Phase E and Phase F ticket families so
the baseline release advertises one signed capability profile while every
optional physical family remains absent until its own signed profile is
accepted. Add the tickets and gate evidence that make
`capability_not_installed`, profile acceptance, and the absence of baseline DDL
executable requirements rather than prose-only intentions.

## Required mutation

This is an implementation ticket over the backlog, not an audit or report.
Completion requires a real diff in both `tasks/phase-e/` and `tasks/phase-f/`.
Edit existing ticket metadata, dependencies, scope, tests, and acceptance
criteria; split mixed baseline/optional tickets; and create narrowly scoped
tickets where the regenerated tree has no owner. Merely listing affected IDs or
changing a README does not complete `001W`.

The edits must preserve these canonical rules:

1. Every release publishes a signed capability profile and checksummed manifest.
2. The baseline semantic catalog and baseline physical families remain
   mandatory.
3. Optional tables, commands, and APIs become physical compatibility
   commitments only after a signed capability-profile version accepts them.
4. Baseline migrations create no DDL for an unaccepted optional family.
5. Before acceptance, every affected command or endpoint returns the stable
   error code `capability_not_installed`.
6. Generated schema snapshots, migrations, OpenAPI, SDK artifacts, and tests
   agree with the accepted profile.
7. Every ticket added, moved, split, or rewritten by `001W` records exactly one
   canonical stage, named profile/track, and gate assignment under the mapping
   policy established by `001T`.

## Phase E edit set

Reconcile each listed family and its parent/child dependency closure. A positive
implementation or positive-path verification for an optional capability must be
optional, must name its capability profile, and must depend on the ticket that
implements signed profile acceptance.

| Family                    | Tickets requiring substantive reconciliation                                                                    | Required result                                                                                                                                                                                        |
| ------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Signed profile authority  | New focused tickets as needed                                                                                   | Publish the signed baseline profile and checksummed manifest; verify signature, version, selected capabilities, and artifact checksums; record acceptance before any selected optional migration runs. |
| Reference modules         | `E-016`, `E-017`, `E-023`                                                                                       | Remove them from the mandatory baseline gate and make each an explicitly selected signed module/profile path.                                                                                          |
| Existing optional modules | `E-018`–`E-022`                                                                                                 | Add explicit signed-profile selection, no-baseline-DDL, and absent-capability behavior rather than relying only on `Optional: yes`.                                                                    |
| Module installation       | `E-010`–`E-012`, `E-CMD-012`–`E-CMD-014`                                                                        | Split migrator-owned baseline catalog seed/verification from profile-gated tenant module installation, upgrade, and disable behavior.                                                                  |
| Ingestion and analytics   | `E-024`–`E-034`, `E-048`, `E-049`, `E-DB-004`–`E-DB-008`, `E-FR-038`, `E-FR-039`                                | Mark the positive family optional, require accepted ingestion/analytics profile evidence, and prohibit its tables from baseline migrations.                                                            |
| Learning                  | `E-035`–`E-038`, `E-050`, `E-DB-001`, `E-CMD-001`–`E-CMD-011`, `E-API-002`, `E-FR-041`, `E-QA-001`, `E-PRO-018` | Mark the positive family optional and install its tables, commands, and routes only after learning-profile acceptance.                                                                                 |
| Advanced capabilities     | `E-040`–`E-046`, `E-API-005`, `E-API-006`, and their regenerated leaves                                         | Require the corresponding accepted profile and stable absence behavior for graph, vector, text-to-SQL, dynamic interface, experiment, and knowledge capabilities.                                      |
| Mixed API aggregate       | `E-039`, `E-API-001`, `E-FR-040`                                                                                | Keep baseline evaluation behavior separate from optional learning/module administration; retain FR-040 evidence with its canonical Phase D behavior.                                                   |
| Phase gate                | `E-051` and any regenerated Stage 6 gate children                                                               | Add mandatory baseline-negative evidence for absent optional APIs/tables and `capability_not_installed`; keep selected-profile positive suites outside the baseline closure.                           |

Do not leave an optional leaf under a mandatory aggregate that causes it to run
without profile selection. Conversely, do not make the baseline semantic
catalog, signed baseline manifest, or absence tests optional.

## Phase F edit set

Phase F positive schema-governance automation is a profile-gated Stage 6
capability. Extract mandatory baseline denial/absence behavior from its positive
implementation path.

1. Mark `F-003`–`F-029`, `F-DB-001`–`F-DB-006`, and
   `F-CMD-001`–`F-CMD-004` optional and dependent on an accepted governance
   profile.
2. Reconcile `F-001` and `F-002` so baseline execution authority cannot gain
   schema-planning or migration authority; move positive schema-planning support
   behind the governance profile.
3. Make `F-031`–`F-033` and their positive verification leaves selected-profile
   tests, not baseline release blockers.
4. Rewrite `F-030` to remove learning-command verification owned by Phase E and
   retain mandatory runtime-DDL denial, mode separation, and
   `capability_not_installed` behavior.
5. Split mixed FR/decision/prohibition leaves where necessary: optional governed
   evolution evidence is profile-gated, while runtime-DDL prohibition and
   baseline absence evidence remain mandatory.
6. Rewrite `F-034` as the canonical positive Stage 6 gate that runs only after
   governance-profile acceptance, and add a separate mandatory baseline-negative
   gate.
7. Make the positive Phase F entry path depend on the Stage 5 gate, baseline
   catalog evidence, and the signed profile-acceptance implementation.

Baseline migrations and schema snapshots must omit
`schema_change_requests`, `schema_change_revisions`,
`schema_change_operations`, `schema_validation_runs`,
`schema_migration_runs`, and `scratch_environments`. Their commands and routes
must return `capability_not_installed` until the governance profile is accepted.

## FR-065 and gate evidence

After `001U` and `001V` have generated the current trace tree:

- update the generated FR-065 verification ticket to prove both halves of
  FR-065: the baseline profile is advertised, and unaccepted optional physical
  contracts are absent and return `capability_not_installed`;
- ensure the FR aggregate includes FR-065 and cannot pass on prose-only evidence;
- add baseline database-introspection tests proving no optional-family tables
  exist after baseline migration;
- add command and HTTP fixtures that assert the exact stable error code before
  acceptance;
- add positive tests proving an accepted, signature-verified profile installs
  only its declared family and makes schema, contract, SDK, and test artifacts
  agree; and
- update the Phase E, Phase F, Stage 6, and final release gate ticket bodies so
  baseline-negative evidence is mandatory and selected-profile positive evidence
  is required only when that profile is selected.

## Stage, profile, and gate assignment

Consume the canonical Stage 0–7 mapping policy from `001T` before editing any
ticket. Every final ticket that `001W` adds, moves, splits, or rewrites must
carry, in its own source metadata or body:

- exactly one canonical stage from `0` through `7`;
- exactly one named baseline or optional capability profile/track;
- its mandatory/optional state; and
- exactly one owning gate ID.

Apply the rule independently to every output of a split. A handoff-only
spreadsheet or prose list is insufficient: the assignment must travel with the
ticket so `001X` can discover it after `001A`, `001C`, and `001D` finish their
whole-tree and gate mutations. Reject an out-of-range stage, missing profile,
missing or unresolved gate, duplicate assignment, or disagreement with the
`001T` policy.

Also record every create, edit, move, split, rename, or delete in
`tasks/phase-0/evidence/001w-capability-profile-operations.json` using `001T`'s
operation-assignment schema and checksums for the consumed T/V evidence. The
ticket-local assignment and operation ledger must agree.

`001W` may update executable gate bodies within its semantic ownership, but it
must not write the final stage-map evidence or any derived registry. `001X`
derives those final artifacts from the settled ticket metadata.

## File ownership

`001W` owns semantic ticket-body changes only:

- `tasks/phase-e/*.md`, excluding `README.md`;
- `tasks/phase-f/*.md`, excluding `README.md`; and
- the narrow FR-065, FR aggregate, Stage 6, and final-gate ticket bodies produced
  by `001U`/`001V`, excluding every README and overview table; plus
- `tasks/phase-0/evidence/001w-capability-profile-operations.json`.

Do not run this ticket concurrently with any `001V-*` child. After `001W`
finishes, `001A`, `001C`, and `001D` run in their declared order. `001X`
exclusively owns the final stage map, counts, phase READMEs, registry rows,
gate-list tables, and overview tables only after those mutations settle.

## Out of scope

- Implementing the application migrations, commands, or routes described by the
  rewritten tickets.
- Reopening publication, event, run, or trace regeneration owned by
  `001Q`–`001V`.
- Editing the final stage map, counts, READMEs, registry/index rows, gate-list
  tables, or sprint overview tables.
- Treating an always-installed empty table or no-op command as acceptable
  baseline absence.
- Making an optional positive suite a baseline release blocker.

## Acceptance criteria

- [ ] The diff contains substantive ticket-body changes in both Phase E and
      Phase F, plus any narrowly required new/split task files.
- [ ] A mandatory ticket owns the signed baseline profile and checksummed
      manifest, and a focused workflow ticket verifies profile acceptance before
      optional migrations or contracts activate.
- [ ] Every positive optional family has explicit optional/profile metadata and
      a dependency on signed profile acceptance; no optional leaf is pulled into
      the baseline through an aggregate or gate.
- [ ] Baseline migration and snapshot tickets explicitly exclude every optional
      physical family, including ingestion/analytics and governed evolution.
- [ ] Mandatory baseline tests prove physical absence, runtime-DDL denial, and
      exact `capability_not_installed` responses from affected commands/routes.
- [ ] FR-065 and the Phase E, Phase F, Stage 6, and final release gates require
      executable profile evidence with correct baseline-versus-selected-profile
      semantics.
- [ ] Every ticket added, moved, split, or rewritten by `001W` records exactly
      one `001T`-compliant stage, named profile/track, mandatory/optional state,
      and resolved gate ID in its source metadata or body.
- [ ] `001w-capability-profile-operations.json` conforms to `001T`'s
      operation-assignment schema, covers every W operation, and agrees with
      all ticket-local assignments.
- [ ] No README, registry, count, gate-list table, or overview table is changed;
      those derived surfaces remain owned by `001X`.
- [ ] A dynamic scan of the regenerated tree finds no positive optional ticket
      lacking a profile dependency and no optional physical table assigned to a
      baseline migration.

## Handoff

The checksummed operation ledger records every ticket created, deleted, moved,
renamed, split, or changed; the profile family assigned to each positive
ticket; the baseline-negative gate members; the optional-table absence
inventory; each touched ticket's stage/profile/gate assignment; and the exact
commands used to validate the classification. Hand that inventory to `001C`,
`001D`, and `001X`; do not precompute or manually patch the final stage map or
registry counts here.
