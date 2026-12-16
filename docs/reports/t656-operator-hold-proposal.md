# Proposed scoped operator-hold contract for T656

**Design only. Not approved authority, SQL, a migration or a usable endpoint.**
This is a concrete narrow candidate, not a proof of minimum implementation cost,
correctness or transactional safety. No independent review is claimed.
The user must approve these new powers before implementation under this contract.
No existing `run.cancel`, worker membership or accounting permission implies them.
The current absence of this authority is the blocked-contract fallback, not an
invitation to grant it through a worker selector.

## Authority and commands

Proposed capabilities: `work.operator_hold.place` and
`work.operator_hold.release`, separately assignable. A matching active
`core.capability_grants` row must have the authenticated tenant/principal,
the exact capability and scope
`{"installationId":"<uuid>","workItemId":"<uuid>"}`. Require exactly those
scope keys, no wildcard, tenant-wide or pool-wide substitution. The actor is
derived from request context; active tenant and membership are rechecked.
The current supported grant validator rejects this scope: migration 215 permits
installationId only for settings capabilities and as the sole scope key; the
219 wrapper delegates non-message scopes to it. A future contract change must
add a branch for exactly these two hold capabilities and this exact two-key
scope, validating same-tenant installation/work linkage and active resources.
Preserve all other scope validation and existing admin issuance/revocation;
never insert grants directly. See [source validation](t656-hold-contract-validation.md).

Neither permission grants execution, financial approval or permission to edit
another grant. No automatic/default grants or new worker database privileges.

Proposed HTTP commands (tenant client only, strict bodies and Idempotency-Key):

| Command                                                                                                         | Required body fields                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /v1/processing-items/{processingId}/operator-holds` (`processing.operator_hold.place`)                    | `installationId`, `workItemId`, `dispatchId`, `expectedProcessingVersion`, `expectedWorkVersion`, `expectedDispatchGeneration`, `authorityGrantId`, `expectedAuthorityGrantVersion`, `reasonCode` |
| `POST /v1/processing-items/{processingId}/operator-holds/{holdId}/release` (`processing.operator_hold.release`) | Same fields plus `expectedHoldVersion`                                                                                                                                                            |

IDs are UUIDs; versions/generations are positive integers; reasonCode is 1-128
characters. Reject extra keys including caller tenant/principal, queue, priority,
policy decision, skip list or caller-chosen successor. Resolve tenant, run,
installation/version/deployment/pool and queue from canonical rows, then compare
the submitted installation/work/dispatch selectors. Tenant is never caller-set.
Return `{holdId, state, holdVersion, processingId, processingVersion, workItemId,
workVersion, dispatchId, dispatchGeneration}`; release returns its successor
`dispatchId` and generation. Unknown/inaccessible targets must not leak existence.
Use existing error vocabulary: permission_denied, validation_failed,
version_conflict, invalid_transition, stale_attempt and policy_denied as applicable.

Authorize before idempotent replay. Lock the exact authority grant `FOR SHARE`,
check nonrevocation and version, holding that lock until commit so revocation
serializes. Also lock/revalidate active principal, membership and canonical
installation/work status in a globally reviewed order; status reads alone do
not fence concurrent revocation or deactivation. Use existing per-tenant/principal/command idempotency with canonical
request hash over every field and target; same key/different hash conflicts,
same authorized committed request replays its exact receipt. Stale versions on
a fresh request conflict. A lost commit response requires exact-key replay or
reconciliation, never a new-key financial retry.

## Canonical rows

Proposed table `core.work_operator_holds` (tenant RLS, owner-only writes):

- `tenant_id`, `hold_id` (composite primary key), `installation_id`, `processing_id`,
  `work_item_id`, `held_dispatch_id`, `held_dispatch_generation`;
- `state` (`active`/`released`), `version` (positive bigint, starts at 1),
  `reason_code`, `placed_by`, `placed_at`, nullable `released_by`, `released_at`,
  `release_reason_code`, `successor_dispatch_id`;
- tenant-composite foreign keys to installation, processing, work, held dispatch
  and successor dispatch (the successor FK is DEFERRABLE INITIALLY DEFERRED);
  FK to actor principals; unique active
  `(tenant_id,work_item_id)` via partial index;
- check release fields/successor are all absent while active and all present
  when released; placement identity and held-dispatch fields never rewritten.

This row is a mutable projection. Immutable history is in attributed
`processing.operator_hold.placed` and `.released` events, appended through the
existing event machinery, containing authority grant ID/version, reason,
previous/current hold/work/processing snapshots, old/new dispatch IDs and
request/correlation identity. Never update/delete earlier events, attempts,
actions, provider evidence or checkpoints. Existing processing/work read responses
must expose the active hold as a separate optional resource, not mislabel it as
an accounting decision or reuse `paused` to bypass decision continuation.

## Lock/fence protocol and exact transitions

Use the existing API transactional queue owner and `withQueueTransaction`,
including request context and `queue_require_recovery_active()`. The wrapper
must explicitly set a fresh transaction-local queue_transaction_nonce before
creating a successor; withQueueTransaction alone does not set it. No second
claimant or new executor. Proposed SQL entry points are owner-defined
`core.cmd_place_processing_operator_hold(jsonb,text,bytea)` and
`core.cmd_release_processing_operator_hold(jsonb,text,bytea)`, with execution
limited to the existing queue API role and no direct table grants. The queue
wrapper and SQL owner helpers perform planning/finalization in the same
transaction; queue cancellation/send/bind failure rolls everything back.

1. Add a transaction advisory gate keyed by the immutable pool ID, e.g.
   `hashtextextended('operator-hold:pool:' || pool_id::text,0)`. Place/release use
   an exclusive gate; ordinary claims and dispatch producers/mutators use a
   shared gate. Acquire it **before** pg-boss fetch or canonical mutable-row
   locks; derive the route read-only first and revalidate it after acquisition.
   For the new commands take authority grant lock, pool gate, then processing,
   work, dispatch and hold locks, in that order. Existing claim internals may
   retain their downstream row order after taking the shared pool gate. Acquire later conflicting locks with NOWAIT and
   map failure to retryable version_conflict; do not introduce a blocking
   inversion against existing attempt/run locks. Every affected public SQL/API
   entry point needs this protocol, not just the new HTTP route.
2. Place applies only to queued/retry processing whose work is ready/queued,
   with matching versions and current dispatch generation, no current attempt,
   no active work attempt and no active pg-boss delivery. Lock/check the bound
   transport metadata with NOWAIT using the trusted queue owner's bounded
   reads (as existing cancellation planning does). An active delivery, even
   without a semantic attempt, conflicts; it must not be stolen or cancelled.
   Historical inactive attempts remain untouched. Existing managed-decision
   blockers remain blockers. Missing/inconsistent transport binding requires
   reconciliation, not a bypass.
3. For an existing created/retry job call only
   `ApiTransactionalQueuePort.cancel(queueName, pgbossJobId, db)` and require
   exactly one affected job. For a genuinely unbound pending dispatch there is
   no job to cancel. Revalidate under locks; terminal/inconsistent jobs conflict.
   The public cancel API also accepts active nonterminal jobs; its affected count
   alone is not the no-active-delivery fence. The preceding locked state checks
   and acquisition gate are mandatory. Never directly UPDATE/DELETE/INSERT vendor job rows. Do not call runs.cancel
   or its finalizer; they change business lifecycle.
4. In that transaction insert the active hold, mark only the old canonical
   dispatch obsolete, increment work/processing versions and append the event
   and idempotent receipt. Preserve business state, counters, configuration,
   source, route, checkpoint/prior-execution pins and all action history. No
   attempt is created; no work generation change is needed at placement.
   Obsolete dispatch publication is suppressed, not rewritten as successful
   invoice processing. Keep outbox/audit history; do not forge delivery evidence.
5. Release requires its separate authority, matching active hold version,
   matching work/processing versions, held dispatch and generation, same
   immutable installation/route, no active attempt/delivery and ordinary
   current policy/managed-decision gates. If any prior action exists in the
   retained work lineage, fail `invalid_transition` with reconciliation required;
   this narrow release contract supplies no override, even for known effects.
   Exhausted budgets or terminal/cancelled parents also reject release. Approval
   and action reconciliation must use existing paths, not a new invoice policy.
6. Under those locks, allocate the successor UUID and update the hold to released
   with its complete release fields and successor UUID **before** inserting the
   successor. The deferred successor FK must be satisfied before commit. No
   concurrent transaction can observe an unheld window: the exclusive pool gate
   and row locks survive commit, and a rollback restores the active hold.
   Release creates exactly one normal successor dispatch, with server-generated
   ID/job identity, same work/business identity and immutable route/queue,
   generation = held generation + 1 and `supersedes_dispatch_id` = old ID.
   Increment work generation once and work/processing versions; rebind processing
   to the successor; preserve attempts/retry budget and checkpoint pins. Eligibility
   is no earlier than the original eligible_at and release time. Use ordinary
   priority calculation, retry limits and payload contract; no priority boost.
   Do not reuse processing.requeue's counter/pin-reset behavior for this transition.
   Use the existing transaction nonce, `queue_transaction_targets`, supported
   queue send and `queue_bind_transaction_job` before commit; retain the deferred
   bound-job constraint. No second booking execution path is added.
7. The release update increments hold version once and records actor/time/reason
   and successor. Append event and receipt atomically with binding. Concurrent release either
   replays the same key or conflicts. A late old delivery fails the existing
   obsolete-dispatch/generation/token checks; release never revives its token.

Add a canonical BEFORE INSERT dispatch trigger that rejects any work with an
active operator hold; no user-settable GUC or generic bypass flag. Release uses
the atomic state transition above so its successor satisfies that guard. Also
reject publication/binding of held work under the shared gate and locked hold
check, and reject acquisition even if a stale transport job remains. These
SQL guards supplement the queue gate rather than trusting every caller to
remember a TypeScript check. Keep old unguarded SQL aliases private.

Required enforcement sites: claim/replay and `queue_claim_delivery` before
semantic acquisition; admission and `queue_admission_target`; transaction targets
and binding; legacy outbox publication; processing requeue/schedule; retry and
replacement dispatch (`cmd_replace_dispatch`), decision/checkpoint continuation,
expiry/redrive/reconciliation, and cancellation/retention paths that mutate the
same work. Active holds suppress new dispatch creation and bind/publication for
that work; only authorized release can create its successor. Preserve existing
recovery freeze, tenant/installation checks, attempt/lease fencing and immutable
routing. Worker heartbeat/settlement cannot turn a held/obsolete delivery into
new authority. All prior unguarded function aliases must remain private.

This pool gate serializes hold transitions with queue acquisition; it is not a
worker-selectable skip or permission to start a second worker. After both holds
commit, a separately authorized resident operation may run the ordinary pinned
worker for one poll after establishing no other live claimant. The later invoice
still needs its existing approval, committed-action and provider checks.

## Required acceptance before any implementation is usable

Contract/parser and PostgreSQL tests must cover exact grant scope/revocation,
no authority from run.cancel or worker membership, stale versions/ID swaps,
same-key replay/different-hash conflict, tenant/installation isolation, active
job without attempt, old-token rejection, claim-versus-place, producer-versus-
place and release-versus-release races, queued publication/requeue/continuation
while held, failed cancellation/send/bind rollback, unchanged counters/pins,
prior-action and unresolved-decision rejection, no duplicate successor/audit
mutation, and normal-worker ordering with no worker selector. Add the real
three-job pg-boss case with equal readiness/priority, proving held jobs remain
unacquired and only the eligible job reaches the existing execution path.

No such acceptance is claimed here. The design is intentionally narrow; a new
capability, public contract and its enforcement require business approval and
technical review. Deployments, live grants, live recovery and accounting choices
remain deferred. The allowed fallback is complete without this implementation.
