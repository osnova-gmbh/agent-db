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
then release compatible server/client/runtime artifacts. Resident recovery must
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
