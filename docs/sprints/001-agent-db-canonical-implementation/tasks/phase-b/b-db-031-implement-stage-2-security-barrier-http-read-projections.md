---
id: B-DB-031
phase: B
stage: 2
executionPhase: B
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
  - A-002
  - A-070
  - A-071
  - A-093
  - A-107
  - A-API-005
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-031
  - B-032
  - B-036
  - B-038
  - B-056
  - B-077
  - B-084
  - B-085
  - B-086
  - B-087
  - B-088
  - B-089
  - B-090
  - B-091
  - B-098
  - B-CMD-039
  - B-DB-028
  - B-DB-032
unlocks:
  - B-083
  - B-092
  - B-105
  - B-110
  - B-API-008
  - B-CMD-042
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-DB-031: Implement Stage 2 security-barrier HTTP read projections

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Stage 2 HTTP/read boundary
**Kind:** `schema-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-002`, `A-070`, `A-071`, `A-093`, `A-107`, `A-API-005`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-031`, `B-032`, `B-036`, `B-038`, `B-056`, `B-077`, `B-084`, `B-085`, `B-086`, `B-087`, `B-088`, `B-089`, `B-090`, `B-091`, `B-098`, `B-CMD-039`, `B-DB-028`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-092`, `B-104`, `B-105`, `B-110`, `B-API-008`, `B-CMD-042`
**Canonical source:** AgentDb Canonical Specification 1.1, §§7.5–7.7, 10.3–10.5, 21.4, 21.6, 24.2–24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement only the security-barrier read projections needed for the Stage 2 public run, grant, result, event, and artifact resources.

## Preserved Q semantics

1. Gate run-scoped disclosure exclusively by current `run_access_grants`, not installation membership, submitter identity, worker identity, reservation ownership, or guessed IDs.
2. Return stable paginated result/event/artifact views with opaque continuation, uniform not-found/forbidden behavior, and revoked-grant non-disclosure.
3. Keep tenant context trusted and transaction-local; enforce tenant-preserving joins, forced RLS, non-owner/non-bypass roles, safe search path, and least-privilege grants.
4. Prevent HTTP clients from controlling reservation inputs or seeing internal route, reservation, work, execution, dispatch, principal, deployment, pool, or worker state.
5. Preserve all Q-owned artifact paths and external JSON contracts.

## Event/stream patch

- Build event pagination from `run_event_stream` joined to the scoped generic `events` envelope and immutable event-type version.
- Treat run sequence as the only caller-facing cursor; do not merge execution rows by timestamps or queue order.
- Expose only authorized payload/metadata fields; omit internal hashes, shared heads, typed platform links, tenant-audit positions, and execution-local positions unless the public contract explicitly permits them.
- Depend on canonical append/encoding/head/stream tickets and define none of those identities here.

## Owned artifacts

- `packages/db-core/migrations/phase-b/031_stage2_http_read_projections.sql`
- `tests/stage2/http-read-projections.schema.test.ts`

## Required tests

- Preserve grant isolation/revocation, existence-hiding, tenant swap, guessed-ID denial, internal-column denial, security-barrier/RLS/grant validation, repeated migration, and checksum drift cases.
- Add stable run-sequence pagination across multiple executions/restarts, immutable envelope/type-version joins, and forbidden timestamp/execution-order cursors.

## Acceptance criteria

- Q-owned access and disclosure semantics are unchanged.
- The public event collection reads only the canonical run stream and generic event model.
- Focused schema/security tests and the owning package lint/type-check pass.

## Handoff

Record migration checksum, projection signatures, exposed-column allowlist, run-cursor fixtures, grant/revocation matrix, EXPLAIN/security checks, and exact event dependencies.
