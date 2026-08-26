---
id: B-CMD-042
phase: B
stage: 2
executionPhase: B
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
  - A-001
  - A-002
  - A-070
  - A-071
  - A-093
  - A-107
  - A-API-005
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-DB-031
  - B-DB-032
unlocks:
  - B-083
  - B-092
  - B-105
  - B-110
  - B-API-008
  - B-API-013
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-CMD-042: Implement Stage 2 resource-query boundaries

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Stage 2 HTTP/read boundary
**Kind:** `command-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-001`, `A-002`, `A-070`, `A-071`, `A-093`, `A-107`, `A-API-005`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-DB-031`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-092`, `B-105`, `B-110`, `B-API-008`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 21.4, 21.6, 24.2–24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement database-backed query routines for authorized run, grant, result, event, and artifact resources without widening the Stage 2 public boundary.

## Preserved Q semantics

- Establish trusted tenant/caller context and authorize every run-scoped query through current `run_access_grants`.
- Preserve uniform non-disclosure after revocation, tenant isolation, opaque continuation tokens, stable pagination, artifact access checks, and least-privilege execution grants.
- Return only public projection fields and prevent reservation, route, installation principal, deployment, pool, worker, dispatch, work, execution, and internal security metadata leakage.
- Preserve all Q-owned routine signatures, artifact paths, error mappings, pagination limits, and transaction-local context behavior.

## Event/stream patch

1. Event-list routines page only by canonical `run_event_stream.sequence`.
2. Resolve event records through the immutable scoped generic envelope and type version; never fabricate an HTTP-specific event identity.
3. Do not expose/recompute stream hashes, shared heads, encoding bytes, platform links, audit positions, or execution positions.
4. Consume S-owned append/encoding/head contracts only as provenance dependencies; these read routines author no event.

## Owned artifacts

- `packages/db-core/src/queries/get_stage2_resource.sql`
- `tests/stage2/http-resource-queries.test.ts`

## Required tests

- Preserve authorized reads, grant revocation, cross-tenant and guessed-ID denial, artifact checks, token tampering, page-size bounds, stable replay, and internal-field non-leakage.
- Add multiple-execution/restart event pages ordered solely by run sequence and assertions against timestamp/queue/execution cursor substitution.

## Acceptance criteria

- Q-owned authorization and public resource semantics are unchanged.
- Event reads consume the generic event plus canonical run-stream projection.
- Focused routine/security tests and the owning package lint/type-check pass.

## Handoff

Record routine checksum/signatures, role grants, event cursor fixtures, denied disclosure probes, token tests, and exact event-model dependencies.
