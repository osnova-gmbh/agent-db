# Invoice processing event coverage

The managed invoice processor persists its workflow history in AgentDb PostgreSQL
`core.events`, with immutable object links and hash chained streams. A result artifact
or mutable checkpoint is evidence, not a substitute for a stage event.

## Producers and authority

| Workflow                                           | Durable event producer                                                                       | Evidence retained                                                                                                                                    |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authorized settings update / policy activation     | Settings and policy commands, migrations 148–151                                             | Actor, installation, immutable version IDs and commitments; pinned snapshot and evaluations                                                          |
| Mailbox registration                               | Migration 165 source insert trigger, inside canonical registration command                   | Source UUID and scanner principal UUID; no account address                                                                                           |
| Scan / attachment delivery claim                   | Migration 165 claim insert trigger, inside the existing fenced queue claim                   | Source, job UUID and delivery retry number                                                                                                           |
| Gmail access / search / message / download failure | Queued scanner reserved failure checkpoint, migration 164 trigger                            | Registered source, exact live claimed job/generation, finite connector error code and retryable flag; no successful acknowledgment or cursor advance |
| Scan / attachment settlement                       | Migration 165 result insert trigger                                                          | Safe result codes, counts, checkpoint version and canonical result commitment                                                                        |
| Cursor / start boundary / corrections              | Migration 164 checkpoint trigger                                                             | Deterministic checkpoint UUID, prior/current version, canonical state commitment; corrections count                                                  |
| Classification                                     | Migration 164 `mail-triage:` checkpoint trigger                                              | Outcome, reason code, policy revision, input commitment and checkpoint version                                                                       |
| Attachment acquisition / PDF decoding              | SDK `handle.step` → Runtime `AgentDbRunHandle._record_durable_step` → stage command 163      | Started/completed/failed, hash prefix, page count and decoder classification                                                                         |
| Typed extraction                                   | Same stage recorder, `invoice.interpret`                                                     | Stage status and field count; extracted JSON belongs in the finalized artifact and invoice observation                                               |
| Extraction repair                                  | Invoice `record_extraction_attempt`, called by `BoundedInvoiceInterpreter._log_attempt`      | One event per actual attempt, provider/model identity, sizes, duration and failure code; success remains separate from failed attempts               |
| Evidence validation                                | Stage recorder, `invoice.validate`                                                           | Validation issue count and failure status                                                                                                            |
| Transaction retrieval / ranking                    | Stage recorder, `lexware.retrieve_transactions` / `reconciliation.rank`                      | Candidate count and decimal margin                                                                                                                   |
| Match / unmatched / ambiguous / review hold        | Stage recorder, `outcome.classify`; canonical `processing.outcome` settlement                | Outcome code, margin; authoritative settlement reason, retry budget and result artifact                                                              |
| Result artifact publication                        | Stage recorder, `artifacts.publish`; existing artifact lifecycle events                      | Artifact count and immutable finalized evidence metadata                                                                                             |
| Financial preparation / approval / dispatch        | Existing action lifecycle commands, migrations 57–59 and queue-bound successors              | `action.prepared`, `action.approved`/`action.rejected`, `action.dispatching`; action and evidence links                                              |
| Provider uncertainty / reconciliation / review     | Existing action reconciliation/review commands, migrations 124–134                           | `action.unknown`, `action.reconciliation_required`, `action.review_required`; provider evidence and fenced dispositions                              |
| Verified provider success / booked projection      | Existing `action.succeeded`; invoice projection command requires successful canonical action | Durable successful action plus result/evidence artifacts; a completed stage cannot book an invoice                                                   |
| Retry / recovery / explicit requeue                | Existing worker attempt/queue recovery and processing commands                               | Attempt lifecycle, processing outcome, budget, `processing.requeued`, `processing.action_resumed`, `processing.action_review_required`               |

Stage transport uses `POST /v1/worker/executions/{executionId}/processing-events`.
SDK `emit` also uses this transport with `sdk.<event-type>` and `recorded` status;
the untrusted SDK event payload is not copied. The worker bearer credential and the
separate active attempt token keep their existing authentication boundaries.
The database derives tenant, attempt, run, installation, processing item and
configuration commitment from the authenticated active attempt. The caller supplies
only bounded stage identity, status, metric/code fields and at most eight finalized
artifact commitments already belonging to the work. The immutable identity is
`(tenant, execution, stageKey, stageOrder, status)`; replay with changed evidence or
metrics fails. Transport retries preserve the same body and identity.
Exhausted transport retries and HTTP server errors retain `retryable=True`, so a
temporary mandatory-event outage preserves the processing retry path.

Queued Gmail failures use a separate `mailbox-failure:<kind>:<jobId>:<generation>`
checkpoint. The database validates the exact registered scanner, its durable claim,
live job generation, namespace, and key before appending `mailbox.scan_failed` or
`mailbox.attachment_failed` to that source's timeline. Its payload contains only
source/job IDs, generation, known connector error code, retryable flag, checkpoint
version, and state commitment. Repeating unchanged failure evidence does not create
another checkpoint revision. The original job remains active until the queue's
retry/recovery mechanism handles it; the registered mailbox cursor is untouched.
Failure-record persistence outages propagate as retryable coordination failures.

The invoice composition binds `bind_processing_events(handle, required=True)` around
actual managed processing. This adds extraction attempt events through a run scoped
context without giving model replies any authority to change settings or policies.
Legacy standalone processing may run without this binding; it does not claim durable
stage history.

## Read and retention boundaries

Run/execution timelines keep their existing grants. Discovery events are available
through the existing authorized object and tenant timelines; migration 166 preserves
existing visibility and admits active tenant admins or the existing authorized
scanner to bounded discovery evidence. Another tenant cannot read these objects.

Events never contain email/document bodies, PDF bytes, prompts, model replies,
credentials or free-form exception text. Classification probability distributions and
the full current cursor/correction state remain checkpoint projections. Historical
events commit those complete states by SHA-256 and retain operational outcomes and
versions; they do not preserve copies of the raw checkpoint JSON. Provider details and
invoice values belong in access-controlled finalized artifacts and typed invoice
observations, linked to the run and canonical action.

## Verification

Focused tests cover strict payload rejection, SDK step delivery, redacted failure,
failed then repaired typed extraction, identical response-loss replay, conflicting
identity, stale generation/attempt, unrelated evidence rejection, immutable event
receipts, classification CAS/replay/rollback, mailbox atomic events and tenant/scanner
timeline authorization. Tests use only `invoice-governance-tests` on port 55539, with
a fresh random database per suite. Live provider bookings are not performed by these
tests.

The final focused PostgreSQL event suite passed 7 tests, the Runtime event adapter
suite passed 19, and the queued scanner suite passed 18. The scanner suite covers
list/get/download failures, unchanged cursor, repeated failure evidence, and failed
audit persistence. Independent sibling review checked the new event adapters and
SQL, including the canonical checkpoint tuple hash and live mailbox failure fence.
