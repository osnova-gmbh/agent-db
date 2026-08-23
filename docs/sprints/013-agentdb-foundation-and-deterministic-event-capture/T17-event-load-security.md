# T17 — Prove event load, backpressure, redaction, and recovery

**Status:** Blocked
**Type:** Release gate
**Effort:** L
**Repository:** Cross-repository verification worktree
**Dependencies:** T16

## Goal

Prove the event path remains durable, bounded, secure, and recoverable for long
coding-agent sessions with tens of thousands of events.

## Acceptance criteria

- [ ] A 50,000-event session uploads in bounded batches with stable memory/disk
      use and no per-event HTTP request.
- [ ] Concurrent sessions preserve per-session ordering and tenant isolation.
- [ ] AgentDb outage, 429, 5xx, timeout, bridge crash, runtime crash, and restart
      recover without silent loss or duplicate canonical events.
- [ ] Disk/outbox limits trigger the specified backpressure/fidelity behavior.
- [ ] Credentials, environment secrets, raw authorization headers, and known
      secret fixtures never appear in event payloads, logs, errors, or artifacts.
- [ ] Oversized tool/model output becomes a governed artifact reference.
- [ ] Retention and deletion rules preserve required audit evidence.
- [ ] Throughput, batch size, latency, storage, and failure metrics are recorded.

## Verification

- Run load, fault-injection, redaction, authorization, cross-tenant, and recovery
  suites against a fresh AgentDb stack.
- Independently review the bridge, SDK/runtime transport, AgentDb ingestion, and
  evidence.
- Record exact commits, configuration, measurements, and results in
  `evidence/T17.md`.

## Done when

The event path can be enabled for governed production sessions without relying
on LLM behavior or claiming unsupported fidelity.
