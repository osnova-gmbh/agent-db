---
id: A-CMD-024
phase: A
stage: 1
executionPhase: A
kind: command-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-070
  - A-071
  - A-072
  - A-074
  - A-075
  - A-107
  - A-DB-029
  - A-DB-046
  - A-DB-047
  - B-DB-007
  - B-DB-008
  - B-DB-030
  - B-DB-032
unlocks:
  - A-106
  - A-108
  - A-CMD-022
  - A-CMD-023
  - B-036
  - B-077
  - B-089
  - B-092
  - B-105
  - B-107
  - B-110
  - B-API-008
  - B-CMD-039
  - B-CMD-042
  - B-DB-028
  - B-DB-031
  - D-049
  - D-050
  - D-051
  - D-052
  - D-053
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-CMD-024: Implement canonical multi-stream event append

**Phase:** A — Executable foundation
**Track:** Canonical event command boundary
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-070`, `A-071`, `A-072`, `A-074`, `A-075`, `A-107`, `A-DB-029`, `A-DB-046`, `A-DB-047`, `B-DB-007`, `B-DB-008`, `B-DB-030`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-108`, `A-CMD-022`, `A-CMD-023`, `B-005`, `B-036`, `B-077`, `B-089`, `B-092`, `B-105`, `B-107`, `B-110`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-028`, `B-DB-031`, `D-049`, `D-050`, `D-051`, `D-052`, `D-053`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.4–10.5, 21.2–21.3, and 23.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement the single protected append primitive used by every typed event-producing command.

## Required algorithm

1. Before database locks, allocate/reload a durable `artifact_upload_lease`, stream and finalize one immutable object-store version, verify bounds/hash, and mark the fenced generation finalized. Perform no object-store I/O while resource or stream locks are held.
2. Open one transaction; lock idempotency/admission and the lease first, reject stale or cleanup-claimed generations, transition to `consuming`, then acquire all governed resources in the §21.2 global order.
3. Preallocate the event UUID and initial assertion UUIDs. Validate a published `event_type_version_id`, exact `scope_kind`/tenant nullability, payload/category policy, typed platform links, and request attribution.
4. Canonicalize the payload/commitment as `agentdb-event-v1`; normalize initial assertions and sort by `(object_id, role, operation, assertion_id)`.
5. Compute `record_hash` over the immutable envelope, payload commitment, typed-extension commitment, and sorted authored assertions. Exclude record hash itself, stream positions/hashes, anchors, projections, and implementation metadata.
6. Derive the complete stream set: platform audit, or tenant audit plus zero or more case streams and optional run/execution streams. Sort by `(scope_kind, tenant_id NULLS FIRST, stream_kind, stream_id)`.
7. Ensure and lock every `event_stream_heads` row in that order. For each stream assign the next committed sequence and compute its stream hash from stream identity, sequence, record hash, and previous hash.
8. Atomically insert the event, typed extension/links, initial assertions, every stream position/head update, policy/evidence, outbox/timer rows, canonical artifact identity, and committed lease transition.
9. On an existing source/idempotency identity, return the existing event and all positions only when commitments are identical; otherwise return `idempotency_conflict`.
10. On serialization/head conflict, roll back everything and retry from resource/stream locking with the same command key. Never expose a partial event, position, artifact, outbox row, or head update.

## Required tests

- Exercise platform-only, tenant-only, multi-case, run, execution, and complete multi-stream appends.
- Prove upload-before-locks, lease fencing/cleanup race, deterministic assertion sorting, complete stream derivation, sorted head locking, identical/conflicting replay, rollback, and serialization retry.
- Prove one event cannot occupy two positions in one stream and all stream positions commit or none do.

## Acceptance criteria

- No typed producer owns a private allocator, hash formula, event table, or partial append path.
- The implementation consumes the exact `agentdb-event-v1` fixtures and all five canonical stream projections.
- Focused command, concurrency, mutation, lint, and type-check suites pass.

## Handoff

Record function and port signatures, lock trace, fixture version, lease generations, every injected rollback boundary, replay results, and downstream typed producers that must depend on this command without being edited here.
