---
id: D-001
phase: D
stage: 5
executionPhase: D
kind: spike
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-010
unlocks:
  - D-002
  - D-064
  - D-FR-031
  - D-FR-032
  - D-FR-033
  - D-NFR-006
  - D-PRO-024
  - D-PRO-025
  - D-PRO-026
  - G-045
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-001: Spike and select standalone object storage plus envelope-encryption implementation

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.1 Artifact storage and immutable evidence  
**Kind:** `spike`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-010`](../phase-a/a-010-create-standalone-compose-services-for-postgresql-api-coordinator-object.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-002`](d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md), [`G-045`](../phase-g/g-045-implement-encryption-in-transit-storage-encryption-envelope-key-recovery.md), [`G-066`](../phase-g/g-066-audit-all-implementation-spike-results-and-update-canonical-implementati.md)  
**Canonical source:** `§§13.7, 22.8, 36.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Spike and select standalone object storage plus envelope-encryption implementation. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L1444: ### 13.7 Artifacts
> L1445:
> L1446: `artifacts` is an evidence object containing:
> L1447:
> L1448: - ID and tenant;
> L1449: - media/type, immutable version, size, URI;
> L1450: - content hash and optional signature;
> L1451: - creator, source event, exact classification/retention profile versions, legal
> L1452: hold;
> L1453: - publication/finalization state and timestamps.
> L1454:
> L1455: Artifact bodies live in object storage. A new version receives a new immutable
> L1456: artifact record. `artifact_links` associates versions with objects, cases,
> L1457: tasks, executions, events, decisions, actions, evaluations, and context items.
> L1458:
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
> L3765: 4. Select object storage and envelope-encryption implementation.

## Scope

### In scope

- Spike and select standalone object storage plus envelope-encryption implementation.
- The focused validation needed to prove: Decision includes least privilege, versioning, retention, signed access, backup/restore, and failure tests.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A small executable probe or benchmark using production-representative versions.
- Raw results and a concise decision record with constraints and rejected alternatives.
- Pinned versions/defaults or an explicit blocking result.

## Implementation steps

1. Read `§§13.7, 22.8, 36.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. State the exact decision question and pass/fail criteria for: Spike and select standalone object storage plus envelope-encryption implementation.
4. Build the smallest executable probe using the exact candidate versions and production-relevant permissions/load.
5. Exercise happy path, unsupported behavior, failure/recovery, privilege, and version-drift cases.
6. Capture reproducible commands, environment, raw measurements, and limitations.
7. Record the selected default or a blocking result; update no normative identity or invariant without canonical change control.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Decision includes least privilege, versioning, retention, signed access, backup/restore, and failure tests.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Parallelization and file ownership

- This ticket may run in parallel once its dependencies are complete.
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
