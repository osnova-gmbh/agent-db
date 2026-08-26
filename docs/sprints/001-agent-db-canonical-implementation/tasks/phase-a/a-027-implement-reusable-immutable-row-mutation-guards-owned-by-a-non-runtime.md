---
id: A-027
phase: A
stage: 1
executionPhase: A
kind: implementation
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-016
unlocks:
  - A-080
  - A-095
  - A-097
  - A-100
  - A-106
  - A-DB-025
  - A-DB-032
  - A-DB-034
  - A-DB-038
  - A-DB-040
  - C-018
  - C-024
  - C-029
  - C-037
  - C-DB-008
  - C-DB-010
  - C-DB-011
  - C-DB-012
  - C-DB-015
  - C-DB-016
  - C-DB-017
  - C-DB-018
  - D-008
  - D-DB-002
  - F-004
  - F-DB-002
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-027: Implement reusable immutable-row mutation guards owned by a non-runtime role

**Phase:** A — Executable foundation  
**Track:** A.2 Request context and reusable security primitives  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-016`](a-016-create-all-canonical-database-roles-as-login-or-no-login-roles-exactly-a.md)
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md), [`A-080`](a-080-implement-the-generic-fenced-maintenance-claims-protocol-with-one-time-t.md), [`A-095`](a-095-create-immutable-classification-profile-versions-with-handling-residency.md), [`A-097`](a-097-create-immutable-retention-profile-versions-with-min-max-retention-legal.md), [`A-100`](a-100-create-immutable-module-versions-with-manifest-signature-checksum-compat.md), [`A-CMD-022`](a-cmd-022-implement-database-command-emit-event.md), [`A-DB-025`](a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md), [`A-DB-032`](a-db-032-implement-canonical-schema-object-classification-profile-versions-versio.md), [`A-DB-034`](a-db-034-implement-canonical-schema-object-retention-profile-versions-versioned-r.md), [`A-DB-038`](a-db-038-implement-canonical-schema-object-maintenance-claims-fenced-bounded-coor.md), [`A-DB-040`](a-db-040-implement-canonical-schema-object-module-versions-installed-signed-modul.md), [`B-004`](../phase-b/b-004-create-immutable-case-state-versions-with-schema-version-cause-event-seq.md), [`B-DB-006`](../phase-b/b-db-006-implement-canonical-schema-object-case-state-versions-immutable-case-sna.md), [`C-018`](../phase-c/c-018-create-append-only-object-backed-decisions-with-authority-policy-evidenc.md), [`C-024`](../phase-c/c-024-create-object-backed-proposals-immutable-proposal-versions-and-ordered-t.md), [`C-029`](../phase-c/c-029-create-stable-policies-immutable-policy-versions-policy-bindings-and-pol.md), [`C-037`](../phase-c/c-037-implement-checkpoint-publication-and-validation-over-the-foundational-ch.md), [`C-DB-008`](../phase-c/c-db-008-implement-canonical-schema-object-decisions-immutable-governed-decisions.md), [`C-DB-010`](../phase-c/c-db-010-implement-canonical-schema-object-proposals-version-bound-multi-agent-ch.md), [`C-DB-011`](../phase-c/c-db-011-implement-canonical-schema-object-proposal-versions-version-bound-multi.md), [`C-DB-012`](../phase-c/c-db-012-implement-canonical-schema-object-proposal-operations-version-bound-mult.md), [`C-DB-015`](../phase-c/c-db-015-implement-canonical-schema-object-policies-stable-identity-and-immutable.md), [`C-DB-016`](../phase-c/c-db-016-implement-canonical-schema-object-policy-versions-stable-identity-and-im.md), [`C-DB-017`](../phase-c/c-db-017-implement-canonical-schema-object-policy-bindings-policy-scope.md), [`C-DB-018`](../phase-c/c-db-018-implement-canonical-schema-object-policy-evaluations-reproducible-determ.md), [`D-008`](../phase-d/d-008-create-versioned-context-items-with-authority-class-artifact-reference-h.md), [`D-DB-002`](../phase-d/d-db-002-implement-canonical-schema-object-context-items-durable-versioned-contex.md), [`F-004`](../phase-f/f-004-create-immutable-schema-change-revisions-with-base-versions-checksums-de.md), [`F-DB-002`](../phase-f/f-db-002-implement-canonical-schema-object-schema-change-revisions-immutable-prop.md)  
**Canonical source:** `§10.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Implement reusable immutable-row mutation guards owned by a non-runtime role. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L920: ### 10.4 Immutability
> L921:
> L922: Events, stream positions, state versions, decisions, finalized evaluations,
> L923: published artifacts, action evidence, event-object links, event-relationship
> L924: assertions, and audit records:
> L925:
> L926: - have no application `UPDATE` or general `DELETE` grant;
> L927: - reject mutation through triggers owned by a non-runtime role;
> L928: - are corrected only by superseding records and correction events;
> L929: - include canonical hashes;
> L930: - are anchored to externally signed or write-once storage at the cadence required
> L931: by the tenant integrity profile.
> L932:
> L933: Canonical event encoding is versioned. The baseline uses RFC 8785 JSON
> L934: canonicalization and SHA-256 with an explicit AgentDb domain separator. The
> L935: event `record_hash` commits the immutable envelope, canonical payload or payload
> L936: commitment, and the deterministically sorted attribution assertions authored by
> L937: that event. A stream
> L938: hash commits its stream ID, sequence, event record hash, and previous stream
> L939: hash. Algorithm and encoding version are stored with every hash and anchor.
> L940:
> L941: A hash chain detects tampering only when a trusted anchor is retained outside the
> L942: mutable database. AgentDb must not claim cryptographic tamper-proofing from an
> L943: unanchored database hash alone.
> L944:
> L945: Production profiles must anchor case, execution, and tenant-audit stream roots.
> L946: Local/test profiles may disable external anchoring only when the capability and
> L947: resulting assurance reduction are reported explicitly by health and verification
> L948: commands.
> L949:
> L950: `audit_events` is an immutable event extension containing effective and
> L951: authenticated principal, service/database role, operation, target resources,
> L952: outcome, request/correlation/client metadata, policy evaluation references,
> L953: before/after commitments where permitted, and record hash.
> L954:
> L955: `integrity_anchors` records stream/audit scope, inclusive sequence or time range,
> L956: encoding/hash algorithm, Merkle or stream root, signer and key version,
> L957: signature, write-once external locator, anchor time, and latest verification
> L958: state. Anchor keys are external to the database.
> L959:
> L960: Retention deletion is performed only by a separately owned, bounded, audited
> L961: function after legal-hold and retention checks. Deletion itself emits an audit
> L962: record and leaves the permitted tombstone or aggregate proof. A stream envelope
> L963: and its hash commitment remain when policy allows payload erasure; payload
> L964: artifacts may be cryptographically erased while their pre-existing commitment
> L965: remains. Hashed event fields and inline payloads are never replaced in place;
> L966: sensitive payloads must therefore be externalized at creation. An append-only
> L967: retention overlay marks an artifact unavailable. If law requires envelope
> L968: deletion, a signed retention manifest records the removed range so chain
> L969: verification reports an authorized gap rather than silently appearing intact.
> L970:

## Scope

### In scope

- Implement reusable immutable-row mutation guards owned by a non-runtime role.
- The focused validation needed to prove: Runtime `UPDATE` and general `DELETE` fail for a protected fixture while authorized retention remains separate.
- Only the schema, command, adapter, contract, test, or operational artifact directly named here.

### Out of scope

- Adjacent backlog tickets, even when they touch the same subsystem.
- New architecture, renamed identities, alternate lifecycles, or weakened invariants.
- Broad cleanup, framework migration, speculative abstraction, or compatibility work not required by this ticket.
- Hand-written duplication of generated contracts or vendor-managed transport state.

## Expected artifacts

Exact paths are determined by the package boundaries created in `A-001`; do not invent a second layout.

- The smallest implementation change that fulfills the objective in the package established by A-001.
- Focused positive, negative, and relevant concurrency/idempotency tests.
- Generated artifacts or documentation only when directly affected.

## Implementation steps

1. Read `§10.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Write a failing focused test or executable assertion for the acceptance behavior: Runtime `UPDATE` and general `DELETE` fail for a protected fixture while authorized retention remains separate.
4. Implement only this behavior: Implement reusable immutable-row mutation guards owned by a non-runtime role.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.

## Acceptance criteria

- [ ] Runtime `UPDATE` and general `DELETE` fail for a protected fixture while authorized retention remains separate.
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
