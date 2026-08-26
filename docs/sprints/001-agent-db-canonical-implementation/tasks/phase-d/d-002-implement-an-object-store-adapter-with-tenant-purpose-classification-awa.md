---
id: D-002
phase: D
stage: 5
executionPhase: D
kind: adapter
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - D-001
unlocks:
  - D-003
  - D-005
  - D-007
  - D-048
  - D-064
  - D-065
  - D-API-002
  - D-DB-001
  - D-DB-010
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-002: Implement an object-store adapter with tenant/purpose/classification-aware put, get, verify, and delete-overlay operations

**Phase:** D — Safe effects, context, and evidence  
**Track:** D.1 Artifact storage and immutable evidence  
**Kind:** `adapter`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`D-001`](d-001-spike-and-select-standalone-object-storage-plus-envelope-encryption-impl.md)
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** [`D-003`](d-003-create-object-backed-artifacts-with-immutable-versions-size-uri-hash-sig.md), [`D-005`](d-005-implement-bounded-artifact-upload-finalize-download-commands.md), [`D-007`](d-007-add-artifact-object-store-version-hash-reconciliation.md), [`D-048`](d-048-create-integrity-anchors-with-scope-range-encoding-root-signer-key-signa.md), [`D-API-002`](d-api-002-implement-http-resource-v1-artifacts.md), [`D-DB-001`](d-db-001-implement-canonical-schema-object-integrity-anchors-external-hash-chain.md), [`D-DB-010`](d-db-010-implement-canonical-schema-object-artifacts-immutable-external-content-m.md), [`D-FR-033`](d-fr-033-trace-and-prove-fr-033-keep-secrets-outside-ordinary-database-strings-an.md)  
**Canonical source:** `§§5.3, 13.7`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement an object-store adapter with tenant/purpose/classification-aware put, get, verify, and delete-overlay operations. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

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

- Implement an object-store adapter with tenant/purpose/classification-aware put, get, verify, and delete-overlay operations.
- The focused validation needed to prove: Adapter never accepts arbitrary caller URIs or logs bodies/credentials.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- A narrow adapter behind the canonical interface, using only supported provider APIs.
- A deterministic fake plus version-specific integration tests.
- Normalized errors and no provider-specific state leaking into canonical contracts.

## Implementation steps

1. Read `§§5.3, 13.7` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest provider interface needed for: Implement an object-store adapter with tenant/purpose/classification-aware put, get, verify, and delete-overlay operations.
4. Use only documented public provider APIs and stable canonical identities; keep provider tables and payload shapes private.
5. Normalize retries, timeouts, duplicates, unknown outcomes, and provider errors into canonical results.
6. Implement a deterministic fake before the live integration and cover interruption/retry behavior.
7. Verify least-privilege credentials and redact payloads, tokens, and provider secrets.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] Adapter never accepts arbitrary caller URIs or logs bodies/credentials.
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
