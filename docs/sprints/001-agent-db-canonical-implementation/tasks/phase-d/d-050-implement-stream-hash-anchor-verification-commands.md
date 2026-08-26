---
id: D-050
phase: D
stage: 5
executionPhase: D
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
  - A-071
  - A-075
  - A-107
  - A-108
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - A-DB-047
  - B-DB-007
  - B-DB-008
  - B-DB-032
  - D-048
  - D-049
  - D-DB-001
unlocks:
  - D-051
  - D-052
  - D-053
  - D-059
  - D-064
  - D-QA-001
  - D-QA-002
  - D-QA-003
  - D-QA-004
  - D-QA-005
  - D-QA-006
  - D-QA-007
  - D-QA-008
  - G-050
  - G-054
  - G-071
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - D-064
resources: []
migrationSlot: null
---

# D-050: Implement trusted stream/hash/anchor verification commands

**Phase:** D — Safe effects, context, and evidence
**Track:** Integrity anchors and verification
**Kind:** `implementation`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-071`, `A-075`, `A-107`, `A-108`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `A-DB-047`, `B-DB-007`, `B-DB-008`, `B-DB-032`, `D-048`, `D-049`, `D-DB-001`
**requiredLeaves:** []
**gateMemberships:** ["D-064"]
**Unlocks:** `D-051`, `D-052`, `D-053`, `D-059`, `D-FR-015`, `D-QA-001`, `D-QA-002`, `D-QA-003`, `D-QA-004`, `D-QA-005`, `D-QA-006`, `D-QA-007`, `D-QA-008`, `G-050`, `G-054`, `G-071`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.4, 20.5, 33.4, and 34
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement verification commands that distinguish valid canonical chains from independently trusted integrity.

## Required implementation

1. Select an exact typed stream/range and recompute every `agentdb-event-v1` record hash and stream hash from immutable source fields; stored hashes are comparison values, never trusted inputs.
2. Load the applicable immutable anchor manifest from its write-once locator and independently validate object version/commitment, signer, external key version, signature, stream identity, range, encoding/hash versions, and root.
3. Verify continuity to the anchor boundary and classify post-anchor tail data separately; an internally consistent unanchored tail is not externally verified.
4. Recognize only signed retention manifests as `authorized_gap`; missing rows without a valid external manifest are chain failure.
5. Append a verification observation and canonical audit event for every attempt, including success, failure, unavailable dependency, unsupported version, authorized gap, and reduced-assurance local/test result.
6. Use explicit outcomes: `verified`, `verified_with_unanchored_tail`, `unanchored`, `stale_anchor`, `external_unavailable`, `signature_invalid`, `manifest_mismatch`, `record_hash_mismatch`, `stream_hash_mismatch`, `unauthorized_gap`, and `authorized_gap`.
7. Never overwrite prior failures or report “tamper-proof”; expose the verifier/version, range, external witness, and assurance limit.

## Required tests

- Verify valid platform, tenant, case, run, and execution fixtures against retained external anchors.
- Detect deliberate envelope, payload commitment, attribution assertion, record hash, position, previous/resulting hash, anchor row, external object, signature, key version, truncation, insertion, and reordering mutation.
- Distinguish database-only consistency, unavailable anchor, stale anchor, unanchored tail, signed authorized gap, and unsigned missing range.
- Repeat after restart and prove every immutable observation/audit record remains.

## Acceptance criteria

- Mutation is detectable only when checked against an independently retained trusted anchor, and command output states that boundary precisely.
- Exact encoding fixtures and every canonical stream kind are supported.
- Focused verification/security tests and the owning package lint/type-check pass.

## Handoff

Record command signatures, fixture bytes/hashes, outcome matrix, external-object/key fixtures, mutation probes, observation/audit IDs, and downstream QA handoffs.
