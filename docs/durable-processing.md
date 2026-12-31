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
retry receives a new dispatch/generation with no checkpoint resume data. Worker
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

## Connection loss and lease recovery

A severed PostgreSQL connection (backend termination, SQLSTATE class 08, socket reset,
or a driver "connection terminated" error) answers `database_response_timeout` (504,
not retryable as-is): a statement before COMMIT was rolled back, but a lost COMMIT
acknowledgement leaves the outcome unknown, so the caller replays the same idempotency
key. The connection is discarded, and every checked-out client carries an error listener
so the loss never crashes the API or coordinator process. A repeated fail settlement,
like complete, park and processing outcomes, returns its committed receipt.

The expired-lease sweep skips, and retries on its next pass, an attempt whose claimed
queue row another transaction briefly holds; the lapsed lease already fences the worker.

PostgreSQL chaos coverage (`tests/workspace/run-durability-chaos.postgres.test.ts`):
racing admissions and claims, lease takeover with a fenced zombie worker, a busy lease
sweep, lost fail and completion responses across API restarts, run cancellation without
zombie commits, `pg_terminate_backend` during a step and during an admission burst, a
TCP proxy cut inside a transaction and after a COMMIT the client never saw, the LISTEN
revocation flush on a cut, a PostgreSQL restart with a live lease, and lease recovery by
a restarted coordinator.
