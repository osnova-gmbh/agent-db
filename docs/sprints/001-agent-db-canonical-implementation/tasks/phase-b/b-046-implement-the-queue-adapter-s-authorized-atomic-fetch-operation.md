---
id: B-046
phase: B
stage: 2
executionPhase: B
kind: adapter
optional: false
profile: baseline
controlPlane: false
authority:
  version: '1.1'
  checksum: 48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5
executionMode: agent
dispatchable: true
dependencies:
  - B-039
  - B-041
  - B-043
  - B-CMD-040
unlocks:
  - B-049
  - B-073
  - B-083
  - B-090
  - B-099
  - B-CMD-016
  - B-QA-011
  - B-QA-012
parent: null
parentScheduling: none
requiredLeaves: []
gateMemberships:
  - B-083
resources: []
migrationSlot: null
---

# B-046: Implement authorized atomic fetch for tenant and shared-pool claim

**Phase:** B - Stage 2 executable publication/query vertical
**Track:** Regenerated Stage 2 work, execution, and queue slice
**Kind:** `adapter`
**Optional:** `no`
**Status:** `ready when dependencies are complete`
**Dependencies:** [`B-039`](b-039-pin-the-exact-passing-pg-boss-release-and-lock-its-dependency.md), [`B-041`](b-041-grant-least-privilege-queue-operations-to-queue-api-and-coordinator-role.md), [`B-043`](b-043-implement-server-derived-internal-routing-from-authenticated-tenant-capa.md), [`B-CMD-040`](b-cmd-040-implement-dispatch-claim-and-attempt-context-commands.md)
**requiredLeaves:** []
**gateMemberships:** ["B-083"]
**Unlocks:** [`B-049`](b-049-implement-the-happy-path-claim-work-transaction-and-return-the-plaintext.md), [`B-090`](b-090-integrate-run-only-work-dispatch-pool-claim-attempt-and-execution.md), [`B-099`](b-099-implement-shared-pool-queue-and-runtime-adapter.md)
**Canonical source:** AgentDb Canonical Specification 1.1, Sections 7.6, 11.6, 21.1, 25.1-25.2, 33.10, and 34 Stage 2
**Canonical checksum:** `48eee477c49868c4d80a251c228d6e5fed737474b9ffae61daef7afe675f69c5`
**Boundary contract:** [AgentDb package architecture](../../architecture-boundaries.md)

## Objective

Fetch one opaque dispatch atomically from a server-authorized route while preserving distinct tenant-principal and platform pool-worker authentication entries.

## Canonical semantics

- Specification 1.1 is the sole semantic authority; no embedded 1.0-draft excerpt is authoritative.
- The stable external identity is `(publisher_key, stable_key)`. The pinned publication route is `(agent_definition_id, agent_version_id, tenant_id, agent_installation_id, installation_principal_id, agent_deployment_id, agent_deployment_pool_id)`; pool claim adds canonical `pool_worker_identity_id`, `work_item_id`, `queue_dispatch_id`, `work_attempt_id`, and `fencing_generation`.
- `accept_query` checks idempotency before route or policy resolution and atomically creates accepted commitments, the pinned route and policy versions, independent usage/occupancy reservations, an object-backed run, initial submitter grant, run-only work, preidentified dispatch, generic events with required positions, and outbox. It creates no execution.
- `run_access_grants` is the exclusive run ACL; reservations remain independent; every production execution requires a current fenced attempt; pool workers cannot supply tenant, installation, deployment, or principal context.
- Tenant claim derives a tenant/capability route from authenticated request context. Pool claim authenticates a worker and broker route without tenant input; core validation derives the tenant only after fetch.
- A backend unable to isolate tenant routes is used only by the trusted all-tenant broker, which never exposes a foreign job before canonical authorization.

## Concrete artifacts

- port: `packages/application/src/ports/queue-dispatch-fetcher.ts`.
- deterministic fake: `packages/application/src/testing/deterministic-queue-dispatch-fetcher.ts`.
- production implementation: `packages/queue-pgboss/src/fetch.ts`.
- conformance test: `tests/stage2/queue-fetch.adapter.test.ts`.
- Exact migration/contract IDs, least-privilege grants, generated drift result, and implementation handoff evidence for this ticket.

## Implementation requirements

1. Define the fetcher port around a server-authorized opaque route capability and one opaque dispatch/job result; exclude tenant selection, business payload, provider rows, and claimant authority.
2. Implement the deterministic fake as a scripted source for empty/fetched/redelivered/malformed/timeout/unavailable outcomes and the production adapter only through the pinned public atomic-fetch API.
3. Keep fetch outside core database locks. Return the opaque result to `claim_work`/`claim_pool_work`, which alone derives tenant/publication context and creates an attempt.
4. Run identical conformance vectors against fake and production implementations, including contention, trusted-broker isolation, least privilege, and provider-shape redaction.
5. Record executable evidence and reject completion on skipped tests, placeholders, hand-authored generated output, or unresolved dependency links.

## Required test cases

- [ ] Port positive: fake and production implementations atomically return one opaque dispatch/job for a supplied server-authorized route capability with identical normalized metadata.
- [ ] Negative: caller-selected route/tenant, ordinary worker on shared route, wrong pool worker, foreign payload disclosure, malformed dispatch treated as attempt, or excess queue privilege.
- [ ] Concurrency: adapter contention returns at most one active fetch lease for the exact job; semantic attempt uniqueness remains a supplied command-layer responsibility.
- [ ] Idempotency: redelivered/superseded/already-settled opaque jobs are surfaced deterministically for command-layer disposition without adapter-authored attempts.
- [ ] Conformance requires no HTTP router or complete claim fixture and proves neither implementation owns tenant context, work, attempt, execution, ACL, reservation, or result truth.

## Acceptance criteria

- [ ] The named artifact and every hard dependency exist and enforce the cited Specification 1.1 semantics.
- [ ] Publication route, run grant, independent reservation, claim-derived context, fencing, and no-execution-before-claim invariants remain exact.
- [ ] Focused tests fail when the relevant constraint, lock, grant filter, idempotency lookup, reservation check, or fence is removed.
- [ ] No 1.0-draft excerpt, tenant-local logical-agent assumption, direct vendor-table contract, or duplicate writer remains in this ticket.

## Acceptance commands

Run from the repository root in PowerShell:

```powershell
pnpm exec vitest run "tests/stage2/queue-fetch.adapter.test.ts"
if ($LASTEXITCODE -ne 0) { throw 'B-046 focused acceptance failed.' }
pnpm typecheck
if ($LASTEXITCODE -ne 0) { throw 'B-046 typecheck failed.' }
```

## Handoff

Record exact files, migration/contract identifiers, positive/negative/concurrency/idempotency results, process/role used, generated drift result, and any downstream dependency still owned outside this write set.
