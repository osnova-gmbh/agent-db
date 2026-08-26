---
id: A-071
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
  - A-070
unlocks:
  - A-075
  - A-106
  - A-107
  - A-CMD-024
  - A-DB-029
  - A-DB-047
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
  - B-DB-008
  - B-DB-028
  - B-DB-031
  - B-DB-032
  - D-048
  - D-049
  - D-050
  - D-051
  - D-052
  - D-053
  - D-DB-001
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources:
  - fixture:event-encoding
migrationSlot: null
---

# A-071: Implement exact `agentdb-event-v1` encoding

**Phase:** A — Executable foundation
**Track:** Immutable event foundation
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-070`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-075`, `A-093`, `A-107`, `A-CMD-024`, `A-DB-029`, `A-DB-047`, `B-036`, `B-077`, `B-089`, `B-092`, `B-105`, `B-107`, `B-110`, `B-API-008`, `B-CMD-039`, `B-CMD-042`, `B-DB-007`, `B-DB-008`, `B-DB-028`, `B-DB-031`, `B-DB-032`, `D-048`, `D-049`, `D-050`, `D-051`, `D-052`, `D-053`, `D-DB-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §10.5 and §33.4
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement the normative, versioned RFC 8785 byte contract and both domain-separated SHA-256 formulas.

## Required implementation

1. Construct the exact §10.5 commitment object, including explicit nulls, immutable type-version pin, payload/typed-extension commitments, profile versions, and deterministically sorted authored attribution assertions.
2. Normalize UUIDs, timestamps, counters/sequences, arbitrary-precision decimals, hashes, and safe numeric payload boundaries exactly as specified; encode RFC 8785 canonical UTF-8 JSON.
3. Compute `record_hash` from literal ASCII `agentdb.event.record.v1\0` plus canonical event bytes.
4. Compute stream hashes from the exact stream commitment and literal ASCII `agentdb.event.stream.v1\0`.
5. Exclude computed record hash, stream positions/hashes, anchors, mutable projections, and implementation metadata from the event commitment.
6. Version the encoding/hash algorithm on events, stream heads/positions, and anchors.
7. Publish immutable golden fixtures and require `A-107` to prove byte-identical Node, Python, and PostgreSQL output for nulls, Unicode, timestamp/UUID normalization, numeric boundaries, payload commitments, attribution sorting, and both hash formulas.

## Required tests

- Execute the complete `A-107` corpus in all three implementations and after process restart.
- Reject extra/missing fields, unsafe integers, malformed normalized values, wrong sorting, wrong domain separators, self-reference, and stream positions in `record_hash`.
- Mutation-test every normalization boundary and formula component.

## Acceptance criteria

- Node, Python, and PostgreSQL produce byte-identical commitments, record hashes, and stream hashes for every normative fixture.
- No implementation-defined serializer or database JSON output becomes canonical authority.
- Focused encoding tests and the owning package lint/type-check pass.

## Handoff

Record source/fixture paths, corpus checksum, implementation versions, exact byte/hash outputs, mutation results, and encoding-version compatibility rules.
