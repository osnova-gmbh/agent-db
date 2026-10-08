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
   If pg-boss expires the delivery first, the replacement worker must use a
   fresh HTTP idempotency key to reassert the **same** operation, payload digest,
   named decider, and deadline through the request endpoint under its new
   attempt token and generation. It must create a current v2 checkpoint and
   park that replacement attempt. The original request ID and any approval
   receipt remain unchanged. Parking or succeeding on the replacement attempt
   before reassertion is denied; the expired attempt cannot reassert.
3. The named decider calls `POST /v1/human-decisions/{requestId}/decide` with
   `decision` (`approve` or `reject`), the exact `operationId` and
   `payloadSha256`, and the response's `agentVersionId` and
   `packagePinsSha256`. A tenant membership and the `human.decide` capability
   are both required. Retry with the same idempotency key after a lost response.
4. `POST /v1/human-decisions/{requestId}/wake` is safe to repeat. It is also a
   recovery hook if a gateway or worker is replaced. The named decider with
   current authority may call it while the request is active or approved. Once
   an **undecided** request passes `expiresAt`, an active tenant administrator
   may call it to close the decision without the decider. This is an explicit
   recovery call; no automatic expiry timer is installed. The administrator
   cannot continue an already approved request.

The decision may arrive before or after park or replacement delivery. AgentDb
records an immutable receipt, then uses one locked database transaction to
satisfy the decision wait, resolve attention, and create at most one
deterministic successor dispatch.
The queue publication outbox carries that successor. The successor claim
contains the parked attempt's v2 checkpoint and prior execution identity. Rejection,
expiry, changed payload/decider/version/pins, wrong principal, and terminal
parent fail closed. The original attempt requires its original request key;
each replacement attempt uses a fresh HTTP key. A duplicate decision or wake
cannot mint another successor. Rejection or expiry closes the owned wait and
attention, fails the run and task, and reopens a waiting case when no mandatory
wait remains. Run cancellation closes the owned wait and attention whether it
arrives before or after park. At the original D11 handoff (schema 000189),
human-decision requests for processing items were rejected. Schema 000194 adds
the managed processing transition described in `docs/durable-processing.md`;
managed run cancellation remains fenced with 409.
If the approval is durable but another mandatory wait still holds the parked
work, `/wake` returns `approved` with no successor. Runtime must call `/wake`
again after that other wait resolves; only then can AgentDb create the
successor.

The human-decision successor uses the checkpoint as its resume context; this
path does not compile a separate case context snapshot during worker parking.
The next claim must verify the checkpoint's run/task parent, generation, and
package pins before executing any effect.
