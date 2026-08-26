---
id: A-DB-027
phase: A
stage: 1
executionPhase: A
kind: schema-leaf
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - A-DB-026
unlocks:
  - A-072
  - A-106
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - A-106
resources: []
migrationSlot: null
---

# A-DB-027: Implement `event_attribution_heads` and `effective_event_objects`

**Phase:** A — Executable foundation
**Track:** Canonical event schema
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-DB-026`
**requiredLeaves:** []
**gateMemberships:** ["A-106"]
**Unlocks:** `A-072`, `G-INV-001`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.2 and 20.5
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement the mutable terminal-pointer projection for immutable attribution chains and the effective-add view used by authorization/timelines.

## Required implementation

1. Key `event_attribution_heads` by `(tenant_id, target_event_id, object_id, role)` and point to the exact current terminal assertion.
2. Preserve the tuple and tenant through composite foreign keys to `event_objects`.
3. Permit writes only inside the protected initial append and `correct_event_attribution` transaction under the target-event advisory lock.
4. Expose `effective_event_objects` as security-barrier heads whose terminal operation is `add`; historical/audit queries retain the full assertion ledger.
5. Add forced RLS, least-privilege query grants, indexes, and integrity checks that detect a missing assertion or mismatched/nonterminal head.

## Required tests

- Project initial adds and successive add/retract corrections to the exact effective view.
- Reject cross-tenant or nonterminal pointers, direct runtime DML, duplicate tuple heads, and unauthorized query disclosure.
- Detect removed correction assertions and head mismatch during integrity verification.

## Acceptance criteria

- The projection is rebuildable from immutable assertions and never replaces their authority.
- Ordinary authorization/timeline queries use only current `add` heads.
- Focused schema/integrity tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, tuple/composite constraints, security-barrier definition, protected writer, rebuild/integrity results, and query consumers.
