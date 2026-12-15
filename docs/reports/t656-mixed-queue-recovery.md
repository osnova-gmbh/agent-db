# T656: mixed replay queue recovery boundary

Status: blocked by the current public control model. This branch adds synthetic
regression evidence and a proposed minimum contract; it enables no recovery command.
No database, account, grant, deployment, or financial state was accessed or changed.

## Source baseline

Fresh branch from agent-db main `8c2429d41fcf07189934a129abace65cb9e10721`.
Read-only sibling checkouts: cogit-runtime
`2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1` and cogit-library
`d7009deba5e47a12650f608b39c9af031a091658`.

## Finding

Two older transport-ready dispatches are on **operator** hold; a later dispatch
is eligible according to the operator. Those external holds are not a canonical
queue exclusion or authorization. Stopping a process is not a durable queue fence.

The strict `ClaimWorkRequest` accepts only `poolId`. The HTTP handler passes that
pool to `claimQueueWork`; membership is checked before replay and fetch. The
pg-boss adapter fetches one job from that pool's queue, with no business selector.
An ordinary worker poll can therefore claim an older held item. Runtime's
`AgentDbWorker.poll_once` executes the claimed item; its one-poll limit and local
poll lock do not select the later invoice or fence another worker process.

The required invariant is: an operator hold must prevent acquisition **before**
a worker owns a delivery, while normal workers retain existing ordering and
cannot decide which work to skip. The present contract has no versioned,
authorized operator-hold command or single-dispatch recovery reservation.
Pool membership authorizes normal pool consumption, not arbitrary business
exclusion. `run.cancel` authorizes cancellation and is not an implicit hold or
rerouting grant. No existing public API expresses the requested safe operation.

## Existing alternatives checked

- `processing.requeue` requires tenant scope, `run.cancel`, expected processing
  version, and paused/review state. Migration 216 validates committed-model
  checkpoint lineage and refuses any prior action for that special recovery.
  It calls `processing_schedule`, whose migration 188 explicitly copies
  `v_old.queue_name`. It cannot isolate the later invoice into another queue.
- Cancelling the older runs changes their lifecycle; it does not preserve holds.
- Worker park/paused outcomes require acquiring a live fenced attempt first;
  that acquisition is precisely what must not happen to held work.
- The global recovery freeze blocks queue transactions, including the desired
  recovery. Unfreezing does not distinguish the three jobs.
- A new worker or pool does not move the pinned run/dispatch route. Runtime
  validates immutable tenant, installation, version, deployment and pool against
  its installed cohort receipt. A second claimant adds a race, not authority.
- Worker-side filters, fetch-and-fail loops, direct job changes and a separate
  booking implementation violate the required boundary.

## Smallest correct next change (proposal, not implemented)

Prefer a canonical version-checked hold over a new recovery executor. First
specify explicit tenant/installation-scoped authority for placing and releasing
a hold; do not silently extend `run.cancel` or worker membership. Review that
permission and its assignment separately; this task must not edit live grants.
The hold must atomically lock the current work/dispatch, verify expected versions
and absence of active ownership, fence concurrent claim/publication/requeue,
retain immutable attributed audit events, and cancel/suppress transport through
supported pg-boss operations and the existing transactional queue owner. Release
must create a normal successor dispatch with idempotent audited history, never
edit vendor job rows. A pre-existing attempt must cause a conflict rather than
become another live claimant. Every producer/reconciler must respect the hold.

After the two holds are durably established, the existing worker can consume the
remaining eligible item through the ordinary execution and booking path. A
single-dispatch recovery alternative additionally needs a durable exclusive
reservation checked against normal claims; a process-stop assertion is not
sufficient. Neither approach may use held-item cancellation as business consent.

Before either is usable: approve the hold authority/lifecycle contract, implement
and review it across admission, requeue, publication and reconciliation, prove
concurrent claim/release and stale-version behavior in isolated PostgreSQL tests,
then release compatible server/operator-client artifacts (Runtime only if its
contract changes). Resident recovery must
verify actual tenant/installation and dispatch versions, no live claimant,
committed checkpoints/actions and uncertain provider outcomes, and independent
accounting approval. Queue permission never grants financial approval. Existing
lease/generation/token fencing, action reconciliation, artifact lineage and
normal invoice deduplication/provider readback remain mandatory.

## Evidence and limits

`tests/workspace/mixed-queue-recovery.unit.test.ts` exercises the production
claim orchestration and strict request parser against a synthetic ordered queue
and SQL boundary doubles. The fixture has two externally held items followed
by one eligible item, with equal assumed transport priority/readiness. It proves
that one poll selects the first held dispatch, replay does not advance, selectors
are rejected, tenant/membership checks precede fetch, and delivery rejection or
deadline loss rolls back without skipping to another item. It does not claim to
prove PostgreSQL locks, pg-boss ordering, financial policy or live eligibility.
No migrations were applied, including to a test database.

Validation on this branch:

- `corepack pnpm install --frozen-lockfile`: passed with pinned pnpm 10.28.0
  and Node 24.22.3. Corepack initially failed DNS; using the configured proxy
  (`NODE_USE_ENV_PROXY=1`) resolved the download without changing dependencies.
- `corepack pnpm build`: passed.
- `corepack pnpm exec vitest run --project unit tests/workspace/mixed-queue-recovery.unit.test.ts`:
  **12 passed**. Initial run: 11 passed, one assertion expected an error detail
  rather than the public code; corrected the assertion to `permission_denied`.
- Existing `claim-resource.contract.test.ts` and `processing.contract.test.ts`:
  **19 passed** across two files.
- ESLint on the new test, Prettier on both new files, and `git diff --check`:
  passed.

Initial PR CI passed architecture, contract and dependency audit. Its unit job
found the workspace test inventory still expected 258 files after this branch
added the 259th; that also broke the nested gate mutation baseline. Updated the
explicit inventory to 259 and required the new regression file by name. This
keeps the existing anti-suppression scan intact.

These are regression/evidence results, not acceptance of an executable fix.
No database tests, migrations, provider calls, or financial writes were run.

Sources: `packages/contracts/src/query-run.ts`,
`services/api/src/queue-delivery-routes.ts`,
`packages/database/src/queue-delivery/{claim,transaction}.ts`,
`packages/queue-pgboss/src/internal/adapter.ts`, migrations 121/142/188/197/216,
`docs/normative/012-agent-db/04-database-contracts-and-security.md`,
`docs/runbooks/queue-backlog.md`; Runtime `docs/agentdb-integration.md`,
`docs/canonical-worker-cohorts.md`, `src/cogit_runtime/agentdb/worker.py`;
Library invoice `AGENTS.md`, `docs/canonical-local-deployment.md`,
`scripts/invoice_queue_contract.py`, and
`docs/plans/invoice-managed-deployment-and-node-recovery.md`.

## Decision qf7zofuv: verification against the original task

Verified the isolated branch and draft PR #389 at code head
`a96ab6686269b1cc374176955a5a6fe7334df06f`. The merge base is the original
AgentDb main baseline above. Both sibling checkouts are clean at their recorded
commits. This verification does not switch to a handover branch or claim to
inspect the resident's private deployment state.

### Actual contract and execution evidence

- [Claim parser](../../packages/contracts/src/query-run.ts#L148):
  `assertExactKeys(record, ['poolId']);` The published
  [schema](../../packages/contracts/src/schema/query-run-schemas.ts#L124) says:
  "Current workers send poolId. An empty request is supported only for a legacy
  worker when the API has an explicit legacy default pool configured."
  Neither the current selector nor legacy default selects an invoice.
- [Claim orchestration](../../packages/database/src/queue-delivery/claim.ts#L30)
  says "Membership is checked before replay and before touching a delivery."
  It calls `queue.fetch(queueName, db)` and returns `claimed.claim` for that
  delivery. The [adapter](../../packages/queue-pgboss/src/internal/adapter.ts#L160)
  calls `apiBoss.fetch` with `includeMetadata: true` and the transaction executor;
  it supplies no item-selection predicate. The
  [pool guard](../../migrations/core/000197__worker_pool_claim_scope.sql#L22)
  returns `ARRAY[core.queue_name_for_pool(p_pool)]`.
- [Requeue authority](../../migrations/core/000216__review_checkpoint_requeue.sql#L24)
  is `core.require_run_permission(v.run_id,'run.cancel')`, followed by expected
  version and paused/review-state checks. The request has only expectedVersion
  and reasonCode. [Scheduling](../../migrations/core/000188__resume_parent_cancellation.sql#L461)
  inserts `p.tenant_id,v_new,p.work_item_id,v_old.queue_name,core.queue_job_id(v_new)`
  and publishes `'queueName',v_old.queue_name`. This is source-traced evidence,
  not an executed PostgreSQL requeue regression.
- The [normative cancellation contract](../normative/012-agent-db/04-database-contracts-and-security.md#L458)
  says cancellation "cancels pending work"; the park contract says it
  "requires current attempt/token and a durable wait condition". Cancellation
  changes business lifecycle; park already requires the acquisition to avoid.
  The [global freeze](../../migrations/core/000142__queue_recovery_fence.sql#L9)
  rejects every non-active recovery mode with `permission_denied`.
- Runtime [worker.py:77](https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/src/cogit_runtime/agentdb/worker.py#L77)
  says "Claim at most one attempt and execute its configured agent once."
  Line 95 executes `return await self._run_claimed(claimed)`. A one-poll limit
  does not add business selection or a cross-process exclusion fence.
- Runtime [cohort guidance:146](https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/docs/canonical-worker-cohorts.md#L146)
  requires "The returned claim's tenant and all eight immutable route fields
  must then match the receipt before input retrieval or execution."
  A different worker/pool cannot simply execute a retained dispatch under a new
  route. [Integration guidance:70](https://github.com/osnova-gmbh/cogit-runtime/blob/2e425c794626d7fb8a16c176ef1f4bf2fa1acdd1/docs/agentdb-integration.md#L70)
  says "Completed effects replay from exact committed evidence; an uncertain
  unkeyed effect, model call or tool result stops for reconciliation."
- Invoice [operating guidance:21](https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/AGENTS.md#L21)
  says "Never build a replay route to get past a transient failure." It also
  says "Uncertain outcomes (`unknown`, reconciliation) are never retried by
  either; they are reconciled" and "Book every invoice through the processor;
  never book by hand and never create a duplicate voucher."
- Invoice [deployment guidance:7](https://github.com/osnova-gmbh/cogit-library/blob/d7009deba5e47a12650f608b39c9af031a091658/packages/cogit-agent-invoice-processor/docs/canonical-local-deployment.md#L7)
  says relocation "does not change invoice identity, approval policy, source
  boundaries, stored documents, provider credentials, or notification replay
  boundaries." Its verification section requires inspecting "completed
  processing identities and booking evidence, not only container health".
  Reading these files did not authorize running their deployment procedures.

### What the regressions assert, and what they do not prove

The [new fixture](../../tests/workspace/mixed-queue-recovery.unit.test.ts#L19)
contains `operatorHold: true`, `operatorHold: true`, `operatorHold: false` in
transport order. These annotations model the operator's requirement; they are
not claimed to be existing persisted hold fields or accounting decisions.

- Lines 70-74 assert
  `expect(result).toMatchObject({ dispatchId: f.items[0]!.dispatchId })`,
  `expect(f.queue.fetch).toHaveBeenCalledOnce()`, the hold vector
  `[true, true, false]`, and `COMMIT`. Production orchestration commits the
  wrong-for-this-recovery item under the assumed queue order.
- Lines 82-83 assert the same claim key returns the first receipt and fetch runs
  once. Six cases at lines 86-89 reject processingId, dispatchId, installationId,
  skip, exclude and eligibleOnly. Membership/tenant and two fencing failure
  cases assert no unauthorized fetch or rollback without a second fetch.
- SQL and transport are doubles. These tests do not establish actual pg-boss
  ordering, SQL authorization, isolation races, immutable audit behavior or
  accounting eligibility. Absence of a supported selective API is established
  by the inspected contract/catalog and implementations, not by mocks alone.
  The blocked-contract conclusion is bounded to those APIs at these commits;
  it is not proof that every future design is impossible.

### Changed code versus proposed authority

Executable changes in PR #389 are test code only: the 12-case synthetic
regression and the exact inventory adjustment from 258 to 259 with the new
filename required. The report is documentation. No production implementation,
API schema, permission, migration, Runtime or invoice code changed.

The minimum **proposed** authority change is an explicit grant to place/release
an exact tenant/installation/work-scoped operator hold using expected versions.
It confers no booking approval, arbitrary worker filtering, pool-wide recovery
power or authority to rewrite history. Whether represented by a new capability
or another explicitly reviewed grant is a contract decision, not an implemented
permission name. Extending existing cancellation authority implicitly is not a
verified safe solution. The transactional and audit obligations listed above
are requirements for that future implementation, not features of this branch.

### Exact results and completion boundary

- Scoped regression: 12/12 passed; existing claim/processing contracts: 19/19
  passed. Build, scoped lint, formatting and diff checks passed.
- Full cloud unit run at code head a96ab668: **1,116 passed, 1 failed**, 87 files
  (86 passed, one failed). The failure is
  `shell-lifecycle.unit.test.ts:300`, "killTree terminates a descendant process
  tree, not just the parent": `expect(pidAlive(grandchild)).toBe(false)` received
  `true`. Isolated rerun: **13 passed, 1 failed**. The test and
  `scripts/process-guard.mjs` have no diff against the original main baseline.
  Unchanged source and green GitHub CI do not establish the failure's root cause.
- [CI run 49624872583](https://github.com/osnova-gmbh/agent-db/actions/runs/49624872583)
  for full head `a96ab6686269b1cc374176955a5a6fe7334df06f` passed unit (1m51s),
  contract (54s), architecture (36s), dependency-audit (23s), and validate (4s).
  Database-integration, object-store, end-to-end and backup-restore were skipped
  by the existing PR workflow. Checks were watched to completion in the foreground
  and rechecked for this decision. The local failure is retained, not suppressed.

The original task explicitly permits this blocked-contract fallback. Its
required deliverables are the concrete invariant, smallest correct change and
synthetic regression evidence; those are supplied. There is no outstanding
implementation claimed as complete and no operational recovery was performed.
A production pg-boss/SQL reproduction and concurrency acceptance tests remain
unperformed; this is an explicit limit of the synthetic evidence, consistent
with the prohibition on applying migrations.

Resident-use prerequisites remain outside the fallback delivery: approving and
implementing the scoped hold contract, isolated concurrency tests and review,
compatible artifact releases and an authorized deployment, checking resident
versions/route/ownership and committed actions, resolving uncertainty, obtaining
independent accounting approval, and verifying provider readback through the
ordinary processor. None is authorized here as a live action. PR #389 remains
draft and must not be interpreted as a runnable recovery release or merge request.

## Decision 3w3jul4h: controlled process-tree comparison

Compared the requested PR head `d0f3d70cdbcea6c009955b36c3f8f86fd34c099e`
with its original default-branch base
`8c2429d41fcf07189934a129abace65cb9e10721` (verified merge base). This is the
unchanged main baseline for this task, not a claim about a newer moving main.
Created fresh detached worktrees, preserving the task branch:

```sh
git worktree add --detach /workspace/t656-process-head d0f3d70cdbcea6c009955b36c3f8f86fd34c099e
git worktree add --detach /workspace/t656-process-base 8c2429d41fcf07189934a129abace65cb9e10721
```

Ran these exact commands in each worktree, head first, then base:

```sh
corepack pnpm install --frozen-lockfile --offline
corepack pnpm build
corepack pnpm exec vitest run --project unit tests/workspace/shell-lifecycle.unit.test.ts
```

A single Python controller passed the same copied `os.environ` to every
subprocess, with `NODE_USE_ENV_PROXY=1` in both. Both used the same cloud machine,
task user, Node v24.22.3, pnpm 10.28.0 and Vitest 4.1.12. Dependencies were
independently installed from the same offline store and frozen lockfile, then
built with the same command. No concurrent test runs or source edits occurred.
Checkout path, revision and execution time necessarily differed; kernel
scheduling was not controlled. Both worktrees remained clean afterward.

[Recorded commands, exits and hashes](t656-process-comparison/results.json)
and complete command output are committed alongside this report.

| Check                           | PR head                     | Original main base          |
| ------------------------------- | --------------------------- | --------------------------- |
| Offline frozen install          | exit 0                      | exit 0                      |
| Build                           | exit 0                      | exit 0                      |
| Same 14-test process-shell file | exit 1; 13 passed, 1 failed | exit 1; 13 passed, 1 failed |
| Failing assertion               | line 300, grandchild alive  | line 300, grandchild alive  |
| Test duration                   | 801 ms                      | 765 ms                      |

Both [head output](t656-process-comparison/head-test.txt) and
[base output](t656-process-comparison/base-test.txt) report:

```text
killTree terminates a descendant process tree, not just the parent
AssertionError: expected true to be false
expect(pidAlive(grandchild)).toBe(false);
```

SHA-256 hashes match between checkouts for the test, process guard, package.json,
lockfile and Vitest configuration. Thus this observed failure is reproducible
without the PR changes under the controlled conditions. This narrows attribution;
it does not diagnose the root cause or prove the failure always occurs. No
lifecycle fix or suppression is introduced. Previous full local unit results
remain 1,116 passed / 1 failed; this comparison is two isolated 14-test runs, not
a rerun of the full suite. The previous 31 scoped passes are unchanged evidence.

### Rechecked fallback and classification of limitations

Re-read the quoted sources in the preceding appendix at the same revisions.
The invariant remains: no supported operator-authorized selective acquisition
can preserve the two external holds while acquiring only the later invoice.
The parser accepts `['poolId']`; claim orchestration fetches that queue and
returns that delivery; requeue writes `v_old.queue_name`; Runtime executes
`self._run_claimed(claimed)`. Cancellation and post-acquisition park do not
supply a pre-acquisition hold. The inspected public catalog provides neither a
versioned operator hold nor an exclusive single-dispatch recovery reservation.

The fixture's `operatorHold` annotations are external requirements, not invented
persisted fields. Its assertions of first-dispatch selection, a single fetch,
`COMMIT`, selector rejection and fenced rollback reproduce the orchestration
failure condition. The Runtime and invoice deployment quotations still require
matching route identity, the ordinary processor, preserved approval policy and
reconciliation of uncertainty. This source argument is bounded to the pinned
upstream code; it is not verification of the private resident installation.

| Disclosed limitation                                     | Effect on blocking-invariant evidence                                                                                                                                                                                                   | Effect on recovery proposal/live use                                                                                                                        |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SQL and transport doubles                                | Empirical proof is limited to orchestration under assumed transport order. They do not prove real pg-boss ordering, SQL authorization or races. The strict selector and retained routing are established separately from actual source. | Real transactional fencing, concurrency, audit and pg-boss acceptance remain unproven.                                                                      |
| Heavy database/stack jobs skipped; no migrations applied | No end-to-end database reproduction is claimed. This does not alter the source-level absence of a selector/hold contract or the queue copied by requeue.                                                                                | PostgreSQL integration and concurrency evidence is required before accepting an implementation.                                                             |
| Synthetic eligibility and external holds                 | The argument is conditional on the specified mixed-queue failure class. No actual invoice's eligibility or durable hold is established.                                                                                                 | Resident state and independent accounting approval must be checked before processing.                                                                       |
| Process-tree test failure                                | Both pinned revisions reproduce it. No demonstrated dependency connects it to the queue contract/parser assertions; local full-suite success is not claimed. Root cause remains unknown.                                                | It is a separate disclosed validation defect, not evidence that a recovery implementation is safe or unsafe.                                                |
| No live deployment/account/provider access               | Source claims are about the inspected upstream revisions, not the resident's installed artifacts or actual ownership.                                                                                                                   | Verify deployed cohort/route, no second live claimant, versions, committed actions, uncertain outcomes and provider readback through authorized procedures. |
| Hold proposal unimplemented and PR draft                 | Does not weaken proof that the current APIs lack the requested operation. The original task explicitly allows this fallback.                                                                                                            | No hold authority, release operation, financial permission or usable recovery capability is delivered. Future implementation/review/release is necessary.   |

The minimum proposed authority is explicit permission to place/release an exact
version-checked tenant/installation/work hold. It must not be inferred from
`run.cancel` or worker membership. Future enforcement must reject conflicting
ownership, serialize claim/publication/requeue, use existing transactional queue
ownership and supported pg-boss operations, retain immutable attributed events,
and preserve worker/lease fences, committed-action reconciliation and independent
accounting approval. This grants no arbitrary worker skip or second booking path.
A Runtime change is not inherently required for the hold design.

This decision adds only documentation and captured test-output evidence. Across
the entire PR, executable changes remain test code and its exact inventory;
there are no production implementation, API/permission/migration, invoice prompt,
Runtime prompt or other prompt changes. Usable invoice recovery remains
unimplemented. No migration, financial write, live grant change, production or
local deployment access, merge, other thread or other agent was used.

The requested controlled comparison is now supplied. No requirement remains
unfinished for the expressly permitted fallback deliverable. The unimplemented
proposal and its resident-use prerequisites are future work, not an assertion
that live recovery is safe or a missing implementation required by this fallback.
