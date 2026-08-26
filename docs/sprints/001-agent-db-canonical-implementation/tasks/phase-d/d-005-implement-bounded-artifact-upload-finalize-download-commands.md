---
id: D-005
phase: D
stage: 5
executionPhase: D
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
  - A-082
  - D-002
  - D-003
  - D-004
unlocks:
  - D-064
  - D-065
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-005: Implement bounded artifact upload/finalize/download commands

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.1 Artifact storage and immutable evidence  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-082`](../phase-a/a-082-create-the-api-command-query-transaction-wrapper-around-authentication-b.md), [`D-002`](d-002-implement-an-object-store-adapter-with-tenant-purpose-classification-awa.md), [`D-003`](d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md), [`D-004`](d-004-create-artifact-links-to-all-canonical-target-types.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** No direct ticket; this task contributes to its phase gate.  
**Canonical source:** `§§5.3, 13.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Coordinate and verify the required leaf artifacts for: Implement bounded artifact upload/finalize/download commands. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L235: ### 5.3 API owns
> L236:
> L237: - authentication and principal resolution;
> L238: - request validation and versioned HTTP contracts;
> L239: - external-to-canonical identity mapping;
> L240: - transaction-local tenant, principal, correlation, and attempt context;
> L241: - business authorization beyond tenant RLS;
> L242: - command/query invocation;
> L243: - queue brokering through a separate queue-only connection;
> L244: - bounded artifact upload and download;
> L245: - normalized errors and idempotency headers;
> L246: - generated OpenAPI.
> L247:
> L248: The API must contain no agent loop, tenant-specific hidden workflow, long-running
> L249: in-process job, duplicated retry scheduler, or post-response hidden write.
> L250:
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

## Scope

### In scope

- Coordinate and verify: Implement bounded artifact upload/finalize/download commands.
- The focused validation needed to prove: Hash/size/classification are verified and downloads are reauthorized by purpose.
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

1. Read `§§5.3, 13.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Hash/size/classification are verified and downloads are reauthorized by purpose.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`D-API-002`](d-api-002-implement-http-resource-v1-artifacts.md)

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
