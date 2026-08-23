# T11 — Generate Python and TypeScript AgentDb clients

**Status:** Blocked
**Type:** Contract integration
**Effort:** M
**Repository:** `agent-db`
**Dependencies:** T10

## Goal

Generate typed Python and TypeScript clients from the single AgentDb OpenAPI
source so producers never hand-code incompatible HTTP payloads.

## Deliver

- Reproducible Python and TypeScript client generation.
- Typed event envelope, batch request/response, cursor, error, and capability
  models.
- Authentication, timeout, retry, idempotency, and user-agent configuration.
- Breaking-change and generated-diff CI gates.
- Clean consumer fixtures for `cogit-agent-sdk`, `cogit-runtime`, and the hook
  bridge.

## Acceptance criteria

- [ ] One OpenAPI source generates both clients with no manual model forks.
- [ ] Generated clients preserve 64-bit sequence values and timestamps safely.
- [ ] Retry behavior never invents a new idempotency key.
- [ ] Client exceptions redact credentials and bounded payloads.
- [ ] Python fixture posts and reads an event batch successfully.
- [ ] TypeScript fixture posts and reads the same event batch successfully.
- [ ] Additive and breaking-change CI tests pass.

## Verification

- Generate from a clean clone twice and prove no diff.
- Run generated-client contract tests against AgentDb.
- Record generator versions, hashes, commands, and results in `evidence/T11.md`.
