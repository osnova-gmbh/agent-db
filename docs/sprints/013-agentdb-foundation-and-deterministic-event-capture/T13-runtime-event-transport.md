# T13 — Integrate AgentDb event transport into Cogit runtime

**Status:** Blocked
**Type:** Execution
**Effort:** L
**Repository:** `cogit-runtime`
**Dependencies:** T11, T12

## Goal

Transport SDK/runtime events to AgentDb with scoped HTTP credentials, durable
batching, idempotent retry, and bounded backpressure while keeping transport
out of the agent/model loop.

## Deliver

- Runtime-owned implementation of the SDK producer/recorder interface.
- Generated Python AgentDb client integration.
- Bounded local outbox with atomic append, batch upload, retry, drain, and
  recovery after process restart.
- Attempt/session fencing and terminal flush policy.
- Readiness/degraded state when AgentDb is unavailable.

## Acceptance criteria

- [ ] One SDK event is durably staged before it is acknowledged to the recorder.
- [ ] Upload is batched; no synchronous HTTP request occurs per event.
- [ ] Duplicate retries produce one canonical AgentDb event.
- [ ] Restart resumes unsent batches without sequence loss.
- [ ] Backpressure is bounded and follows T09 instead of silently dropping.
- [ ] Runtime holds scoped AgentDb HTTP credentials, never PostgreSQL credentials.
- [ ] Cancellation/shutdown drains or explicitly records incomplete fidelity.

## Verification

- Test offline AgentDb, timeout, 429/5xx, partial batch, crash/restart, duplicate
  response, and clean shutdown.
- Run the full runtime suite and an AgentDb integration test.
- Record commits, commands, recovery evidence, and results in `evidence/T13.md`.
