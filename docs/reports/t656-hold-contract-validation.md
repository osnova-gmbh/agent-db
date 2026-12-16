# Decision 6dpkamok: hold candidate contract validation

Source inspection at input head `b5fcce4f6c40f3192f58ca4a4aec72edc436b160`.
No new tests, migrations, production code or prompts were executed/changed for
this validation. Existing results below retain their original scope/revisions.
This is a contract consistency review by the task author, not independent review
or proof that a future implementation is race-safe.

## Concrete authority incompatibility found and corrected in the proposal

The proposed exact scope `{installationId,workItemId}` is **not issuable today**
through supported grant administration. [Migration 214:120](../../migrations/core/000214__capability_administration.sql#L120)
calls `core.validate_grant_scope(...)` before inserting a grant. The latest
[219 wrapper:42-50](../../migrations/core/000219__message_bindings.sql#L42) handles
recipient scopes and delegates other scopes to its predecessor. The effective
[215 installation branch:12-18](../../migrations/core/000215__effect_capability_issuance.sql#L12)
requires `p_capability NOT IN ('agent.settings.read','agent.settings.write')`
to fail and requires `p_scope` equal the object containing only installationId;
otherwise it raises `installation settings scope`. The new hold names plus
workItemId therefore fail that branch by source inspection. This is not a
runtime test result. A JSON scope column alone never meant arbitrary supported
scope authority.

The candidate now explicitly requires a narrow validator branch for only the
two proposed hold capabilities, exact two-key UUID scope, same-tenant canonical
installation/work relationship, active resources and authenticated active
principal/membership. Keep all existing settings/message/invocation rules intact;
no wildcard, default grant, direct grant INSERT or live grant change. Existing
admin grant creation/revocation remains the only issuance/revocation path.
Neither run.cancel nor worker membership is a substitute. This contract change
is proposed only; no permission was granted or commissioned.

## Invariant-by-invariant source and regression map

| Invariant                                                   | Exact existing source passage                                                                                                                                                                                                                                                                                                                                                                      | Candidate requirement and actual evidence limit                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Explicit, revocable authority                               | [214:148-153](../../migrations/core/000214__capability_administration.sql#L148): `FOR UPDATE`, `g.version<>p_version OR g.revoked_at IS NOT NULL`, then `version=version+1`. [219:62-69](../../migrations/core/000219__message_bindings.sql#L62) checks active principal/membership and locks `FOR SHARE OF g,m,x`.                                                                                | Grant version/SHARE locking is compatible with existing revocation UPDATE locking. Also lock/revalidate membership, principal and resource status; a plain status read is not a commit fence. No hold grant/revocation-race test has run. The six selector rejections and caller/membership negatives test existing claim boundaries only.                                                                              |
| Tenant and installation binding                             | [120:65-69](../../migrations/core/000120__queue_transaction_capture.sql#L65): `COALESCE(r.pool_id,w.pool_id)` and tenant-joined canonical work/run rows.                                                                                                                                                                                                                                           | Resolve tenant/installation/route from canonical rows, lock/check their relationship and submitted versions. Composite tenant FKs/RLS are proposed. Doubles do not prove RLS, installation isolation or ID-swap rejection. Runtime's pinned receipt/cohort requirement remains a separate resident check.                                                                                                               |
| Existing queue owner, ordinary pool claim                   | [197:1-4](../../migrations/core/000197__worker_pool_claim_scope.sql#L1): worker pinned to one immutable deployment pool; [197:22](../../migrations/core/000197__worker_pool_claim_scope.sql#L22): `RETURN ARRAY[core.queue_name_for_pool(p_pool)]`.                                                                                                                                                | No alternative queue, worker skip selector or second claimant. [Unit:70-76](../../tests/workspace/mixed-queue-recovery.unit.test.ts#L70) checks one fetch/fixture-first result/COMMIT and no cancel/fail. Fixture order is not actual pg-boss order; absence of another resident claimant is unverified.                                                                                                                |
| One transaction for semantic and transport changes          | [transaction.ts:23-43](../../packages/database/src/queue-delivery/transaction.ts#L23): `BEGIN`, request/attempt binding, `queue_require_recovery_active()`, common client executor, `COMMIT`; catch rolls back. [adapter:219-221](../../packages/queue-pgboss/src/internal/adapter.ts#L219) passes `{ db: asDb(db) }` to supported cancel.                                                         | Existing seam can host a future atomic transition; new commands must explicitly set a fresh transaction nonce (withQueueTransaction alone does not), use one client and supported APIs, and finalize audit/receipt before commit. No hold cancellation/send/bind failure injection or atomicity test ran.                                                                                                               |
| Successor binding and ownership                             | [120:60](../../migrations/core/000120__queue_transaction_capture.sql#L60): missing nonce fails `queue transaction`; lines 65-80 derive canonical queue; [120:102-109](../../migrations/core/000120__queue_transaction_capture.sql#L102) verifies nonce, job/queue/payload and created/retry state. Lines 40-49 enforce deferred missing-job rejection.                                             | Release must create exactly one server-owned successor with nonce, ordinary priority/budget, send and bind; preserve queue ownership and deferred constraint. This is source compatibility, not an executed release/rollback/duplicate-successor assertion.                                                                                                                                                             |
| No cancellation of acquired delivery                        | Vendor pg-boss 12.27.0 `dist/plans.js`, `cancelJobs`: `AND state < '${JOB_STATES.completed}'`; [adapter:221](../../packages/queue-pgboss/src/internal/adapter.ts#L221) delegates that public API.                                                                                                                                                                                                  | Cancel is **not** a created/retry-only fence: active is also nonterminal. Trusted hold planning must lock exact transport binding, verify created/retry and no active semantic attempt/delivery before cancel, with shared acquisition/producer exclusion. A returned affected count alone is insufficient. No real race test proves the proposed gate covers every path. Vendor SQL was read, never executed directly. |
| Worker, retry, token and deadline fences                    | [121:109-119](../../migrations/core/000121__queue_business_identity.sql#L109) requires active job, matching retry/payload and unexpired delivery; lines 125-130 reject `delivery already claimed`. [transaction.ts:169](../../packages/database/src/queue-delivery/transaction.ts#L169): `queue deadline crossed`.                                                                                 | Two synthetic refused-binding/deadline cases assert ROLLBACK, no COMMIT, one fetch, no cancel. Replay case asserts same receipt without advancing. These do not prove hold-vs-claim, expired-token or release races. New obsolete/held guards across all entry points remain proposed.                                                                                                                                  |
| Immutable audit, committed effects and accounting authority | [216:46-90](../../migrations/core/000216__review_checkpoint_requeue.sql#L46) checks checkpoint lineage and rejects `financial action requires reconciliation` **inside resume_committed_model only**. Existing immutable-event trigger remains unchanged. Pinned Runtime integration: completed effects replay from committed evidence; host approval/provider dispatch remain separate authority. | Hold must append attributed events, preserve prior evidence and fail release with prior actions/unresolved decisions; never imply accounting approval. No new audit, financial, provider or reconciliation assertion executed. Generic requeue is not proved safe by that conditional branch.                                                                                                                           |
| Normal order, counters and immutable route                  | [claim parser:151](../../packages/contracts/src/query-run.ts#L151): `assertExactKeys(record, ['poolId'])`; [requeue:461](../../migrations/core/000188__resume_parent_cancellation.sql#L461): `v_old.queue_name`.                                                                                                                                                                                   | No worker selector, priority boost, counter reset, reroute or new booking path. Six synthetic extra-key cases reject. Three-job real ordering, preserved counters/pins and no duplicate booking remain unrun acceptance, not proposal guarantees.                                                                                                                                                                       |

## Results and meaning of the unrelated failure

Retained [scoped output](t656-scoped-output.txt): **31 passed**, comprising
12 new doubled queue/parser cases and 19 existing contracts. Retained
[inventory output](t656-trial-inventory.txt): **21 passed**; it proves test
registration, not execution of the real scenario. There is no synthetic hold
implementation to test; these results constrain the existing claim boundary.

Historical full local suite: **1116 passed / 1 process-tree failure**. The
[controlled comparison](t656-process-comparison/README.md) records the same
14-test file at original head d0f3d70c and base 8c2429d4, each **13 passed / 1
failed**, matching test/guard/config hashes. This reproduces the failure without
PR changes in those conditions; it does not identify its root cause. It limits
any all-green-local-suite or process-cleanup claim. It does not contradict the
quoted parser/grant/queue source, nor change assertions in the independently
passed synthetic regressions. It cannot be used to claim real worker cleanup,
no second live claimant, or database transaction safety. No failure suppression
or further diagnosis is part of this fallback.

The real read-only [PostgreSQL preflight](t656-runtime-probe.md) refused adapter
startup (`pg-boss is not installed`). Full HTTP/database/queue test remains
unrun; four heavy CI jobs are skipped. Neither doubles, preflight nor green
active CI validates the hold protocol. No independent review occurred.

## Conclusion

The blocked-contract fallback remains supported. The documented minimum missing
semantic authority is scoped hold placement/release; it is not a proved minimum
correct implementation. The concrete blocker found here is **unsupported grant
scope issuance**, now explicitly included as a required future contract change.
A correct implementation also needs complete authorization/resource locking,
no-active-delivery fencing and all-producer/acquisition enforcement, with race
acceptance. Those are specified requirements, not established guarantees.
No contradiction requiring a worker selector, authority widening or second
booking path was found. There is no validated deployable hold transition.
Implementation and resident acceptance remain future prerequisites; no original
fallback deliverable is withheld for them. All prohibitions remain intact.
