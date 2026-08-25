# Sprint 013 — AgentDb Foundation and Deterministic Event Capture

**Status:** Active
**Sprint window:** 2026-08-23 — 2026-09-06
**Goal:** Close AgentDb Slice A, define the canonical event-ingestion boundary,
and deliver deterministic event producers for the Cogit SDK and supported
hook-based coding agents without coupling AgentDb to any agent implementation.

Sprint 013 is the near-term execution queue. The now-tracked Sprint 001 tree is
the long-horizon master backlog and is not yet dispatch-ready.

## Context

A previous Factory run (11.5 h, stopped 2026-08-21) built approximately 70–80%
of Slice A. Branch reconciliation merged all salvageable work onto `main` on
2026-08-23. Dual connection pools, HTTP probes, and the live-PostgreSQL
8-gate runner are implemented. The remaining Slice A work is the OpenAPI
skeleton and a successful fresh end-to-end run of the full gate suite.

See `docs/db/factory-run-mt25q92i-stop-handoff.md` for the prior run's stop
record.

## Authority

Read these in order:

1. `init-slice-a.md` (locked scope and gates);
2. this index;
3. the assigned ticket;
4. normative Proposal 012 documents under `docs/normative/`.

## Current facts

- `main` is pinned at `24fd224` for this queue reconciliation.
- All non-Docker tests pass (11 files, 59 tests).
- Docker-dependent tests (migration-runner, queue-install, roles-provision,
  pgboss-spike, compose-postgres) require Docker Engine running.
- Core migrations exist: `000001__core_hardening`, `000002__core_bootstrap_tables`.
- Queue install via pg-boss 12.27.0 is implemented.
- Security audit module with transitive closure and cross-schema invariants exists.
- API and coordinator each use separate scoped core and pg-boss pools.
- Both services expose `/health`, `/ready`, and `/version` operational probes
  over HTTP.
- `scripts/gate-slice-a.mjs` implements all eight gates with live PostgreSQL
  checks; this records implementation status, not a claim that the full suite
  has passed.
- No OpenAPI schema exists.

## Ticket queue

| Ticket                                     | Task                                                 | Effort | Dependencies               | Status  |
| ------------------------------------------ | ---------------------------------------------------- | -----: | -------------------------- | ------- |
| [T00](./T00-dispatch-reconciliation.md)    | Reconcile queue after state changes                  |      S | State-change event         | Ready   |
| [T01](./T01-connection-pools.md)           | Wire dual connection pools into services             |      M | None                       | Done    |
| [T02](./T02-http-probes.md)                | Add HTTP health/readiness/version probes             |      M | T01                        | Done    |
| [T03](./T03-openapi-skeleton.md)           | Create OpenAPI v1 skeleton                           |      S | None                       | Ready   |
| [T04](./T04-gate-script-completion.md)     | Complete gate-slice-a to query live PG               |      M | T01                        | Done    |
| [T05](./T05-slice-a-gate-pass.md)          | Run full 8-gate suite end-to-end                     |      L | T03                        | Blocked |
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

T01, T02, and T04 are complete. T03 and T09 are ready to dispatch. The
remaining dependency flow is:

```text
T03 -> T05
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

`scripts/gate-slice-a.mjs` implements all eight gates against live PostgreSQL,
including service connections through scoped pools for gates 1, 5, and 8. A
successful fresh end-to-end execution remains T05 work.

## Status and evidence

Queue states: `Ready`, `In progress`, `Blocked`, `Done`, `Failed`.

- T00 is the only ticket that edits queue status cells.
- Every ticket writes `evidence/Txx.md`.
- Do not advance to Slice B or implement query/work/case/module schema.

## Sprint definition of done

- [ ] All 8 Slice A gates pass as one fresh end-to-end run.
- [x] API and coordinator connect with their scoped dual pools.
- [x] Health/readiness/version probes respond over HTTP.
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
