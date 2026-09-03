# Sprint 013 — AgentDb Foundation and Deterministic Event Capture

**Status:** Active — tracked current/near-term execution queue
**Sprint window:** 2026-08-23 — 2026-09-06
**Goal:** Close AgentDb Slice A, define the canonical event-ingestion boundary,
and deliver deterministic event producers for the Cogit SDK and supported
hook-based coding agents without coupling AgentDb to any agent implementation.

## Context

Sprint 013 is the tracked current/near-term execution queue. It is neither
untracked nor superseded. Sprint 001 is the tracked long-horizon canonical
backlog; its Phase A-G implementation work is not ready for automated dispatch.
The [Sprint 001 Phase 0 registry](../001-agent-db-canonical-implementation/tasks/phase-0/README.md)
requires pre-dispatch reconciliation, scheduler/protection work, and the
[`001O` dry-run gate](../001-agent-db-canonical-implementation/tasks/phase-0/001o-dry-run-scheduler-and-validate-ready-frontier.md)
before deliberate human enablement of canonical implementation dispatch.

A previous Factory run (11.5 h, stopped 2026-08-21) built approximately 70–80%
of Slice A. Branch reconciliation merged all salvageable work onto `main` on
2026-08-23. Subsequent merged work added dual connection pools, HTTP probes, and
the live-PostgreSQL gate implementation. Remaining Slice A closure includes the
OpenAPI skeleton and an evidence-complete end-to-end 8-gate run.

See `docs/db/factory-run-mt25q92i-stop-handoff.md` for the prior run's stop
record.

## Authority

Read these in order:

1. `init-slice-a.md` (locked scope and gates);
2. this index;
3. the assigned ticket;
4. `docs/normative/agent.db -- full spec.md` (canonical specification 1.1).

## Current facts

- The current branch and remote default branch are `main`. Obtain the inspected
  commit from the current checkout with `git rev-parse HEAD`; this README
  intentionally does not pin a SHA as the permanently current `main` head.
- `git ls-files` confirms this README, T00-T17, and `evidence/README.md` are
  tracked. No `evidence/Txx.md` completion record is currently tracked.
- Core migrations exist: `000001__core_hardening`, `000002__core_bootstrap_tables`.
- Queue install via pg-boss 12.27.0 is implemented.
- Security audit module with transitive closure and cross-schema invariants exists.
- `packages/platform-runtime/src/pools.ts` creates distinct `core` and `pgboss`
  pools for both API and coordinator roles. `services/api/src/main.ts` and
  `services/coordinator/src/main.ts` connect and close those pools.
- `packages/platform-runtime/src/probes.ts` implements `/health`, `/ready`, and
  `/version`; readiness executes `SELECT 1` through both service pools. Both
  services start the probe server after connecting their pools.
- The focused non-Docker command in
  [Verification from the current checkout](#verification-from-the-current-checkout)
  passes 27 pool/probe tests.
- `scripts/validate-foundation.mjs` implements all eight gates against live PostgreSQL:
  migration status/repeat/tamper checks, catalog security assertions, scoped
  pool identities and lifecycle, cross-schema denial, `public` protection, and
  live release-manifest dimensions.
- The execution-time live PostgreSQL test did not establish an 8/8 pass:
  Compose `up -d --wait` timed out after 180 seconds before the gate script ran.
  T01, T02, and T04 therefore remain `Partially complete`, and T05 remains
  blocked rather than relying on historical merge state.
- No tracked OpenAPI implementation or schema exists under `services/` or
  `packages/`; T03 is not complete.
- T06 is superseded by
  [Sprint 001 ticket 001P](../001-agent-db-canonical-implementation/tasks/phase-0/001p-synchronize-consolidated-agentdb-specification-v1-1.md),
  whose tracked status is `completed`.

## Ticket queue

| Ticket                                     | Task                                                 | Effort | Dependencies                        | Status             |
| ------------------------------------------ | ---------------------------------------------------- | -----: | ----------------------------------- | ------------------ |
| [T00](./T00-dispatch-reconciliation.md)    | Reconcile queue after state changes                  |      S | State-change event                  | Ready              |
| [T01](./T01-connection-pools.md)           | Wire dual connection pools into services             |      M | None                                | Partially complete |
| [T02](./T02-http-probes.md)                | Add HTTP health/readiness/version probes             |      M | T01                                 | Partially complete |
| [T03](./T03-openapi-skeleton.md)           | Create OpenAPI v1 skeleton                           |      S | T02                                 | Blocked            |
| [T04](./T04-gate-script-completion.md)     | Complete gate-slice-a to query live PG               |      M | T01                                 | Partially complete |
| [T05](./T05-slice-a-gate-pass.md)          | Run full 8-gate suite end-to-end                     |      L | T01, T02, T03, T04                  | Blocked            |
| [T06](./T06-normative-refresh.md)          | Refresh normative copies after upstream amendments   |      S | Upstream cogit-core T03-T05 on main | Superseded         |
| [T07](./T07-branch-cleanup.md)             | Delete stale Factory branches                        |      S | T05                                 | Blocked            |
| [T08](./T08-ci-verification.md)            | Wire CI workflow to pnpm verify + Docker gates       |      M | T05                                 | Blocked            |
| [T09](./T09-producer-fidelity-contract.md) | Define canonical producer and fidelity contract      |      L | None                                | Ready              |
| [T10](./T10-event-batch-ingestion.md)      | Implement durable batch event ingestion in AgentDb   |      L | T05, T06, T09                       | Blocked            |
| [T11](./T11-generated-clients.md)          | Generate Python and TypeScript AgentDb clients       |      M | T10                                 | Blocked            |
| [T12](./T12-sdk-native-event-producer.md)  | Add full-fidelity native event producer to Cogit SDK |      L | T11                                 | Blocked            |
| [T13](./T13-runtime-event-transport.md)    | Integrate AgentDb event transport into Cogit runtime |      L | T11, T12                            | Blocked            |
| [T14](./T14-durable-hook-bridge.md)        | Build vendor-neutral durable hook bridge             |      L | T11                                 | Blocked            |
| [T15](./T15-coding-agent-hook-adapters.md) | Add Claude Code and Codex hook adapters              |      L | T14                                 | Blocked            |
| [T16](./T16-event-fidelity-conformance.md) | Prove SDK and hook event fidelity                    |      L | T12, T13, T15                       | Blocked            |
| [T17](./T17-event-load-security.md)        | Prove load, backpressure, redaction, and recovery    |      L | T16                                 | Blocked            |

Status basis:

- T01, T02, and T04 have merged implementations and passing focused unit
  coverage, but no tracked per-ticket evidence and no execution-time live
  PostgreSQL pass. They are `Partially complete`, not assumed `Done`.
- T03 has no tracked OpenAPI implementation and remains blocked while T02 is
  not `Done`.
- T05 is blocked by T03 and the evidence gaps on T01, T02, and T04. Its
  PostgreSQL test harness exists, but the current run stopped at Compose startup.
- T06 must not be executed: its ticket explicitly delegates the replacement
  contract to completed Sprint 001 ticket 001P.
- T07-T08 and T10-T17 remain blocked by the exact dependency headers in their
  tracked tickets. T10's T06 leg is represented by the completed 001P
  replacement, but T05 and T09 still block it.
- T09 has no dependency and no completion evidence, so it remains `Ready`.

## Dispatch order

The current near-term frontier is:

- T00 when a state-change event requires another queue reconciliation;
- T09 as the dependency-free `Ready` architecture ticket; and
- evidence closure for the partially complete T01, T02, and T04 work.

Do not unlock T03 or T05 until every declared predecessor is `Done`. T07 and
T08 follow T05. T10-T17 retain their tracked dependency chain; Sprint 001 does
not replace or silently dispatch that near-term queue.

## Eight Slice A gates (from init-slice-a.md)

1. Fresh Compose installation migrates and becomes ready.
2. Running migrations twice is safe.
3. Tampering with an applied migration checksum fails.
4. Role/grant snapshot proves API/coordinator are not owners, superusers, or
   BYPASSRLS.
5. API and coordinator start with separate core/queue credentials.
6. Queue credentials cannot read core and core credentials cannot read pgboss.
7. `public` is not writable by PUBLIC.
8. Release manifest reports core/API/Postgres/pg-boss dimensions independently.

`scripts/validate-foundation.mjs` now contains live checks for all eight gates.
`tests/workspace/foundation-bootstrap.stack.test.ts` provisions a fresh stack, expects an
8/8 result, and negatively tests a `PUBLIC` schema violation. The current
execution did not reach those assertions because Compose startup timed out, so
the script and harness are present but the Sprint 013 8/8 evidence gate is open.

## Status and evidence

Queue states: `Ready`, `In progress`, `Partially complete`, `Blocked`, `Done`,
`Failed`, and `Superseded`.

- T00 normally owns queue status changes. Sprint 001
  [001H](../001-agent-db-canonical-implementation/tasks/phase-0/001h-reconcile-sprint-013-readme-with-current-repo-state.md)
  is the explicit reconciliation authority for this update.
- Completed tickets require `evidence/Txx.md`; none are currently tracked, so
  merged code alone is not treated as completion evidence.
- Do not advance to Slice B or implement query/work/case/module schema.

## Verification from the current checkout

Run these from the repository root. Record `git rev-parse HEAD` in execution
evidence, not as a permanently current README claim.

```powershell
$ErrorActionPreference = 'Stop'

git symbolic-ref --short refs/remotes/origin/HEAD
if ($LASTEXITCODE -ne 0) { throw 'Remote default-branch lookup failed.' }

git branch --show-current
if ($LASTEXITCODE -ne 0) { throw 'Current-branch lookup failed.' }

git rev-parse HEAD
if ($LASTEXITCODE -ne 0) { throw 'Inspected-commit lookup failed.' }

git ls-files -- "docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/README.md" "docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/T*.md" "docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/evidence/*.md"
if ($LASTEXITCODE -ne 0) { throw 'Sprint 013 tracked-file inventory failed.' }

git ls-files -- "services/**/openapi*" "packages/**/openapi*"
if ($LASTEXITCODE -ne 0) { throw 'OpenAPI tracked-file inventory failed.' }

pnpm exec vitest run --project unit tests/workspace/runtime-pools.unit.test.ts tests/workspace/probes.unit.test.ts
if ($LASTEXITCODE -ne 0) { throw 'Pool/probe tests failed.' }

pnpm exec vitest run --project stack tests/workspace/foundation-bootstrap.stack.test.ts
if ($LASTEXITCODE -ne 0) { throw 'Live PostgreSQL Slice A gate failed.' }

pnpm exec prettier --check docs/sprints/013-agentdb-foundation-and-deterministic-event-capture/README.md
if ($LASTEXITCODE -ne 0) { throw 'Sprint 013 README formatting check failed.' }
```

## Sprint definition of done

- [ ] All 8 Slice A gates pass as one fresh end-to-end run.
- [ ] API and coordinator dual pools have evidence-complete live PostgreSQL proof.
- [ ] Health/readiness/version probes have evidence-complete service-level proof.
- [ ] OpenAPI v1 skeleton is generated/served.
- [ ] `pnpm verify` passes all static and Docker gates.
- [ ] No Slice B schema or implementation exists.
- [ ] Stale Factory branches are removed.
- [ ] Proposal 012 defines one canonical event envelope, producer capability
      contract, delivery semantics, and fidelity vocabulary.
- [ ] AgentDb accepts idempotent event batches without exposing PostgreSQL.
- [ ] Generated Python/TypeScript clients pass compatibility gates.
- [ ] Cogit SDK emits full-fidelity events without relying on LLM behavior.
- [ ] Claude Code and Codex hooks emit their documented lifecycle/tool surface
      through one durable bridge without per-event synchronous HTTP calls.
- [ ] Conformance evidence distinguishes `full`, `tool-complete`, `partial`, and
      `invalid` sessions; unsupported or failed hook coverage is never called full.
