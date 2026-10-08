# D11 human-decision handoff for Runtime R09

AgentDb owns the decision receipt, the pending wait and attention record, and the
successor work/queue dispatch. Runtime presents the request to the named human
decider, then calls the decision endpoint; it does not enqueue a second copy of
the work.

## HTTP contract

1. While the worker attempt is current, create a v2 checkpoint and call
   `POST /v1/worker/attempts/{attemptId}/human-decisions` with `generation`,
   `operationId`, `payloadSha256`, `authorizedDeciderId`, and `expiresAt`.
   Use a stable `Idempotency-Key`. The response gives `requestId`, `waitId`,
   `attentionId`, `agentVersionId`, `agentManifestSha256`, `packagePins`, and
   `packagePinsSha256`.
2. Park the same attempt with that v2 checkpoint using
   `POST /v1/worker/attempts/{attemptId}/park`.
3. The named decider calls `POST /v1/human-decisions/{requestId}/decide` with
   `decision` (`approve` or `reject`), the exact `operationId` and
   `payloadSha256`, and the response's `agentVersionId` and
   `packagePinsSha256`. A tenant membership and the `human.decide` capability
   are both required. Retry with the same idempotency key after a lost response.
4. `POST /v1/human-decisions/{requestId}/wake` is safe to repeat. It is also a
   recovery hook if a gateway or worker is replaced. Only the named decider
   with current authority may call it.

The decision may arrive before or after park. AgentDb records an immutable
receipt, then uses one locked database transaction to satisfy the decision wait,
resolve attention, and create at most one deterministic successor dispatch.
The queue publication outbox carries that successor. The successor claim
contains the original v2 checkpoint and prior execution identity. Rejection,
expiry, changed payload/key/version/pins, wrong principal, and terminal parent
fail closed. A duplicate decision or wake cannot mint another successor.

The human-decision successor uses the checkpoint as its resume context; this
path does not compile a separate case context snapshot during worker parking.
The next claim must verify the checkpoint's run/task parent, generation, and
package pins before executing any effect.
