# Order hfjb3mpg: original alternative and evidence reconciliation

Inspected PR #389 actual open draft input head:
`b9f925bd81c4825f507af03eb2770084a48ff23f`. This is a bounded assessment of the
original permitted blocked-contract alternative. It is not operational completion,
independent review, approval of proposed powers or authorization to install schemas.

## Why the original alternative applies

The original task explicitly permits documenting the blocking invariant, smallest
correct change and regression evidence when the current model cannot authorize a
safe fix. It also prohibits migrations, financial writes and resident deployment
access. Later automatic requests for live recovery cannot make nonexistent code
an operational change or silently remove those limits. Under this alternative,
implementation and full PostgreSQL/queue acceptance are **unperformed resident-use
prerequisites**, not an endlessly pending trial required to report the blocker.
No migration exception or further permission question is needed for this report.

[Queue contract:719-723](../normative/012-agent-db/04-database-contracts-and-security.md#L719):
“API resolves authorized internal queues from tenant/installation/capability”;
“Queue pool fetches one pg-boss job.” [Parser:151](../../packages/contracts/src/query-run.ts#L151):
`assertExactKeys(record, ['poolId'])`. [Claim:49-61](../../packages/database/src/queue-delivery/claim.ts#L49)
fetches from that queue then binds that delivery; it does not select an invoice.
[Requeue:461](../../migrations/core/000188__resume_parent_cancellation.sql#L461)
copies `v_old.queue_name`. The installed pg-boss 12.27.0 fetch plan has no
exact-job predicate; unsupported target options generate the identical plan.

**Blocking invariant:** existing worker/pool or run.cancel authority cannot
atomically acquire only the later exact eligible delivery while preserving the
two external holds. A normal one-poll limit bounds count, not identity. Fetching
and rejecting held work is already acquisition. Requeue retains ownership;
cancellation, parking, priority/readiness edits or a second queue/claimant do
not provide the required unchanged-held-work recovery. This is a conclusion
about inspected existing interfaces, not an impossibility theorem for future designs.

Pinned [Runtime worker:76](https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/src/cogit_runtime/agentdb/worker.py#L76):
“Claim at most one attempt and execute its configured agent once”; it runs the
returned claim. Its poll lock is process-local, not distributed exclusion.
Pinned [Runtime integration:70](https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/docs/agentdb-integration.md#L70):
“Completed effects replay from exact committed evidence”; uncertain effects stop
for reconciliation. Pinned [invoice AGENTS:21-36](https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/AGENTS.md#L21):
“Never build a replay route”; “Book every invoice through the processor”.
[Deployment guide:7-9](https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/docs/canonical-local-deployment.md#L7)
preserves “invoice identity, approval policy”. Both sibling checkouts are present,
pinned and clean; neither citation proves resident installed bytes.

## Minimum contract surface and exact unresolved facts

For the user's selected exact-delivery direction, the
[command/fields/rows/protocol assessment](t656-exact-delivery-assessment.md)
proposes one exact-scoped `work.delivery.recover_once` capability, tenant-only
`POST /v1/processing-items/{processingId}/recovery-authorizations`, expected
processing/work/grant versions and dispatch generation, target installation/work/
dispatch IDs, worker principal/session identity+epoch, expiry, reason and idempotency.
No held-job lifecycle, hold/release grant, successor or second booking path is
needed. It is a conditional implementable specification **only after these
missing contracts are supplied**, not a proved smallest safe implementation:

1. Supported exact-ID pg-boss acquisition through the existing queue owner's
   transaction executor, with normal readiness/policy/activation/lease semantics.
   Current supported fetch does not supply it. No custom vendor job SQL is allowed.
2. A narrow grant-validator branch for the exact capability/three-key target scope.
   [215:12-18](../../migrations/core/000215__effect_capability_issuance.sql#L12)
   permits installationId only for settings capabilities and as the sole scope key;
   [219:42-50](../../migrations/core/000219__message_bindings.sql#L42) delegates
   non-message scopes. Existing issuance rejects the proposed grant.
3. A server-owned unique worker-session identity/epoch and durable exclusive pool
   reservation that **all** claim/replay/target-mutating paths honor. Worker
   principal membership alone does not distinguish two processes. Inspection of
   migrations/core, contracts and queue-delivery found no existing workerSessionId
   contract; expectedWorkerSessionVersion was a proposed field, not evidence that
   a session protocol exists. The assessment now names workerSessionId explicitly
   and marks session issuance/authentication/revocation as unresolved, not fabricated.

Required transaction: authenticate and lock exact grant/principal/membership/
canonical target; check nonrevocation, route/versions and single-use reservation;
exclude active semantic/transport ownership without cancelling it; supported exact
fetch then existing worker-scoped semantic claim on the same connection; original
deadline recheck; atomic authorization consumption/event/idempotent receipt and
COMMIT. Any refusal rolls back. Preserve opaque worker tokens and durable session
fencing beyond commit until settlement/reconciliation. The grant's version and
dispatch generation cannot silently issue another authorization after consumption.
[Transaction:23-43](../../packages/database/src/queue-delivery/transaction.ts#L23)
provides `BEGIN`, common executor and `COMMIT`, not the missing reservation protocol.
[Delivery:109-130](../../migrations/core/000121__queue_business_identity.sql#L109)
requires live bound job/retry/expiry and rejects `delivery already claimed`.
[Action contract:572-580](../normative/012-agent-db/04-database-contracts-and-security.md#L572)
requires “approver role and separation of duty” and “approved action and current
work attempt”. No queue permission overrides those requirements. Complete lock
order/coverage and failure/race tests remain unproved; nothing here broadens grants.

## Existing observations and exactly what they establish

| Retained evidence                                                                                | Established observation                                                                                                                                                                                  | Limit                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [31 scoped passes](t656-scoped-output.txt), including 12 new claim/parser cases                  | Fixture's first held item is returned by one fetch/COMMIT; replay does not advance; six selectors reject; tenant/membership negatives; refused/deadline cases roll back without another fetch or cancel. | SQL/transport doubles. Ordering assertion proves fixture only; holds/eligibility are external annotations, not invoice policy or canonical grants.                                |
| [6 vendor-plan checks](t656-exact-fetch-plan-output.txt), command retained                       | Unsupported jobId/dispatchId/eligibleOnly options leave generated SQL/values identical; normal plan has nonactive and SKIP LOCKED predicates; priority filtering selects a bucket.                       | No database/API recovery or concurrency test. This is negative evidence of the missing predicate, not a bypass implementation.                                                    |
| [21 inventory passes](t656-trial-inventory.txt)                                                  | New real scenario is registered.                                                                                                                                                                         | That scenario is unrun.                                                                                                                                                           |
| [Real preflight output](t656-runtime-probe-output.txt)                                           | PostgreSQL 17.11 accepted TCP; read_only=on; core=null and pgboss=null before/after; adapter returned exactly `pg-boss is not installed`; `docker cleanup exit 0`.                                       | No HTTP claim, queued job, ordering, transaction or recovery ran. Node exit 0 is diagnostic completion, not adapter success. Removal concerns that disposable container only.     |
| Historical full unit 1116/1; [head/base comparison](t656-process-comparison/README.md) each 13/1 | Same grandchild-alive failure on unchanged base and original head, matching test/guard/config hashes.                                                                                                    | Root cause unknown; no full-local-suite pass, descendant cleanup or no-second-claimant proof. Does not contradict strict parser/source or separately passed synthetic assertions. |
| Input-head CI 49732801254, retained metadata in existing PR                                      | Five active checks passed; four database/stack jobs skipped.                                                                                                                                             | No PostgreSQL/stack acceptance from green aggregate. Not repolled for this reconciliation.                                                                                        |

## T665 and T812 checked against current files

- Exact candidate permission/command/fields/rows/fences are now explicit in the
  hold and selected exact-delivery documents. Unsupported grant scope, exact
  transport and session contracts are called out; no validated correctness claim.
- New tests' own 31-pass output is committed; new plan checks have their own
  command/output. Fixture-only ordering is explicit in the main report and test.
- Runtime is a real pinned clean sibling here, absent from the AgentDb PR/CI tree;
  the earlier “absent locally” suggestion is not true of this checkout. Installed
  resident scope remains unverified.
- The three repeated process-comparison restatements had already been reduced
  in the main report to one link/table; raw annex retained under the later express
  Board decision requesting the comparison. Further diagnosis/deletion is not a
  fallback requirement. Historical decision appendices are evidence chronology,
  not three new validations. The main status now points here for current scope.
- T812's missing-skill independent review remains **incomplete**, not passed.
  Provisioning was dropped as a prerequisite; no refused route is retried and no
  independent review is claimed from the author's source assessment.

## What the PR actually changes and real behavioral validation

Diff against original main 8c2429d4: test code (12-case regression, unrun real
PostgreSQL test, inventories), documentation/artifacts, and package.json/lockfile's
`@typescript-eslint/typescript-estree>semver:7.8.6` tooling repair. No production
recovery source, API, permission/migration definition, prompt, deployment config,
CI workflow, Board or shared executor changed. The only shipped behavior selection
is that transitive tooling dependency, not an operational invoice-control change.

Its permitted real behavior was already verified in credential-isolated Node
containers: [main-before](t656-isolated-audit-main-before.txt) exited 1 with one
moderate semver 7.8.5 advisory; [patched-after](t656-isolated-audit-patched-after.txt)
exited 0, `No known vulnerabilities found`. Frozen fetch/install, deliberate
lockfile-drift rejection, real lint consumer and build passed; no threshold or
credential isolation was weakened. This inspection confirmed
`git diff ab1fad9e HEAD -- package.json pnpm-lock.yaml .github/workflows/ci.yml`
is empty, so the actual changed operational inputs are the ones already tested.
No missing behavioral test for an implemented invoice-control change exists:
there is no such implemented change. No unchanged audit or CI retry is needed.

## Bounded conclusion

The expressly allowed fallback is established as a **source-backed control-model
blocker, concrete conditional change specification and synthetic regression
record**. A proven globally smallest correct protocol is not established, and
that qualification must stay visible. Missing exact acquisition and authenticated
session/epoch contracts are the precise facts preventing implementation sufficiency.
They are disclosed contract gaps, not evidence to be invented or migrations to run.
No further evidence is missing to report this bounded fallback. If “smallest
correct change” is read as certification of a ready safe implementation, that
stronger claim remains unestablished and is not made here.

Recovery implementation, independent review, real PostgreSQL/queue race/failure/
isolation/ordering acceptance, installed cohort/ownership verification, committed-
action reconciliation and accounting approval remain **unperformed prerequisites
to resident use**. They are not claimed operational completion and are not an
outstanding migration-dependent experiment within the allowed fallback. No
migrations, financial writes, resident deployment, merge, threads or agents used.
