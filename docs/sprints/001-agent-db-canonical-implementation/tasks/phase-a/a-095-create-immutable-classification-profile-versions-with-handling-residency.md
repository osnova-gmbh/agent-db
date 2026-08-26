---
id: A-095
phase: A
stage: 1
executionPhase: A
kind: integration
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - A-027
  - A-094
unlocks:
  - A-042
  - A-098
  - A-103
  - A-106
  - A-DB-004
  - A-DB-043
  - G-040
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-095: Create immutable `classification_profile_versions` with handling, residency, purpose, export, redaction, and checksum rules

**Phase:** A — Executable foundation  
**Track:** A.6 API and contract baseline  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-027`](a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md), [`A-094`](a-094-create-classification-profiles-with-tenant-ownership-stable-identity-sta.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-042`](a-042-create-workspaces-with-policy-retention-classification-versions-and-stat.md), [`A-098`](a-098-bind-tenant-and-workspace-profile-version-references-after-profile-table.md), [`A-103`](a-103-create-column-catalog-entries-and-schema-catalog-table-view-function-ent.md), [`A-DB-004`](a-db-004-implement-canonical-schema-object-workspaces-collaboration-domain-scopes.md), [`A-DB-043`](a-db-043-implement-canonical-schema-object-column-catalog-agent-facing-field-sema.md), [`G-040`](../phase-g/g-040-implement-versioned-classification-retention-profile-lifecycle-commands.md)  
**Canonical source:** `§§20.8, 22.8`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Create immutable `classification_profile_versions` with handling, residency, purpose, export, redaction, and checksum rules. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2369: ### 20.8 Rule and lifecycle tables
> L2370:
> L2371: | Table | Purpose |
> L2372: | --- | --- |
> L2373: | `preferences` | Soft versioned guidance |
> L2374: | `preference_bindings` | Preference scope |
> L2375: | `policies`, `policy_versions` | Stable identity and immutable rules |
> L2376: | `policy_bindings` | Policy scope |
> L2377: | `policy_evaluations` | Reproducible deterministic results |
> L2378: | `classification_profiles`, `classification_profile_versions` | Versioned data-handling rules |
> L2379: | `retention_profiles`, `retention_profile_versions` | Versioned retention/legal-hold rules |
> L2380: | `state_machines`, `state_machine_versions` | Lifecycle definitions |
> L2381: | `state_machine_states` | States per immutable version |
> L2382: | `state_machine_transitions` | Allowed guarded transitions |
> L2383: | `state_machine_bindings` | Subject lifecycle selection |
> L2384: | `state_machine_instances` | Module-defined current projections when needed |
> L2385:
> L2694: ### 22.8 Data protection
> L2695:
> L2696: - Secrets are external handles.
> L2697: - Sensitive fields and artifacts carry classifications.
> L2698: - Logs and traces redact credentials, tokens, personal data, and artifact bodies.
> L2699: - Encryption in transit is required.
> L2700: - Storage encryption and envelope-key integration are deployment requirements.
> L2701: - Legal holds override retention deletion.
> L2702: - Backup access is separately authorized and audited.
> L2703: - Exports preserve classification and provenance.
> L2704:
> L2705: `classification_profiles` and immutable `classification_profile_versions`
> L2706: define sensitivity, handling, residency, purpose, export, and redaction rules.
> L2707: `retention_profiles` and immutable `retention_profile_versions` define minimum
> L2708: and maximum retention, legal-hold behavior, payload erasure, envelope retention,
> L2709: and archival. Every classification or retention reference targets an exact
> L2710: version; mutable labels are never relied upon for historical enforcement.
> L2711:

## Scope

### In scope

- Coordinate and verify: Create immutable `classification_profile_versions` with handling, residency, purpose, export, redaction, and checksum rules.
- The focused validation needed to prove: Published versions cannot be mutated or deleted and all referenced rules are schema-validated.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.
- Work assigned to a required child ticket listed below.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- Only the integration/orchestration code and aggregate tests not owned by the required leaf tickets.
- A completed leaf-ticket checklist with links to each child artifact and its test evidence.
- No duplicate migration, command, route, focused verification, or canonical state.

## Implementation steps

1. Read `§§20.8, 22.8` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Treat every required leaf ticket listed below as a hard dependency. Do not reimplement or edit a child-owned schema object, command, HTTP resource, focused test, or evidence record in this ticket.
4. Compare the completed child artifacts with this parent acceptance statement and identify only residual integration/orchestration behavior not already owned by a child.
5. Implement that residual wiring through the established public boundaries without creating duplicate state, direct DML, hand-written contract shapes, or a second scheduler/writer.
6. Add one aggregate test that composes the child artifacts and proves the parent acceptance behavior end to end.
7. If no residual code exists, make this an evidence-only coordination closeout; do not create a redundant implementation change.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.
- [ ] Checksum/version drift, least-privilege DDL, and physical/catalog agreement.

## Acceptance criteria

- [ ] Published versions cannot be mutated or deleted and all referenced rules are schema-validated.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-032`](a-db-032-implement-canonical-schema-object-classification-profile-versions-versio.md)

## Parallelization and file ownership

- Do not start residual integration edits until all required leaf tickets are complete; the leaf tickets themselves may run in parallel according to their dependencies.
- Before editing, claim the smallest owning migration/module/route/test files in the coordination system.
- Do not run in parallel with another ticket editing the same migration, generated contract source, state-machine definition, or golden fixture.
- Prefer adding a new focused migration/test file over editing a broad shared file.

## Validation and handoff

The implementing agent must leave:

1. exact files changed;
2. migration or contract identifiers added;
3. focused test commands and results;
4. lint/type-check commands and results;
5. generated-artifact drift result when applicable;
6. security/concurrency/idempotency cases exercised;
7. any remaining risk or explicitly blocked dependent ticket.

A handoff without executable evidence is incomplete.
