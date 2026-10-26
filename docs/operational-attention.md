# Operational attention and notification authority

This change is executable code and API/deployment configuration, not prompt changes.
The observer derives failures from canonical records; callers cannot supply an
incident, recipient, reason, or message body. Migrations 210–214 add this behavior
without changing the existing worker claim schema or financial retry policy.
No principal, grant, provider registration, credential, or live service is
provisioned by these migrations.

## Scope and credentials

Provision a dedicated tenant service principal with active ordinary membership,
not tenant-admin membership. Give it `operational.attention.observe` and
`operational.attention.read` grants whose `scope` is exactly:

```json
{
  "namespace": "invoice-route",
  "installationId": "<installation UUID>",
  "sourceId": "<registered mailbox source UUID>",
  "configurationSha256": "<64 lowercase hex characters>",
  "scanGeneration": 1
}
```

The grant and request identities must match, and the source and installation must
belong to the authenticated tenant. Grant `notification.send` separately with
`{"provider":"microsoft-teams","credentialAccount":"<fixed account alias>",
"operation":"notification.send"}`. Do **not** grant `action.execute`,
`action.approve`, financial run access, or discovery write authority. Configure the
provider operation with status lookup, non-idempotent sending, and no approval;
register its fixed provider-account resource through the existing deployment
configuration. Notification grants are checked at action preparation and again
when the provider obtains dispatch authority. Revocation does not turn the
principal into an unrestricted artifact reader.

## Canonical observation and bounded replay

`POST /v1/operational-attention/observe` takes the scope above, optionally
`scanStaleSeconds` (default 1800) and `processingStaleSeconds` (default 3600), and
requires an `Idempotency-Key`. Thresholds are bounded to 60–604800 seconds.
The scan threshold is at least three configured source poll intervals.
The command returns `routeKey`, `observedRecords`, `transitionsCreated`, and
`through` (a decimal event-stream position).

The observation serializes concurrent observers for that route and appends only
changed failure/recovery transitions to the existing immutable `core.events`
history. There is no second incident ledger or notification outbox. The source
comment is: “Canonical incident transitions live in the existing immutable event
history.” No change produces no extra event. Initial healthy records produce no
recovery. A continuing incident retains its anchor; recovery refers to that same
anchor, and a later recurrence starts a new incident. Poll timestamps are never
notification identities. Observations exceeding 20,000 records fail explicitly
rather than silently truncating the route.

`POST /v1/operational-attention/query` is read-only. Supply the same scope and
optional `after` (default `"0"`), `through`, and `limit` (1–100, default 100).
The response contains `routeKey`, `through`, `items`, and `nextAfter` (null at the
end). Keep `through` fixed while following `nextAfter`; later events cannot shift
a page already being replayed. Only this authorized route's transition events
are returned, not the tenant timeline.

Each item includes `eventId`, `position`, `recordKey`, `kind`, `incidentAnchor`,
`transitionVersion`, `transitionAt`, `transitionKind`, `reasonCode`, safe facts,
and an immutable `source` object matching `teams.notification.source.v1`.
Its fields are `tenant_id`, `source_namespace`, `source_version`,
`incident_anchor`, `record_reference`, `transition_kind`, `reason_code`, and
`observed_at`; the schema field identifies the version. The timestamp is stored
with the event and stays identical across retries. The source contains no email
body, PDF text, bank detail, credential, or provider exception.

The observer checks admitted review/stalled processing, terminal or stale awaited
actions, failed or missing unacknowledged attachment jobs, current-generation
intake reviews/fetch failures, configuration-matching source reviews, scan
freshness, source activity, and installation status. Fresh normal awaited actions
and retries stay quiet. Admission receipts and changed triage decisions resolve
intake holds. A disappeared record alone never proves recovery. A recovery means
an operational hold cleared; it does not establish that an invoice was booked or
matched. Machine/container outages require independently collected liveness;
AgentDB unavailability cannot be recorded while AgentDB itself is unavailable.

## Artifact and action replay

`POST /v1/notification-artifacts/lookup` with `{ "sha256": "<digest>" } returns
`{ "artifact": <commitment or null> }` for the principal's own finalized JSON only.
Use lookup first. When absent, allocate a fresh bounded JSON upload using the
existing artifact API, PUT the bytes, then finalize it. Use a unique allocation
attempt key and stable keys within that attempt. Finalization's existing hash
lock/deduplication preserves one artifact identity for concurrent uploads by the
same principal. Lookup recovers that identity after a lost response or restart;
a never-finalized expired allocation can be abandoned without blocking delivery.
Do not retry PUT against an already finalized upload or interpret an arbitrary
validation error as missing content.

Prepare the Teams source artifact and manifest, then use existing `POST /v1/actions`
with `operation=notification.send`, the exact configured provider/account, the
manifest commitment, and exactly one source attachment. Existing action receipts,
queue dispatch, authority consumption, and reconciliation remain authoritative.
Repeat preparation with the exact same immutable body/key to recover its action.
`GET /v1/actions/{actionId}` exposes the preparer's permitted notification action.
Notification principals cannot access other principals' artifacts/actions, attach
invoice artifacts, author discovery checkpoints, or prepare financial actions.
Their uploads are JSON with a required hash and at most 65,536 bytes.

The integration must surface notification action failure/review states and its
own freshness; it must not recursively create notifications for failed sends.
Replay the canonical transition feed after restart and use deterministic action
keys. No local sent-message file is authoritative.

## Verification

Focused tests exercise the real isolated PostgreSQL/API stack: concurrent
observation deduplication, bounded immutable history, stable failure/recovery
anchors, pre-admission review resolution, fresh/failed awaited actions,
route/tenant isolation, forged-evidence rejection, notification-only operation
scope, own-artifact replay/deduplication, and dispatch-grant revocation.

Notification preparation verifies that its sole source attachment's stored SHA256 equals the RFC8785 canonical source of a real `operational.attention.transition` event under an active exact `operational.attention.read` route grant. The provider authority path repeats this check on context/read/consume, so a revoked route grant prevents dispatch. Self-authored source JSON cannot create a notification even if it imitates a valid event identifier. `notification_source_allowed` is the shared database predicate; no additional provider HTTP lookup or service credential is needed.

Queries may include `credentialAccount` to select the delivery worklist. This requires the exact caller's `notification.send` grant for `microsoft-teams` and that account. Only a succeeded action owned by that caller, matching that provider/account/operation and the canonical source commitment, removes a transition from this worklist. Failed, pending and uncertain actions remain visible; omitting the account returns the historical audit view. The event-position `through` boundary remains fixed across pages; delivery success may remove work while paging and new events appear on the next cycle. No local notification ledger or separate outbox is introduced.

Observation excludes settled healthy history while retaining current attention candidates and previously failed records whose recovery still needs recording. `observedRecords` and the20,000 bound therefore count alert/recovery candidates rather than lifetime processed mail. No successful bookkeeping conclusion is inferred from a recovery notification.

Migration215 preserves the provider evidence SHA256 when allocating its JSON upload: `cmd_allocate_artifact_upload` receives `p_sha256` rather than a missing digest. The provider must still hold current dispatch authority; notification size/ownership restrictions remain in force. The HTTP regression writes evidence, repeats the same receipt without creating a new artifact, and reads the exact verified content using the dedicated notification principal.

## Business context and verified booking notifications (v2)

Migrations216–219 add code and API behavior; no prompt changes. Set
`sourceSchemaVersion: 2` on observation to opt in. The first v2 observation saves
an immutable `operational.attention.v2_started` event with the route's audit-stream
position. Ordinary observation emits booked notifications only for later verified
booking events. It does not replay historical successful invoices. Existing v1
source bytes and already delivered failure/recovery events remain unchanged.

New source evidence uses `teams.notification.source.v2` and adds `context`, a bounded
snapshot. Optional sections are `processing` (ID/version/state/reason), `invoice`
(ID/version/supplier/number/date/gross amount/currency), `source` (message/thread,
mailbox/subject/received time and verified PDF artifact/hash), `checkpoint`
(key/version), `booking` (action/applied evidence, voucher/transaction, amount,
currency/verification time), and `reason` (code/finite human explanation).
Unknown fields are omitted. Before extraction, supplier and invoice amounts are
not guessed. No email body, bank account details, arbitrary URL, or provider error
is copied. Invoice and booking amounts remain separate because their currencies
may differ. All business metadata stays tied to the authenticated route and primary
source intake. Hash commitments bind the complete immutable snapshot.

A `booked` transition with reason `booked_verified` requires
`invoice.booking_verified`, the unique immutable `invoice_matches` row, the exact
succeeded assignment, a succeeded/applied provider attempt and its committed
receipt. A completed processing state or recovery is insufficient. Booking
verification inserts its proof and event in one transaction; therefore a valid
older event cannot become eligible after the observation cursor advances. Up to
1000 new bookings are projected per observation; subsequent observations continue
from canonical emitted positions. Concurrent observation and replay are deduplicated
by route and originating booking event.

For an explicitly requested historical proof, v2 observation accepts one
`bookingEventId`. This is an exact selector, not caller-supplied booking evidence.
The same source/route/proof checks apply, and an already emitted event creates
nothing. Missing or mismatched proof returns not_found. Ordinary polling must omit
this selector; it cannot trigger an implicit historical flood.

This API does not approve financial actions or modify invoice fields. The existing
human decision API requires an already-created worker request and a separately
authorized human principal; generic retry requires run.cancel and expectedVersion.
There is no public browser review UI or arbitrary correction endpoint here. Do not
render submit controls until a verified human identity and a worker-consumed,
version-bound review command are connected. Notification principals retain only
observe/read/send authority.

Migration219 filters processing candidates by their primary source intake before
expansion or the safety bound. Records outside the requested source are omitted;
that omission never synthesizes a recovery or rewrites earlier transitions.

## Recovering a notification that was never dispatched

Migration226 changes code only; it changes no prompts or HTTP request fields.
An existing tenant administrator may call
`POST /v1/actions/{actionId}/request-reconciliation` with the held action's
`expectedVersion`. For Microsoft Teams `notification.send` only, a
`queue_defer_exhausted` hold can return the same action to `retry_authorized`
when its previous bound dispatch job is completed and exhausted, and there are
zero provider attempts of either kind. The command rechecks current source/send
authority, approval-free operation, unchanged finalized input, and absence of
runnable jobs, resource ownership or evidence. It records
`authorized_never_dispatched_notification` and queues ordinary dispatch atomically.
Replay returns the original receipt and creates no additional job.

Any previous dispatch or status attempt, any financial provider, and other review
origins retain the existing reconciliation path. Missing retained queue proof,
revoked authority, busy/quarantined resources or pending work fail closed. A
missing Teams message is never sufficient proof that a previous send did not occur.
