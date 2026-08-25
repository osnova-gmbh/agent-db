# A-070: Create immutable `events` with attribution, correlation, causation, payload commitment, classification, retention, and hash metadata

**Phase:** A — Executable foundation  
**Track:** A.5 Immutable event, audit, inbox, outbox, and idempotency foundation  
**Kind:** `integration`  
**Optional:** `no`  
**Status:** `blocked` until every required leaf ticket is complete  
**Dependencies:** [`A-027`](a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md), [`A-069`](a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md)  
**Unlocks:** [`A-071`](a-071-implement-versioned-rfc-8785-sha-256-canonical-event-encoding-with-agent.md), [`A-072`](a-072-create-immutable-event-objects-mutable-event-attribution-heads-and-effec.md), [`A-074`](a-074-create-append-only-event-relationships-with-provenance-confidence-observ.md), [`A-075`](a-075-create-tenant-audit-stream-with-ordered-positions-and-hash-chain-fields.md), [`A-076`](a-076-create-immutable-audit-events-as-an-event-extension-with-actor-role-oper.md), [`A-086`](a-086-add-v1-identity-organization-workspace-object-relationship-and-event-res.md), [`A-API-001`](a-api-001-implement-http-resource-v1-tenants.md), [`A-API-002`](a-api-002-implement-http-resource-v1-organizations.md), [`A-API-003`](a-api-003-implement-http-resource-v1-workspaces.md), [`A-API-004`](a-api-004-implement-http-resource-v1-objects.md), [`A-API-005`](a-api-005-implement-http-resource-v1-events.md), [`A-API-006`](a-api-006-implement-http-resource-v1-agents.md), [`A-DB-026`](a-db-026-implement-canonical-schema-object-event-objects-immutable-multi-object-a.md), [`A-DB-027`](a-db-027-implement-canonical-schema-object-event-attribution-heads-effective-attr.md), [`A-DB-028`](a-db-028-implement-canonical-schema-object-event-relationships-non-causal-derived.md), [`A-DB-029`](a-db-029-implement-canonical-schema-object-tenant-audit-stream-tenant-security-go.md), [`A-DB-030`](a-db-030-implement-canonical-schema-object-audit-events-immutable-security-admini.md)  
**Canonical source:** `§§10.1, 10.4`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  

## Objective

Coordinate and verify the required leaf artifacts for: Create immutable `events` with attribution, correlation, causation, payload commitment, classification, retention, and hash metadata. Do not duplicate child work. This ticket owns only residual integration, if any, and the aggregate acceptance check.

## Why this ticket exists

This is an integration/coordination ticket, not a leaf implementation ticket. Its child files own the individual implementation or verification work. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L815: ### 10.1 Event model
> L816: 
> L817: AgentDb uses one immutable event envelope with explicit stream membership.
> L818: 
> L819: `events` contains:
> L820: 
> L821: - `id uuid`;
> L822: - `tenant_id`;
> L823: - `event_type_id` and namespaced event name;
> L824: - schema version;
> L825: - category: `business`, `runtime`, `security`, `governance`, or `integration`;
> L826: - source system, source event ID, and idempotency key;
> L827: - `occurred_at` from the source and `recorded_at` from AgentDb;
> L828: - principal, agent version, and service attribution where applicable;
> L829: - correlation ID and optional causation event ID;
> L830: - bounded payload or payload artifact reference;
> L831: - canonical payload hash and record hash;
> L832: - exact classification-profile and retention-profile versions.
> L833: 
> L834: `occurred_at` is informational ordering. Source clocks are not trusted to define
> L835: case or execution order.
> L836: 
> L837: `event_types` records namespace, schema version, payload schema, owner, allowed
> L838: categories, retention class, and lifecycle.
> L839: 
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

- Coordinate and verify: Create immutable `events` with attribution, correlation, causation, payload commitment, classification, retention, and hash metadata.
- The focused validation needed to prove: Runtime roles cannot mutate/delete and source clocks do not define stream order.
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

1. Read `§§10.1, 10.4` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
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

- [ ] Runtime roles cannot mutate/delete and source clocks do not define stream order.
- [ ] Every normative clause in the cited source that belongs to this ticket is implemented or covered by a named follow-up ticket.
- [ ] Focused tests pass and fail when the intended protection/behavior is deliberately removed.
- [ ] The owning package's lint and type-check pass.
- [ ] No unrelated files, speculative abstractions, placeholders, skipped tests, or competing sources of truth were introduced.

## Required leaf tickets

This coordination ticket is not complete until every leaf ticket below is complete:

- [`A-DB-025`](a-db-025-implement-canonical-schema-object-events-immutable-event-envelope.md)
- [`A-CMD-022`](a-cmd-022-implement-database-command-emit-event.md)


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
