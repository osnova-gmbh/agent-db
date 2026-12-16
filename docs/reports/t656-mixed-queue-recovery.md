# T656: blocked mixed-queue invoice recovery

**Status: permitted blocked-contract fallback; usable recovery unimplemented.**
PR #389 changes test code (including an unrun PostgreSQL trial), exact inventories,
documentation and a targeted tooling-dependency override/lockfile audit repair.
No application implementation source, API, permission, migration or prompt changed.
No migrations, financial writes, live grants, deployments or live accounts were
used. No merge, other thread or other agent was used.

## Sources and invariant

The branch started from AgentDb main
`8c2429d41fcf07189934a129abace65cb9e10721`. Sibling sources were read at Runtime
`2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1` and Library
`d7009deba5e47a12650f608b39c9af031a091658`. Both sibling checkouts are present and
clean locally (`../cogit-runtime`, `../cogit-library`), rechecked for this review.
They are separate repositories, absent from the AgentDb PR tree and its CI
checkout; citations do not establish the resident's installed Runtime revision.
The review claim that Runtime is absent locally is not true in this cloud task.

The failure class has two older transport-ready jobs on **external operator**
hold and one later eligible invoice. There is no canonical operator-hold API.
An acquisition must preserve both holds before giving a worker any delivery;
after-the-fact refusal or an ordinary one-poll limit is insufficient.

| Actual source                                                                                                                                                                                          | Quote and consequence                                                                                                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Claim parser](../../packages/contracts/src/query-run.ts#L148)                                                                                                                                         | `assertExactKeys(record, ['poolId']);` No invoice/dispatch selector. Legacy default-pool requests also select no invoice.                                                                                                              |
| [Claim orchestration](../../packages/database/src/queue-delivery/claim.ts#L30) and [pg-boss adapter](../../packages/queue-pgboss/src/internal/adapter.ts#L160)                                         | Membership precedes fetch; `queue.fetch(queueName, db)` uses pg-boss and returns that delivery's claim, with no business predicate.                                                                                                    |
| [Requeue authority](../../migrations/core/000216__review_checkpoint_requeue.sql#L24)                                                                                                                   | `core.require_run_permission(v.run_id,'run.cancel')`, expected processing version, paused/review state and unresolved-decision checks. Committed-model recovery rejects prior actions with `financial action requires reconciliation`. |
| [Requeue schedule](../../migrations/core/000188__resume_parent_cancellation.sql#L461)                                                                                                                  | New dispatch copies `v_old.queue_name`; publication also uses `'queueName',v_old.queue_name`. No queue escape is provided. This is source tracing, not an executed SQL regression.                                                     |
| [Cancellation/park contract](../normative/012-agent-db/04-database-contracts-and-security.md#L428)                                                                                                     | Park "requires current attempt/token and a durable wait condition"; cancellation "cancels pending work". Neither is a pre-acquisition hold preserving the existing business lifecycle.                                                 |
| [Runtime worker](https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/src/cogit_runtime/agentdb/worker.py#L76)                                                   | "Claim at most one attempt and execute its configured agent once"; `return await self._run_claimed(claimed)`. A one-poll limit does not select eligible business work.                                                                 |
| [Runtime cohort guidance](https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/docs/canonical-worker-cohorts.md#L146)                                            | "The returned claim's tenant and all eight immutable route fields must then match the receipt before input retrieval or execution." A different pool is not a way to execute a pinned old dispatch.                                    |
| [Invoice operating rules](https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/AGENTS.md#L21)                             | "Never build a replay route to get past a transient failure"; uncertain outcomes "are reconciled"; "Book every invoice through the processor".                                                                                         |
| [Invoice deployment guidance](https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/docs/canonical-local-deployment.md#L7) | Relocation "does not change invoice identity, approval policy" or notification boundaries; verification requires processing identities and booking evidence, not merely container health.                                              |

The inspected [operation catalog](../../packages/contracts/src/catalog-operations.ts)
offers neither an operator hold nor an exclusive single-dispatch reservation.
The [global recovery freeze](../../migrations/core/000142__queue_recovery_fence.sql#L3)
blocks all queue mutations, including desired recovery. New workers, worker-side
filters, cancelling the held runs, direct job changes and a second booking path
do not meet the task's constraints. This conclusion concerns these inspected
APIs, not the impossibility of every future design.

## Synthetic evidence and its limits

The [new regression](../../tests/workspace/mixed-queue-recovery.unit.test.ts#L16)
uses two `operatorHold: true` annotations followed by `operatorHold: false`.
They model the stated operator requirement, not persisted fields or an invoice
approval policy. Lines 70-76 assert the first fixture dispatch is returned,
fetch runs once, `COMMIT` is issued, and cancel/fail are not called. Other cases
cover replay, six rejected selectors, membership/tenant checks and fenced rollback
without another fetch. **The ordering assertion proves the fixture's order only;
it does not test or prove real pg-boss ordering.** It tests production claim
orchestration with doubled SQL and transport. The missing selector and retained
queue are established separately from inspected contract/implementation source.

[Committed verbose test output](t656-scoped-output.txt) records this command,
run after review with Node 24.22.3, pnpm 10.28.0 and Vitest 4.1.12:

```sh
corepack pnpm exec vitest run --project unit tests/workspace/mixed-queue-recovery.unit.test.ts --project contract tests/workspace/claim-resource.contract.test.ts tests/workspace/processing.contract.test.ts --reporter verbose
```

Exit 0: **31 passed** across three files (12 new, 19 existing contract tests).
The output contains the new tests' individual names/results, not just a summary.
Previously: build, scoped ESLint, formatting and diff checks passed. The first
unit attempt had one mistaken error-detail expectation, corrected to the public
`permission_denied` code. Initial CI also caught the test-file inventory increase;
the inventory now expects 259 and explicitly requires the new file.

Full local unit evidence remains **1,116 passed / 1 failed**, at the unchanged
process-tree assertion `expect(pidAlive(grandchild)).toBe(false)` receiving true.
The prior user-requested [controlled comparison annex](t656-process-comparison/README.md)
retains commands, hashes and output: original PR head d0f3d70c and unchanged main
base 8c2429d4 each had 13 passed / 1 failed in that 14-test file, after matching
installs/builds. Root cause is unknown. The comparison is not queue evidence;
its raw output is retained because the user explicitly requested it, with the
repeated narrative removed from this report.

| Limitation                                               | Effect on invariant evidence                                                                                                                            | Effect on proposal/live use                                                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Doubled SQL/transport                                    | Conditional orchestration reproduction; no proof of actual pg-boss ordering, SQL authorization, locks or races. Source establishes contract boundaries. | Transactional fencing, audit and concurrency remain unproven.                                                         |
| Heavy database/stack jobs skipped; no migrations         | No database-backed reproduction is claimed. Does not change the selector/schema or copied queue in source.                                              | Real PostgreSQL acceptance tests are required before implementation acceptance.                                       |
| Synthetic eligibility/external holds; no resident access | No actual invoice's eligibility, canonical hold or deployed version is established.                                                                     | Verify route/versions, no second claimant, committed actions, uncertainty, accounting approval and provider readback. |
| Process-tree failure                                     | Reproduces on base and head; no demonstrated dependency invalidates parser/source assertions. Local full-suite success is not claimed.                  | Separate validation defect with unknown cause; not evidence of recovery safety.                                       |
| Proposal unimplemented; PR draft                         | Explicitly allowed by the original fallback; no existing selective authority is established.                                                            | No operational hold, release or recovery capability is delivered.                                                     |

Prior CI runs 49625880849 (d0f3d70c) and 49629433354 (53763e5d) passed all active
checks; database-integration, backup-restore, object-store and end-to-end were
skipped by the existing PR workflow. Later CI results are recorded in PR #389.
Green CI does not erase the local failure or establish safe live recovery.

## Smallest correct change and completion boundary

The [concrete proposed hold contract](t656-operator-hold-proposal.md) specifies
permission names and exact grant scope, commands/fields, canonical rows, lock
order, transport cancellation, successor dispatch binding, idempotency, audit and
regression obligations. It is a concrete design proposal, not approved
business authority or implemented behavior. Its minimality and transactional
correctness are unproven; it creates no grants in this task.

Approval of the proposed authority is a business decision for the user before
any implementation proceeds under it. It is not required to complete the
expressly permitted blocked-contract fallback. Subsequent implementation/review,
PostgreSQL concurrency acceptance, compatible releases and authorized deployment,
resident reconciliation and accounting approval remain prerequisites to use.
No new executor, arbitrary worker skip or booking path is proposed.

The source-contract/fixture fallback is supplied. Usable invoice recovery remains
unimplemented, and the real trial remains unrun. No independent review or prompt
change is claimed. The [complete original-requirement map](t656-original-requirements-evidence-map.md)
separates evidence from unsupported readings and future resident-use requirements.
The unavailable review-work skill is not a prerequisite for this goal.

## Real pg-boss verification constraint (decision 63phbqhc)

[Harness inspection and commands](t656-pgboss-verification-constraint.md) show
that cold/reuse/spike setup applies core/vendor migrations; the existing
targeted-claim helper also directly defers other job rows. Both cross explicit
task restrictions. No database experiment was run. Ordinary ordering remains
fixture-only, and retained requeue ownership remains source-traced. These limits
do not establish transactional safety for the unimplemented hold proposal.
