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
