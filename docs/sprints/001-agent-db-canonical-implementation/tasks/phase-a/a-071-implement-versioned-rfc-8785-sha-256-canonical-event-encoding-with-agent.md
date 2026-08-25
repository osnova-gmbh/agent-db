# A-071: Implement versioned RFC 8785/SHA-256 canonical event encoding with AgentDb domain separation

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `implementation`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md)  
**Unlocks:** [`A-075`](a-075-create-tenant-audit-stream-with-ordered-positions-and-hash-chain-fields.md), [`A-093`](a-093-add-immutable-event-attribution-correction-audit-and-migration-checksum.md), [`A-DB-029`](a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md), [`B-005`](../phase-b/b-005-create-case-event-stream-and-per-case-sequence-hash-head-append-primitiv.md), [`B-036`](../phase-b/b-036-create-execution-event-stream-and-execution-scoped-append-primitive.md), [`B-DB-007`](../phase-b/b-db-007-implement-canonical-schema-object-case-event-stream-authoritative-per-ca.md), [`B-DB-008`](../phase-b/b-db-008-implement-canonical-schema-object-execution-event-stream-authoritative-p.md), [`D-FR-010`](../phase-d/d-fr-010-trace-and-prove-fr-010-append-an-immutable-event-with-actor-time-schema.md)  
**Canonical source:** `§10.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Implement versioned RFC 8785/SHA-256 canonical event encoding with AgentDb domain separation. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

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
> L931:   by the tenant integrity profile.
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

- Implement versioned RFC 8785/SHA-256 canonical event encoding with AgentDb domain separation.
- The focused validation needed to prove: Published hash fixtures are stable across process restart and supported implementations.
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
3. Write a failing focused test or executable assertion for the acceptance behavior: Published hash fixtures are stable across process restart and supported implementations.
4. Implement only this behavior: Implement versioned RFC 8785/SHA-256 canonical event encoding with AgentDb domain separation.
5. Place deterministic invariants in the lowest canonical enforcement layer; keep orchestration in the API/coordinator boundary assigned by the specification.
6. Preserve expected-version, idempotency, tenant authorization, event/evidence, outbox/timer, and fencing behavior whenever the cited command changes state.
7. Run the focused tests, then the owning package's lint, type-check, and related integration suite.
8. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
9. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.

## Acceptance criteria

- [ ] Published hash fixtures are stable across process restart and supported implementations.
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
