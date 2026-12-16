# Decision 2mtqnnn3: one exact delivery, existing queue owner

Assessed input `9667b5cb83f6fcac09b5592ab86099b041560770`. The user selected
one exact eligible delivery while leaving held jobs unchanged. This resolves
the earlier semantic choice, **not** approval to implement/grant new authority.
This document specifies a conditional sufficient contract surface, not a proved
minimal implementation or deployable protocol. No independent review occurred.

## Comparison and minimum semantic authority

Compared with [persistent holds](t656-operator-hold-proposal.md), this direction
needs no hold placement/release powers, hold projection, successor dispatch,
cancellation of held jobs or suppression across all future dispatch producers.
Held jobs retain their state, priority, readiness, queue and immutable history.
The exceptional acquisition must nevertheless serialize with all acquisition
and target-mutating paths; ordinary workers keep their existing queue ordering.

Propose one capability `work.delivery.recover_once`, consumed only by the trusted
existing queue API owner. A grant must match authenticated tenant/operator and
exact `{installationId,workItemId,dispatchId}` scope; no wildcard/default grants.
Dispatch generation/job identity and all expected versions are bound to an
immutable, expiring, single-use authorization record, not caller worker choice.
The grant authorizes acquisition of one existing delivery, not financial
approval, invoice eligibility decisions, requeue, policy override or grant edits.
Eligibility must be supported by existing canonical decision/approval evidence;
if that evidence cannot establish it, fail closed. No invoice policy is added.

Proposed tenant-only command:
`POST /v1/processing-items/{processingId}/recovery-authorizations`, strict body
`installationId,workItemId,dispatchId,expectedProcessingVersion,expectedWorkVersion,
expectedDispatchGeneration,authorityGrantId,expectedAuthorityGrantVersion,
workerPrincipalId,workerSessionId,expectedWorkerSessionVersion,expiresAt,reasonCode` and an
Idempotency-Key. Resolve tenant, pool, actual job and immutable route from
canonical rows. Worker/session must belong to that installed cohort. No queue,
priority, skip list, alternative executor or caller tenant is accepted. Require
bounded expiry, UUID/integer types and no additional fields. Receipt contains
authorization ID/version, bound target/generation/job and lifecycle only; no
permission or worker token is fabricated by the operator. Ordinary worker
request remains poolId-only; server-owned context chooses an authorized exact
claim for the bound worker. Ordinary claims from other workers must be fenced
while the exclusive recovery reservation exists.

Canonical proposed `core.delivery_recovery_authorizations`: tenant/id key,
operator/grant ID+version, installation/work/processing/dispatch/generation/job,
pool and immutable route pins, worker/session pin, expected versions, expiry,
state (`reserved`,`consumed`,`expired`), version, reason/request hash, and nullable
consuming attempt/receipt. Composite tenant FKs, RLS, owner-only writes, one
outstanding reservation per pool and target; identity fields never rewritten.
Also require a lifetime uniqueness key over tenant/grant ID/grant version/dispatch
ID/generation, including consumed/expired records: the same authority cannot
silently issue a second authorization after consumption or expiry. A further
recovery requires a new explicit grant decision, never automatic renewal.
Append attributed authorization/consumption/expiry events and idempotent receipts;
never rewrite historical events, attempts, actions or provider evidence.

This scope is not supported today: [migration 215:12-18](../../migrations/core/000215__effect_capability_issuance.sql#L12)
allows installation scope only for `agent.settings.read`/`agent.settings.write`
and only the sole installationId key; [219:42-50](../../migrations/core/000219__message_bindings.sql#L42)
delegates non-message scopes to it. Required contract change: a branch only for
this capability and exact three-key scope, same-tenant canonical linkage and
active resources, preserving every other validator rule and existing admin
issuance/revocation. No actual grants are edited.

## Precise transport blocker: supported fetch has no exact target

[Actual adapter:160-167](../../packages/queue-pgboss/src/internal/adapter.ts#L160)
calls `apiBoss.fetch(queue,{includeMetadata:true,db:asDb(db)})`.
Installed pg-boss **12.27.0** `dist/types.d.ts:507-550` exposes priority, creation
ordering, batchSize, ignoreStartAfter and priority bounds, not job/dispatch ID.
`dist/manager.js:1066-1081` calls `plans.fetchNextJob(fetchOptions,...)`.
`dist/plans.js:1188-1265` constructs queue/state/readiness/group/priority
predicates, including `j.state < 'active'` and `FOR UPDATE OF j SKIP LOCKED`,
with no exact-job predicate. Priority bounds select a bucket, not one identity.

Executed command (exit 0):

```sh
node --input-type=module < docs/reports/t656-exact-fetch-plan-command.txt
```

[Retained command](t656-exact-fetch-plan-command.txt) and
[output](t656-exact-fetch-plan-output.txt): **6 synthetic plan checks passed**.
Three checks establish identical generated SQL/values when unsupported jobId,
dispatchId or eligibleOnly keys are supplied; three establish the default row
lock/nonactive predicate and bucket filters. This invokes the installed vendor
plan builder without a database. It is not a public exact-fetch operation or
transaction/locking test, and it does not upgrade the retained fixture order to
real pg-boss behavior. It complements source inspection, not implementation.

**Blocking invariant:** existing supported pg-boss acquisition cannot atomically
activate this exact later job without potentially acquiring an older one. A
read/get-by-ID is not acquisition; locking target metadata does not make ordinary
fetch select it. Fetch-then-reject touches the wrong delivery; cancel/requeue or
priority/readiness/group changes violate unchanged held jobs or ordinary policy.
Do not manufacture exclusion with another connection or bypass pg-boss using
custom job UPDATE/INSERT/DELETE SQL.

Required transport contract change: a supported pg-boss exact-ID fetch operation
using the existing caller-supplied transaction executor, canonical queue/job ID,
normal readiness/nonactive/blocked/policy checks, ordinary activation/retry and
lease metadata, and the same race-safe atomic row acquisition semantics as fetch.
Then expose a private trusted-owner queue-port method. It must not be a worker
selector or raw SQL adapter. No such vendor/public operation is implemented or
claimed available in this repository. Therefore the proposed protocol cannot
currently be implemented safely using only existing APIs under the task limits.

## Conditional protocol and invariant evidence

1. Authorize the operator and exact scope before idempotent replay. Lock grant,
   principal, membership and canonical resources; check versions/nonrevocation.
   Reserve one pool for the pinned worker/session under an exclusive acquisition
   gate; ordinary claims take its corresponding shared gate. Reject any other
   live claimant/session or active semantic/transport delivery; never infer
   exclusion from Runtime's process-local poll lock. Do not steal expired work;
   require ordinary reconciliation before retrying uncertain ownership.
2. Before acquisition, the bound worker reauthenticates and rechecks the grant,
   reservation version/expiry, route, target versions and no active delivery.
   Gate order must precede vendor fetch and mutable target locks on every claim
   path, including replay. Target mutations/requeue/cancellation must serialize
   or invalidate the reservation. Missing gate coverage is a blocking invariant,
   not a reason to trust operator testimony that the pool stopped.
3. In `withQueueTransaction`, perform supported exact fetch (currently missing),
   verify the returned queue/job/dispatch/retry identity, then existing semantic
   acquisition for that same bound worker, without impersonating an operator.
   Existing core worker-scope checks and attempt-token issuance remain in force.
   Validate the original transport deadline again before COMMIT. Consume the
   authorization and append event/receipt in that same transaction; refusal,
   failed audit, identity mismatch or deadline loss rolls back acquisition and
   consumption. Lost response replays the exact committed receipt after current
   authorization checks, never acquires another job.
4. Execute through the existing Runtime/processor with existing worker token,
   lease/heartbeat and settlement. No successor, nonce-based new-dispatch binding,
   second claimant, alternative worker executor or booking route is introduced.
   Durable session/reservation fencing must outlive the acquisition transaction
   until the single attempt settles or existing reconciliation resolves loss;
   no permission to resume ordinary polling while that ownership is uncertain.

| Required invariant                                          | Quoted source / executed synthetic result                                                                                                                                                                                                                                                                                                                                                                                                                                               | What remains unestablished                                                                                                                                                                                                                           |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact explicit authority and scope                          | [Parser:151](../../packages/contracts/src/query-run.ts#L151): `assertExactKeys(record, ['poolId'])`; 6 retained selector-rejection cases plus tenant/membership negatives pass. [214:148-153](../../migrations/core/000214__capability_administration.sql#L148): grant `FOR UPDATE`, version/nonrevocation check, `version=version+1`.                                                                                                                                                  | New scope/command/reservation authorization and revocation races have no implementation/test. No existing permission grants this recovery.                                                                                                           |
| Existing queue owner, held jobs unchanged                   | [197:22](../../migrations/core/000197__worker_pool_claim_scope.sql#L22): `RETURN ARRAY[core.queue_name_for_pool(p_pool)]`; [claim:49](../../packages/database/src/queue-delivery/claim.ts#L49): `queue.fetch(queueName, db)`. Retained fixture asserts one fetch and no cancel/fail. New vendor plan checks expose absent exact-ID selection.                                                                                                                                           | No executed exact acquisition or before/after held-job comparison. Supported exact fetch is a concrete missing transport contract.                                                                                                                   |
| Transaction and active-delivery exclusion                   | [transaction:23-43](../../packages/database/src/queue-delivery/transaction.ts#L23): `BEGIN`, `queue_require_recovery_active()`, common executor and `COMMIT`; catch rolls back. Vendor plan says `j.state < 'active'`, `FOR UPDATE OF j SKIP LOCKED`.                                                                                                                                                                                                                                   | Plan text is not concurrency evidence. New reservation/gate/lock order, complete coverage and rollback/audit atomicity require real acceptance. Existing recovery freeze is not this new pool reservation.                                           |
| Worker/lease fencing and no second claimant                 | [121:109-130](../../migrations/core/000121__queue_business_identity.sql#L109): active bound job, retry/expiry checks, `delivery already claimed`. [transaction:169](../../packages/database/src/queue-delivery/transaction.ts#L169): `queue deadline crossed`. Retained two refusal/deadline cases assert ROLLBACK and no second fetch; replay case fetches once. Pinned Runtime worker:76 says “Never claim a second item while the first still owns a worker task or deferred drain.” | Synthetic SQL doubles cannot prove old-token, expiry, concurrent claimant or session-loss fences. A process-local Runtime lock is not distributed exclusion. New durable reservation and shared claim gate are required.                             |
| Committed actions, immutable audit, accounting approval     | [Action contract:572-580](../normative/012-agent-db/04-database-contracts-and-security.md#L572): “checks approver role and separation of duty”; provider dispatch “requires approved action and current work attempt”. Pinned Runtime integration:70 says “Completed effects replay from exact committed evidence”; host approval/provider dispatch remain separate authority.                                                                                                          | Recovery grants no financial approval. Target eligibility/committed-action reconciliation must fail closed through existing evidence; no new financial assertion is executed. New audit atomicity and real accounting acceptance remain future work. |
| Normal worker ordering, invoice policy and one booking path | Pinned invoice AGENTS.md:21 says “Never build a replay route”; :33 says “Book every invoice through the processor”. Deployment guide:7-9 says relocation “does not change invoice identity, approval policy”.                                                                                                                                                                                                                                                                           | No ordinary fetch or prompt is changed. Exceptional exact recovery is new trusted authority, not a claim that existing normal FIFO selects the target. No processor/provider run occurred.                                                           |

## Results, changes and completion boundary

Retained scoped tests: **31 passed** (12 doubled claim/parser cases, 19 contracts).
New synthetic vendor-plan checks: **6 passed**, separately recorded, no DB used.
Inventory/wiring tests: **21 passed**, not real scenario execution. The prepared
HTTP/PostgreSQL test remains unrun. Four database/stack jobs remain skipped.
Historical full local suite: **1116 passed / 1 process-tree failure**; matching
original head/base each 13/1, root cause unknown. This limits cleanup claims and
does not validate distributed ownership. Successful disposable-container removal
is a separate narrow observation. No new test claims financial/live safety.

Pinned siblings read: Runtime `2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1`,
Library `d7009deba5e47a12650f608b39c9af031a091658`; not resident installed evidence.
This revision changes documentation/evidence only. The whole PR additionally
contains test source and a targeted tooling dependency repair; production
recovery implementation, prompts, permissions, migrations and CI policy remain
unchanged. No migration, financial write, deployment, merge or other agent.

The selected direction removes persistent-hold authority and lifecycle cost,
but **authority alone is insufficient**: supported exact transport acquisition
and durable no-second-claimant/session fencing are missing contracts. This
assessment and synthetic evidence complete the permitted blocked-contract
fallback for this direction. Implementation, review and real installed-stack
acceptance remain future prerequisites; no operational recovery is claimed.

## Worker-session contract clarification (order hfjb3mpg)

workerSessionId and its expected version above are proposed contract fields,
not an existing authenticated process/session surface. A principal can identify
multiple processes; its membership alone cannot prove exclusive ownership. A
server-owned session ID/epoch issuance, authentication, revocation and durable
reservation protocol must be specified and fenced on every claim/replay path
before this candidate is implementable. No such session protocol is implemented
or claimed tested. See [the reconciliation](t656-scope-reconciliation.md).
