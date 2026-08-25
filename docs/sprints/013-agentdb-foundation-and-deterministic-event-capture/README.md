# Sprint 013 — AgentDb Foundation and Deterministic Event Capture

**Status:** Active
**Sprint window:** 2026-08-23 — 2026-09-06
**Goal:** Close AgentDb Slice A, define the canonical event-ingestion boundary,
and deliver deterministic event producers for the Cogit SDK and supported
hook-based coding agents without coupling AgentDb to any agent implementation.

## Context

A previous Factory run (11.5 h, stopped 2026-08-21) built approximately 70–80%
of Slice A. Branch reconciliation merged all salvageable work onto `main` on
2026-08-23. The remaining gaps are: dual connection pools, HTTP probes, OpenAPI
skeleton, and the full 8-gate verification.

See `docs/db/factory-run-mt25q92i-stop-handoff.md` for the prior run's stop
record.

## Authority

Read these in order:

1. `init-slice-a.md` (locked scope and gates);
2. this index;
3. the assigned ticket;
4. `docs/normative/agent.db -- full spec.md` (canonical specification 1.1).

## Current facts

- `main` is at `a6eda15` (reconciled implementation plus the initial Sprint 013
  ticket set).
- All non-Docker tests pass (11 files, 59 tests).
- Docker-dependent tests (migration-runner, queue-install, roles-provision,
  pgboss-spike, compose-postgres) require Docker Engine running.
- Core migrations exist: `000001__core_hardening`, `000002__core_bootstrap_tables`.
- Queue install via pg-boss 12.27.0 is implemented.
- Security audit module with transitive closure and cross-schema invariants exists.
- API/coordinator are non-serving process shells (no pools, no HTTP, no probes).
- `gate-slice-a.mjs` validates manifest/invariants but does not query live PG.
- No OpenAPI schema exists.

## Ticket queue

| Ticket                                     | Task                                                 | Effort | Dependencies               | Status  |
| ------------------------------------------ | ---------------------------------------------------- | -----: | -------------------------- | ------- |
| [T00](./T00-dispatch-reconciliation.md)    | Reconcile queue after state changes                  |      S | State-change event         | Ready   |
| [T01](./T01-connection-pools.md)           | Wire dual connection pools into services             |      M | None                       | Ready   |
| [T02](./T02-http-probes.md)                | Add HTTP health/readiness/version probes             |      M | T01                        | Blocked |
| [T03](./T03-openapi-skeleton.md)           | Create OpenAPI v1 skeleton                           |      S | T02                        | Blocked |
| [T04](./T04-gate-script-completion.md)     | Complete gate-slice-a to query live PG               |      M | T01                        | Blocked |
| [T05](./T05-slice-a-gate-pass.md)          | Run full 8-gate suite end-to-end                     |      L | T01, T02, T03, T04         | Blocked |
| [T06](./T06-normative-refresh.md)          | Refresh normative copies after upstream amendments   |      S | Upstream T05 on cogit-core | Blocked |
| [T07](./T07-branch-cleanup.md)             | Delete stale Factory branches                        |      S | T05                        | Blocked |
| [T08](./T08-ci-verification.md)            | Wire CI workflow to pnpm verify + Docker gates       |      M | T05                        | Blocked |
| [T09](./T09-producer-fidelity-contract.md) | Define canonical producer and fidelity contract      |      L | None                       | Ready   |
| [T10](./T10-event-batch-ingestion.md)      | Implement durable batch event ingestion in AgentDb   |      L | T05, T06, T09              | Blocked |
| [T11](./T11-generated-clients.md)          | Generate Python and TypeScript AgentDb clients       |      M | T10                        | Blocked |
| [T12](./T12-sdk-native-event-producer.md)  | Add full-fidelity native event producer to Cogit SDK |      L | T11                        | Blocked |
| [T13](./T13-runtime-event-transport.md)    | Integrate AgentDb event transport into Cogit runtime |      L | T11, T12                   | Blocked |
| [T14](./T14-durable-hook-bridge.md)        | Build vendor-neutral durable hook bridge             |      L | T11                        | Blocked |
| [T15](./T15-coding-agent-hook-adapters.md) | Add Claude Code and Codex hook adapters              |      L | T14                        | Blocked |
| [T16](./T16-event-fidelity-conformance.md) | Prove SDK and hook event fidelity                    |      L | T12, T13, T15              | Blocked |
| [T17](./T17-event-load-security.md)        | Prove load, backpressure, redaction, and recovery    |      L | T16                        | Blocked |

## Dispatch order

Dispatch immediately, in parallel:

- Agent A → T01
- Agent B → T09

Then sequentially:

```text
T01 -> T02 -> T03 -> T05
T01 -> T04 -> T05
T05 -> T07
T05 -> T08
T09 -> T10 -> T11 -> T12 -> T13 -+
                     +-> T14 -> T15 +-> T16 -> T17
```

T06 is blocked until the complete upstream `cogit-core` amendment chain
(T03-T05) lands. T10 must not start before both T06 and T09 are complete.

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

Gates 2, 3, 4, 6, 7 are already tested by existing Docker integration tests.
Gates 1, 5, and 8 need the services to actually connect with their scoped pools.

## Status and evidence

Queue states: `Ready`, `In progress`, `Blocked`, `Done`, `Failed`.

- T00 is the only ticket that edits queue status cells.
- Every ticket writes `evidence/Txx.md`.
- Do not advance to Slice B or implement query/work/case/module schema.

## Sprint definition of done

- [ ] All 8 Slice A gates pass as one fresh end-to-end run.
- [ ] API and coordinator connect with their scoped dual pools.
- [ ] Health/readiness/version probes respond over HTTP.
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
