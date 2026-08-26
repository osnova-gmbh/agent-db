---
id: B-API-008
phase: B
stage: 2
executionPhase: B
kind: api-leaf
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
  - A-107
  - A-API-005
  - A-CMD-024
  - A-DB-029
  - A-DB-046
  - B-089
  - B-CMD-039
  - B-CMD-042
  - B-DB-031
  - B-DB-032
unlocks:
  - B-083
  - B-087
  - B-092
  - B-105
  - B-110
  - B-API-013
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-API-008: Implement run, grant, result, event, and artifact resources

**Phase:** B — Stage 2 executable publication/query vertical
**Track:** Stage 2 HTTP/read boundary
**Kind:** `api-leaf`
**Optional:** `no`
**Status:** `ready` when dependencies are complete
**Dependencies:** `A-002`, `A-070`, `A-071`, `A-107`, `A-API-005`, `A-CMD-024`, `A-DB-029`, `A-DB-046`, `B-089`, `B-CMD-039`, `B-CMD-042`, `B-DB-031`, `B-DB-032`
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** `B-092`, `B-105`, `B-110`, `B-API-009`
**Canonical source:** AgentDb Canonical Specification 1.1, §§10.3–10.5, 21.4, 21.6, 24.2–24.3, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`

## Objective

Implement the Stage 2 HTTP resources for runs, grants, results, canonical run events, and artifacts.

## Preserved Q HTTP semantics

- Keep the existing `/v1/runs/{run_id}`, grant, result, event, artifact metadata, and artifact download contracts, method/content negotiation, status/error mapping, and opaque continuation behavior.
- Authorize every run-scoped resource exclusively through current `run_access_grants`; preserve revocation, existence-hiding, tenant isolation, guessed-ID denial, and artifact authorization.
- Never accept client-supplied reservation inputs and never expose route, reservation, principal, deployment, pool, worker, dispatch, work, execution, or internal policy state.
- Preserve all Q-owned OpenAPI/controller/fixture paths and non-event response semantics.

## Event/stream patch

1. `GET /v1/runs/{run_id}/events` is a stable projection over `run_event_stream.sequence`.
2. Serialize the scoped immutable generic event envelope and immutable type version through the owning projection/query routine.
3. Do not expose or recompute internal commitment bytes/hashes, shared heads, platform links, tenant-audit positions, or execution-local positions.
4. A continuation token identifies the run cursor only; timestamp, execution, queue, or arrival ordering is invalid.

## Owned artifacts

- `packages/http-api/src/routes/v1/runs.ts`
- `packages/http-api/src/routes/v1/run-grants.ts`
- `packages/http-api/src/routes/v1/run-results.ts`
- `packages/http-api/src/routes/v1/run-events.ts`
- `packages/http-api/src/routes/v1/run-artifacts.ts`
- `packages/http-api/src/openapi/stage2-resources.yaml`

## Required tests

- Preserve the full Q contract/security matrix for resources, grants, revocation, artifacts, errors, content types, pagination, token tampering, and non-leakage.
- Add multi-execution/restart run-event pages, immutable type-version fields, and stable run-sequence cursor checks.

## Acceptance criteria

- Q-owned public contracts and authorization remain unchanged.
- The event endpoint consumes only the S-owned event model and canonical run cursor.
- HTTP contract/security tests and the owning package lint/type-check pass.

## Handoff

Record OpenAPI/controller checksums, fixture snapshots, status/error matrix, run-cursor pages, grant/revocation evidence, and exact event dependencies.
