# Durable content processing

Processing identity is `(tenant, namespace, contentSha256)`. The namespace includes
the host's account boundary. `configurationSha256`, installation, retry limit and
retry delay are immutable. Admission validates finalized source attachments, accepts
an immutable intake receipt, and creates one canonical fresh run atomically.
Every duplicate receipt links to that identity without creating another run.

## Operations

- `admitProcessingIntake`: defaults to three processing attempts and a 60 second delay.
- `lookupCaseIntake`: retrieves the original receipt commitments before a crash replay.
- `lookupProcessingItem` / `getProcessingItem`: current shared state, or 404 if absent.
- `settleProcessingAttempt`: an active, fenced worker records `completed`, `retry`,
  `review_required`, or `paused`, with finalized evidence from that same attempt.
- `requeueProcessingItem`: explicit host recovery of paused/review items using their
  current version and a reason. Review resets the budget; pause preserves it.
- `putDiscoveryCheckpoint` / `lookupDiscoveryCheckpoint`: tenant/account keyed JSON
  state with compare-and-set versioning. Version zero creates; conflicts return 409.
- `importProcessingItem`: tenant administrator only; imports completed/review state
  plus finalized source, receipt and result evidence before live admissions.

The optional `claim.processing` field identifies managed work. Claiming charges one
attempt; claim replay does not charge again. A pause refunds that charge. Retry and
lease expiry share the same budget and database-enforced eligibility time. Each
retry receives a new dispatch/generation. A fully committed model response is
retained when its checkpoint, charged call, and exact output artifact belong to
the same work and no action or uncertain later dispatch is present. Worker
outcomes atomically settle the attempt and update processing/run/work state.
Ordinary completion, failure, parking, cancellation and direct receipt triage
cannot bypass managed processing state.

Imported history requires a stable `legacyId`; changed import evidence fails closed.
Imports create terminal work inside one transaction, so no worker can claim it.
Imports preserve evidence; they do not assert or recreate provider side effects.
Cutover must reconcile those effects before enabling new admissions.

`sourceArtifactId` must match a finalized attachment and `contentSha256`. AgentDb
preserves the exact envelope and attachment commitments. The processor validates
the domain-specific envelope contents against those commitments before acting.
Discovery checkpoint JSON is limited to 65536 UTF-8 bytes; secrets must remain in
the host credential store.

PostgreSQL coverage: concurrent receipts/content deduplication, tenant isolation,
config conflicts, immutable links, direct-settlement rejection, result-evidence
fencing, delayed retries, exhaustion, pause/refund, versioned requeue, lease expiry,
checkpoint creation races, and terminal import scheduling.

## Human decisions

A current managed processing attempt may request a D11 human decision and park
with a v2 checkpoint. Parking pauses the processing item and refunds that
attempt. Approval creates one distinct successor work item and dispatch, then
rebinds the same processing ID, source, configuration, intake and run to the
successor before it can be claimed. The successor claim carries the processing
identity and checkpoint resume context; its outcome settles the original
processing item. An unresolved decision blocks worker processing outcome and
tenant requeue, including an approval received before park. Rejection or expiry
moves the paused item to `review_required` without a successor, and requeue
remains denied. Managed run cancellation still returns 409 and leaves the
processing and decision state unchanged.

Pg-boss retry of a claimed managed attempt requires the replacement worker to
reassert the same decision with a fresh request key and current v2 checkpoint
before parking. The original request and decision receipt remain stable.
Coordinator lease recovery excludes queue-backed attempts; its separate
successor-dispatch branch is defensive for future routing and has no current
managed processing acceptance path.

## Access, recovery, and action waits

Processing reads and linked receipt lookup require the existing run.read grant.
Requeue requires run.cancel; duplicate admission must also hold run.read on the
canonical work. Imports require an active tenant administrator membership.
Requeue and import append attributed immutable events with actor, previous/current
state, version, attempt budget, reason and evidence. Idempotent replay adds no event.

Managed claims carry configurationSha256 and sourceArtifactId alongside the content
identity. A paused awaiting_action outcome must provide awaitedActionId bound to the
same work. Only that terminal action can resume the item. A review_required outcome
with reason action_reconciliation_required likewise names its awaited action; it
resumes automatically only after that action succeeds. These waits refund the
processing attempt. Both terminal completion and settlement check the wait, including
completion before the pause transaction. Automatic recovery records
processing.action_resumed and preserves the canonical run/work identity.

## Committed model retries

Model call IDs belong to original work and a semantic model slot, not to a queue
attempt. A downstream provider read failure must therefore reuse the saved model
response. Ordinary retry and review requeue retain a verified complete model
checkpoint. They do not reserve, settle, or charge that call again.

The explicit `resume_committed_model` requeue reason accepts a review item with no
awaited action, regardless of the downstream failure reason. It can recover a
checkpoint whose mutable work pin was cleared by an older scheduler, including a
later attempt that only prepared the identical request. Selection checks every
model slot, same work/root/execution/attempt bindings, the charged call commitment,
and the exact finalized response artifact. Changed requests, later dispatch
intent, unrepresented calls, nonempty action/wait/other continuation state, and
actions anywhere in the original work lineage are rejected. Missing responses
and unfinished model calls still require their separate reconciliation path.

Migration 206 changes SQL behavior without changing the schema-194 wire contract.
It neither edits checkpoints or model spend history nor creates new tables.

## Queue retry response

The queue-backed `processing.outcome` retry route returns the canonical
`ProcessingItemResource`, including the final `review_required` state when the
pg-boss retry budget is exhausted. Migration 207 adds a narrow queue-authorized
wrapper around the existing failure transition and returns that processing row
in the same transaction. Generic worker failure keeps its existing response.
The public wire schema remains 194, and the mutation receipt stores the exact
canonical response so retrying the same request is idempotent.

Before this fix the database transition could commit successfully while the
route returned the generic `{attemptId, outcome}` worker-failure response.
Generated clients rejected that response as a missing processing resource and
reported reconciliation required. Deploy both migration 207 and the queue API
adapter; applying the SQL alone does not change the HTTP route. Historical
receipts are preserved and are not rewritten.
