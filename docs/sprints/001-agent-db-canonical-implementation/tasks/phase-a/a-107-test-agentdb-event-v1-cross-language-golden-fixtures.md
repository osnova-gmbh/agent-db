---
id: A-107
phase: A
stage: 1
executionPhase: A
kind: implementation-test
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-071
unlocks:
  - A-106
  - A-108
  - A-CMD-024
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
  - D-048
  - D-049
  - D-050
  - D-052
  - D-053
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - fixture:event-encoding
migrationSlot: null
---

# A-107: Test `agentdb-event-v1` cross-language golden fixtures

**Phase:** A — Executable foundation
**Track:** Canonical event encoding
**Kind:** `implementation-test`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-108`, `A-CMD-024`, `B-036`, `B-077`, `B-089`, `B-092`, `B-105`, `B-107`, `B-110`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-028`, `B-DB-031`, `D-048`, `D-049`, `D-050`, `D-052`, `D-053`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.5, 33.4, and 34 Stage 0
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Publish one normative fixture corpus whose Node, Python, and PostgreSQL implementations produce byte-identical RFC 8785 commitment JSON, `record_hash`, and stream hashes.

## Exact fixture contract

1. The event commitment object contains exactly the fields named by §10.5: encoding version; event/scope/type/version/name/category; source and idempotency identities; occurred/recorded times; authenticated/effective principal, installation, agent-version, pool-worker, and service attribution; correlation/causation; payload hash plus inline payload or immutable commitment; typed-extension commitment; classification/retention versions; and sorted authored assertions.
2. Optional fields are explicit JSON `null`; UUIDs are lowercase hyphenated; timestamps are UTC RFC 3339 with exactly six fractional digits; integer counters/sequences are canonical decimal strings; arbitrary-precision decimals are normalized strings; hashes are lowercase hexadecimal.
3. Payload schemas reject unsafe JSON integers unless represented by a schema-defined decimal string. Fixtures cover Unicode normalization-sensitive text without applying normalization not required by RFC 8785.
4. Assertions are sorted by `(object_id, role, operation, assertion_id)`. Stream positions, hashes, anchors, mutable projections, and implementation metadata are excluded from `record_hash`.
5. `record_hash = SHA-256("agentdb.event.record.v1\0" || canonical_event_bytes)`.
6. Stream commitment contains scope kind, tenant ID or `null`, stream kind, stream ID, canonical decimal sequence, record hash, and previous hash or `null`.
7. `stream_hash = SHA-256("agentdb.event.stream.v1\0" || canonical_stream_bytes)`.

## Required fixtures

- Platform and tenant scope/nullability; every optional-null boundary.
- Unicode key/value ordering, escaped characters, timestamp/UUID normalization, safe numeric edges and decimal strings.
- Inline payload and immutable payload commitment, all typed platform links, empty/multiple attribution sets, deliberately unsorted input, first/subsequent stream hashes, and every canonical stream kind.
- Negative fixtures for extra/missing fields, unsafe integers, noncanonical time/UUID/hash/decimal forms, wrong domain separator, self-reference, and inclusion of stream positions in `record_hash`.

## Acceptance criteria

- Node, Python, and PostgreSQL emit identical UTF-8 bytes and lowercase hashes for every fixture.
- Mutation tests fail for any field-set, normalization, sorting, domain-separation, or hash-formula drift.
- The corpus is versioned and immutable; changing expected bytes requires a new encoding version.

## Acceptance commands

Run each language harness, then a byte-for-byte corpus comparator and restart the implementations before a second identical run.

## Handoff

Record fixture paths and checksums, implementation versions, byte/hash outputs, mutation results, and the exact `agentdb-event-v1` compatibility boundary.
