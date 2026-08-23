# T10 — Implement durable batch event ingestion in AgentDb

**Status:** Blocked
**Type:** Execution
**Effort:** L
**Repository:** `agent-db`
**Dependencies:** T05, T06, T09

## Goal

Implement T09's canonical producer-session and event-batch contract without
coupling AgentDb to the Cogit SDK, Claude Code, Codex, or any adapter.

## Deliver

- Immutable migrations for the T09 producer/session/event model.
- Authenticated batch-ingestion HTTP endpoint from the canonical OpenAPI source.
- Transactional idempotency, producer sequencing, duplicate replay, gap, and
  terminal-session behavior.
- Bounded batch/event sizes and artifact references for large bodies.
- Redaction/classification validation before commit.
- Read API with stable cursors for authorized event consumers.

## Acceptance criteria

- [ ] Replaying an identical batch is a no-op with the same response.
- [ ] Conflicting reuse of an idempotency key is rejected.
- [ ] Concurrent batches cannot allocate duplicate canonical sequence numbers.
- [ ] Out-of-order/gapped producer sequences follow T09 exactly.
- [ ] One producer cannot write another tenant, execution, or session.
- [ ] AgentDb stores canonical events, not raw vendor schemas.
- [ ] PostgreSQL and pg-boss internals remain private.
- [ ] Migration upgrade, repeat, checksum-tamper, rollback, and RLS tests pass.

## Verification

- Run unit, contract, PostgreSQL, concurrency, authorization, and recovery tests.
- Prove transaction rollback leaves no partial batch.
- Record exact migrations, OpenAPI revision, commands, and results in
  `evidence/T10.md`.

## Hard stops

- Do not add SDK or hook-adapter implementation.
- Do not expose direct SQL access to producers.
