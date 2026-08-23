# T12 — Add a full-fidelity native event producer to Cogit SDK

**Status:** Blocked
**Type:** Execution
**Effort:** L
**Repository:** `cogit-agent-sdk`
**Dependencies:** T11

## Goal

Emit canonical events deterministically from the controlled SDK loop. The model
must never be prompted or trusted to log its own activity.

## Deliver

- Producer interface invoked by SDK lifecycle/model/tool/step/retry/deadline and
  terminal paths.
- Canonical T09 envelope mapping using the generated Python models.
- Stable session/turn/tool-call/correlation/causation IDs and monotonic producer
  sequence.
- Bounded/redacted summaries; large content represented as artifacts.
- Non-blocking recorder contract with explicit backpressure/failure policy.
- No HTTP credentials or transport ownership inside the loop recorder.

## Acceptance criteria

- [ ] Every documented SDK loop transition emits exactly the required event.
- [ ] Parallel tool calls remain deterministically attributable and ordered.
- [ ] Failure, cancellation, timeout, approval, retry, and provider errors emit
      terminally consistent events.
- [ ] Recorder re-entry and recursive emission are rejected.
- [ ] Event production does not depend on model output or agent instructions.
- [ ] Existing SDK behavior is unchanged when no producer is configured.
- [ ] Secrets/raw exception text are redacted.

## Verification

- Add golden event-stream tests for success, failure, cancellation, retry,
  parallel tools, and deadline expiry.
- Run the full SDK suite and independent review.
- Record commit, commands, event fixture hashes, and results in
  `evidence/T12.md`.

## Hard stop

- Do not write PostgreSQL or call AgentDb directly from tool implementations.
