# T14 — Build the vendor-neutral durable hook bridge

**Status:** Blocked
**Type:** Execution
**Effort:** L
**Repository:** New standalone `agent-event-bridge` repository
**Dependencies:** T11

## Goal

Provide one deterministic executable that coding-agent hooks call. The bridge
normalizes vendor JSON, appends it to a durable local outbox, and uploads
batches to AgentDb without asking the LLM to log anything.

## Deliver

- Cross-platform command accepting hook JSON on stdin.
- Vendor-adapter interface separated from canonical envelope/output transport.
- Atomic local append with fsync-equivalent durability and process-safe locking.
- Persistent uploader/daemon for batching, idempotent retry, drain, and recovery.
- Health/preflight command used by managed hook installation.
- Configuration for AgentDb URL, scoped token source, outbox bounds, and
  redaction policy.

## Acceptance criteria

- [ ] Hook invocation performs no network request on its critical path.
- [ ] A successful hook exit means the event is durably staged locally.
- [ ] Failed staging returns the vendor-specific blocking/failure result required
      by T09.
- [ ] Crash/restart preserves staged events and producer sequence.
- [ ] Concurrent hooks cannot corrupt or reorder one session's outbox.
- [ ] Upload batches use the generated TypeScript or Python client from T11.
- [ ] Secrets and oversized content are redacted or converted to artifact
      references before persistence.

## Verification

- Test parallel processes, disk-full, corrupt tail, crash during append, offline
  AgentDb, retry, duplicate acknowledgement, and clean drain.
- Build clean distributable artifacts for Windows, Linux, and macOS.
- Record packaging decision, commands, hashes, and results in `evidence/T14.md`.

## Hard stops

- Do not put vendor-specific schemas into AgentDb.
- Do not send one HTTP request per hook event.
