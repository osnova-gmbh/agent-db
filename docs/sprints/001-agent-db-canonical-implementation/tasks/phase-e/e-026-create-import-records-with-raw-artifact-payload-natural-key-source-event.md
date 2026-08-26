---
id: E-026
phase: E
stage: 6
executionPhase: E
kind: integration
optional: true
profile: ingestion-analytics
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: aggregate
dispatchable: false
dependencies:
  - D-003
  - E-025
  - E-053
unlocks:
  - E-027
  - E-028
  - E-048
  - F-034
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - F-034
resources: []
migrationSlot: null
---

# E-026: Create `import_records` with raw artifact/payload, natural key, source event, transform result, canonical mappings, quarantine, and signals

**Stage policy:** `agentdb-stage-policy/1.0.0`  
**Canonical stage:** `6`  
**Track/profile:** `ingestion-analytics`  
**Optional:** `yes`  
**Owning Stage gate:** `F-034`

**Phase:** E — Domain platform  
**Track:** E.3 Ingestion, derived analytics, evaluations, and learnings  
**Kind:** `integration`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`E-025`](e-025-create-idempotent-import-batches-with-checksum-time-range-status-key-cou.md), [`D-003`](../phase-d/d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md), [`E-053`](../phase-e/e-053-implement-capability-profile-acceptance-workflow.md)
**requiredLeaves:** []
**gateMemberships:** ["F-034"]
**Unlocks:** [`E-027`](e-027-implement-record-intent-and-raw-evidence-ingestion-steps.md), [`E-028`](e-028-implement-validate-normalize-and-natural-identity-resolution-steps.md), [`E-048`](e-048-test-ingestion-idempotency-quarantine-natural-key-mapping-provenance-and.md)  
**Canonical source:** `§19.1`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Capability-profile boundary

This is optional `ingestion-analytics` profile work. It MUST add no baseline DDL, command, route, OpenAPI, or SDK surface. Positive installation and execution begin only after acceptance of a signed, checksummed capability-profile manifest; before acceptance the capability is absent and commands/routes return `capability_not_installed`. 001W owns the final profile flags, acceptance workflow, and absence semantics.

## Objective

Coordinate and verify the required leaf artifacts for: Create `import_records` with raw artifact/payload, natural key, source event, transform result, canonical mappings, quarantine, and signals. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L2088: ### 19.1 Ingestion
> L2089:
> L2090: Raw external data must be accepted without pretending it already satisfies the
> L2091: canonical business schema.
> L2092:
> L2093: `ingestion_sources`, `import_batches`, and `import_records` record:
> L2094:
> L2095: - source identity, schema/version, and authorization;
> L2096: - batch ID, checksum, time range, status, and idempotency key;
> L2097: - immutable raw-record artifact or bounded payload;
> L2098: - source natural key and source event ID;
> L2099: - validation/transformation result;
> L2100: - canonical object/event mappings;
> L2101: - rejection/quarantine reason and signals;
> L2102: - counts and reconciliation totals.
> L2103:
> L2104: Workflow:
> L2105:
> L2106: 1. record batch intent;
> L2107: 2. persist raw evidence;
> L2108: 3. validate and normalize;
> L2109: 4. resolve natural identity;
> L2110: 5. create or update typed domain objects through commands;
> L2111: 6. append events and provenance;
> L2112: 7. reconcile source, accepted, rejected, and duplicate counts;
> L2113: 8. retain or expire raw material by policy.
> L2114:
> L2115: Malformed data is quarantined, not silently coerced. Large files remain in
> L2116: object storage. Ingestion is idempotent.
> L2117:

## Scope

### In scope

- Coordinate and verify: Create `import_records` with raw artifact/payload, natural key, source event, transform result, canonical mappings, quarantine, and signals.
- The focused validation needed to prove: Raw evidence is immutable and malformed input is quarantined, not coerced.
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

1. Read `§19.1` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

## Acceptance criteria

- [ ] Raw evidence is immutable and malformed input is quarantined, not coerced.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`E-DB-006`](e-db-006-implement-canonical-schema-object-import-records-raw-to-canonical-reconc.md)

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

## Capability-profile contract

This is positive optional work for the signed `ingestion-analytics` profile. E-053 must verify and durably record the manifest signature, profile version, selected capabilities, and artifact checksums before any migration, command, route, OpenAPI surface, or SDK contract in this ticket activates. Baseline migrations and schema snapshots create no DDL for the `ingestion-analytics` physical family; before acceptance, affected commands and HTTP routes return exactly `capability_not_installed`. Accepted-profile verification installs only declared families and requires migrations, the semantic catalog, schema snapshots, OpenAPI, SDK artifacts, and tests to agree. This ticket is excluded from mandatory baseline gate closure.
