# A-CMD-022: Implement database command `emit_event`

**Phase:** A — Executable foundation  
**Track:** Database command boundary: §23.3  
**Kind:** `command-leaf`  
**Optional:** `no`  
**Status:** `ready` when dependencies are complete  
**Dependencies:** [`A-027`](a-027-implement-reusable-immutable-row-mutation-guards-owned-by-a-non-runtime.md), [`A-069`](a-069-create-event-types-with-namespace-schema-version-payload-schema-owner-ca.md)  
**Unlocks:** [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md), [`G-INV-001`](../phase-g/g-inv-001-audit-the-complete-canonical-schema-database-command-and-http-resource-l.md)  
**Canonical source:** `§§10.1, 10.4; §10; §23.3`  
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)  
**Parent verification/gate:** [`A-070`](a-070-create-immutable-events-with-attribution-correlation-causation-payload-c.md)  

## Objective

Implement database command `emit_event`. The ticket is complete only when the acceptance behavior is executable and evidenced; creating a file or schema object alone is not completion.

## Why this ticket exists

This is one leaf-sized part of the canonical AgentDb implementation. It must preserve the distinction between canonical state, immutable history, transport state, runtime execution, and external effects. The canonical specification remains authoritative if this ticket is ambiguous.

## Canonical detail

This bounded excerpt is included so a low-context agent can execute the ticket without guessing. It is convenience text, not a replacement for the cited canonical source.

> L813: ## 10. Events and immutable traces
> L814: 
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
> L840: ### 10.2 Multi-object attribution
> L841: 
> L842: `event_objects` is an immutable attribution-assertion ledger:
> L843: 
> L844: - `assertion_id`, `tenant_id`, `target_event_id`, `object_id`;
> L845: - role: `primary`, `subject`, `input`, `output`, `context`, `affected`,
> L846:   `evidence`, or namespaced extension;
> L847: - operation: `add` or `retract`;
> L848: - `asserted_by_event_id` and optional `supersedes_assertion_id`;
> L849: - attribution metadata and canonical assertion hash.
> L850: 
> L851: One event may concern a case, customer, invoice, task, action, and evaluation
> L852: without putting nullable foreign keys for every possible domain entity into the
> L853: event table.
> L854: 
> L855: The complete initial `add` set targets and is asserted by the new event, is
> L856: inserted in the same transaction, and is part of the event's canonical record
> L857: hash. A later correction event appends an `add` or `retract` assertion targeting
> L858: the original event and superseding the exact current assertion. It never edits
> L859: or deletes the original link.
> L860: 
> L861: There is one root assertion chain per
> L862: `(tenant_id, target_event_id, object_id, role)`, and only one assertion may
> L863: supersede a given assertion. Corrections serialize under a target-event advisory
> L864: lock. `event_attribution_heads` is the mutable projection keyed by that tuple and
> L865: points to the current terminal assertion. `effective_event_objects` exposes
> L866: heads whose operation is `add`; event authorization and ordinary timeline
> L867: queries use this view. Historical/audit queries may inspect the full chain.
> L868: 
> L869: Every assertion authored by a correction event is included in that correction
> L870: event's canonical record hash, and the correction event is appended to every
> L871: affected case stream plus the tenant audit stream. Only the authorized
> L872: `correct_event_attribution` command may create correction assertions.
> L873: 
> L874: `event_relationships` is reserved for relationships that are not the direct
> L875: causation edge, such as `correlates_with`, `corrects`, `supersedes`, or an
> L876: explicitly labeled `inferred_cause`. It records relationship type, provenance,
> L877: confidence, and whether the assertion is observed or inferred. Inferred
> L878: relationships never replace the producer-recorded causation edge.
> L879: Every relationship assertion is append-only, has its own canonical hash, and is
> L880: created by an attributed event.
> L881: 
> L882: ### 10.3 Ordered streams
> L883: 
> L884: `case_event_stream` contains:
> L885: 
> L886: - `tenant_id`, `case_id`, `sequence`, `event_id`;
> L887: - previous stream hash and resulting stream hash;
> L888: - recorded timestamp.
> L889: 
> L890: The sequence is strictly increasing and authoritative within a case. Gaps caused
> L891: by rolled-back allocations are valid. Sequence numbers are never reused.
> L892: `(tenant_id, case_id, event_id)` is also unique, so retrying acceptance cannot
> L893: position the same fact twice in one case stream.
> L894: 
> L895: `execution_event_stream` similarly provides authoritative order within an
> L896: execution. `executions.next_event_sequence` and
> L897: `executions.current_stream_hash` are the stream head. Appending takes an
> L898: execution-scoped transaction lock or compare-and-set, allocates one sequence,
> L899: inserts one unique `(tenant_id, execution_id, sequence)` position, updates the
> L900: head, and retries only the allocation transaction on conflict.
> L901: `(tenant_id, execution_id, event_id)` is unique as well.
> L902: 
> L903: Business facts belong in case streams. Runtime observations belong in execution
> L904: streams. A runtime observation that causes an accepted business fact normally
> L905: produces two events connected by causation; the same fact is not independently
> L906: authored twice.
> L907: 
> L908: An event may be positioned in multiple case streams when one accepted fact
> L909: legitimately affects multiple cases. Each case assigns its own sequence.
> L910: 
> L911: Specialized audit, call, and trace tables are extensions or projections of the
> L912: base event: their primary key references `events.id`, or their lifecycle is
> L913: fully represented by linked events. They do not author a second unrelated fact
> L914: for the same occurrence.
> L915: 
> L916: `tenant_audit_stream` provides per-tenant ordered hash-chain positions for
> L917: security/governance events and correction events that require an integrity
> L918: anchor independently of a case or execution.
> L919: 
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
> L971: ### 10.5 Immutable execution trace
> L972: 
> L973: The immutable trace consists of:
> L974: 
> L975: - execution lifecycle events;
> L976: - model-call request/response artifact hashes and usage metadata;
> L977: - tool-call intent, arguments artifact, result artifact, and status events;
> L978: - state transitions and signals;
> L979: - context manifest and exact compiled-input snapshot;
> L980: - checkpoints;
> L981: - action intent/attempt/reconciliation events;
> L982: - actor, agent version, code digest, policy versions, and correlation IDs.
> L983: 
> L984: Executions, events, model calls, tool calls, and action attempts carry normalized
> L985: telemetry references where available:
> L986: 
> L987: - provider and project/tenant-safe project reference;
> L988: - trace ID, span ID, and parent span ID;
> L989: - capture level: `none`, `metadata`, `redacted`, or `full`;
> L990: - capture status: `complete`, `truncated`, `redacted`, or `unavailable`;
> L991: - capture-policy version and dropped-attribute count.
> L992: 
> L993: AgentDb stores stable provider identifiers, never a brittle observability UI
> L994: URL. Missing or policy-suppressed telemetry is represented explicitly rather
> L995: than appearing complete.
> L996: 
> L997: Mutable execution or step rows are convenience projections. The trace remains
> L998: append-only and can explain every projection transition.
> L999: 
> L1000: AgentDb records model inputs, outputs, concise decision summaries, evidence, and
> L1001: policy results. It must not require or expose hidden chain-of-thought.
> L1002: 
> L1003: ### 10.6 Event ingestion
> L1004: 
> L1005: At-least-once submission is deduplicated by
> L1006: `(tenant_id, source_system, source_event_id)` or a scoped idempotency key.
> L1007: External clients do not receive a general ability to append arbitrary case
> L1008: facts. They invoke typed commands or `ingest_signal`; those operations validate
> L1009: authority and emit attributed events.
> L1010: 
> L1011: Email, upload, API, webhook, chat, schedule, provider callback, and human UI
> L1012: entry points use the same versioned case-resolution rules and source/object
> L1013: identity map. They update one existing canonical case when they concern the same
> L1014: business lifecycle; they must not create channel-specific realities. Ambiguous
> L1015: resolution is quarantined or sent to attention rather than silently creating a
> L1016: second case.
> L1017: 
> L2753: ### 23.3 Events and signals
> L2754: 
> L2755: - `ingest_signal`;
> L2756: - internal typed `emit_event`;
> L2757: - `correct_event_attribution`;
> L2758: - event/timeline queries;
> L2759: - projection rebuild through coordinator-only functions.
> L2760: 
> L2761: There is no public unattributed `append_case_event` command.
> L2762: 

## Scope

### In scope

- Implement database command `emit_event`.
- The focused validation needed to prove: `emit_event` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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

1. Read `§§10.1, 10.4; §10; §23.3` in the canonical specification and write down every MUST, MUST NOT, required field, invariant, and failure mode that applies to this ticket.
2. Inspect the outputs of every dependency. Reuse their public boundary; do not duplicate tables, state, identifiers, schedulers, or authorization logic.
3. Define the smallest versioned input/output signature for: Implement database command `emit_event`.
4. Start one database transaction and establish the trusted platform-administrator or tenant/principal/request/correlation/attempt context assigned to this command. Never trust a caller-supplied tenant identifier.
5. Acquire only locks or compare-and-set versions required by the cited lifecycle; validate tenant-preserving identity, capability, policy, state-machine guard, evidence, and current fencing token only where the canonical command requires them.
6. Write every immutable input/decision/version/attempt record, projection change, event/stream position, policy/signal result, and outbox/timer row assigned by the cited source in that same transaction.
7. Map idempotent replay and every rejection to a stable typed result without leaking cross-tenant existence.
8. Add direct database-function tests plus API-boundary integration tests using the least-privileged command role.
9. Review the final diff against the non-goals and remove unrelated refactors, placeholders, skipped tests, and duplicated authority.
10. Write the handoff evidence listed below so the next dependent ticket can consume the result without rediscovery.

## Required test cases

- [ ] Happy path using the smallest valid canonical fixture.
- [ ] Cross-tenant and unauthorized-principal negative path with non-leaking errors.
- [ ] Mutation/deletion or supersession test proving historical records are not rewritten.
- [ ] Stale-token/generation and replacement-worker race.
- [ ] Same-key replay and different-payload conflict.
- [ ] Interruption at every named commit/provider/transport boundary followed by convergence.
- [ ] Concurrent writer or stale expected-version conflict.
- [ ] Sensitive-body/token redaction and classification/purpose enforcement.

## Acceptance criteria

- [ ] `emit_event` has a versioned typed signature; establishes the canonical trusted platform-administrator or tenant/principal request context required for that command; enforces authorization, expected version, idempotency, fencing, policy, and invariants where applicable; atomically commits every projection, immutable evidence/event, and required outbox/timer record assigned by the source; and returns stable errors.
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
