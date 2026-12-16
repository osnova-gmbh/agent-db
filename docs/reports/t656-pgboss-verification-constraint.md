# Decision 63phbqhc: real pg-boss verification preflight

**Result: real pg-boss experiment NOT RUN.** The existing cold/reuse/spike
entrypoints require schema migration on setup. The task explicitly preserves
"No application of migrations", including this isolated verification. No
schema installer, database connection, Compose startup/reset, job mutation,
financial operation or real account was invoked. This is a source-inspected
constraint result, not a passed or failed database test.

Inspected AgentDb head `860d87b2a272cf38b470dddc7b66875a1735a39e`, unchanged
base `8c2429d41fcf07189934a129abace65cb9e10721`; the Runtime and Library siblings
remain locally available at the revisions in the main report. Changes for this
decision are documentation and captured source-inspection output only. Existing
test code, production implementation, permissions, migrations and prompts remain
unchanged. The proposed hold contract remains unapproved and unimplemented.

## Existing harness call paths and concrete blockers

The existing `durable-processing.postgres.test.ts` calls
`startClaimMaterializationStack` in beforeAll. That delegates through
`startWorkLineageStack` and `startActionArtifactStack` to `startQueryWaitStack`.
The inspected paths have the following behavior:

| Path                         | Actual source behavior                                                                                                                                                                                                                                             | Why it was not invoked                                                                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Cold stack                   | [query-wait-stack.helpers.ts:346](../../tests/workspace/query-wait-stack.helpers.ts#L346) enters `if (!pilot)`; line 423 calls `runCoreMigrations(repoRoot, migrationConfig, { mode: 'up' })`, line 446 calls `installQueueSchema`.                                | Bootstrapping the fresh disposable database applies core and pg-boss migrations. Isolation does not waive the prohibition.                                                                                                                                                           |
| Reused baseline              | [global setup](../../tests/workspace/postgres-baseline.setup.ts#L4) calls `startPostgresBaseline()`. [Bootstrap:77](../../tests/workspace/postgres-baseline.bootstrap.ts#L76) calls `runCoreMigrations(...,{ mode: 'up' })`, then `installQueueSchema` at line 82. | Reuse migrates once before cloning; it is not a no-migration startup mode.                                                                                                                                                                                                           |
| Clone optimization           | [acquirePilotDatabase](../../tests/workspace/postgres-baseline.context.ts#L20) takes only Vitest's injected baseline; [createPilotDatabase](../../tests/workspace/postgres-baseline.helpers.ts#L105) clones its `agentdb` template.                                | Cloning avoids reapplying migrations per test, but the normal global setup first installs that template. No identified, already migrated, task-owned baseline/descriptor was supplied for this decision. We did not search for or connect to live/local deployments as a substitute. |
| Existing-container opt-in    | [existing-postgres.setup.ts:20](../../tests/workspace/existing-postgres.setup.ts#L20) overrides only Compose reset/up/query, not migration functions.                                                                                                              | `AGENTDB_TEST_EXISTING_POSTGRES=1` is not a no-migration switch; the cold-stack migration calls remain. It also reads private local Compose configuration, which was not used.                                                                                                       |
| Vendor-only capability proof | [context.mjs:76](../../scripts/pgboss-proof/context.mjs#L76) calls `installQueueSchema`; the helper then installs its own core fixture.                                                                                                                            | Vendor schema installation is still migration, and its miniature receipt fixture is not the AgentDb processing/requeue authority contract.                                                                                                                                           |
| pg-boss spike                | [pgboss-spike.mjs:123](../../scripts/pgboss-spike.mjs#L120) sets `migrate: true`, `createSchema: true`, then calls `owner.start()`.                                                                                                                                | This is not a migration-free way to demonstrate ordering. It also does not exercise AgentDb requeue or public authority.                                                                                                                                                             |

The shared [queue installer](../../packages/queue-boundary/src/install.ts#L46)
constructs pg-boss with `migrate: true`, `createSchema: true`, then executes
`await boss.start()`. In contrast, the ordinary
[production adapter](../../packages/queue-pgboss/src/internal/adapter.ts#L7)
uses `migrate: false`, `createSchema: false`: runtime consumption is not itself
forbidden, but it requires an installed, identified disposable schema. None was
provided through a migration-free path of this existing harness. This is not a
claim that real pg-boss testing is impossible in every environment.

A second independent restriction rules out the existing targeted-claim helper:
[claimDispatch](../../tests/workspace/work-lineage-settlement-kind.helpers.ts#L94)
wraps the ordinary HTTP claim in `stack.withOnlyFixtureDispatch(...)`.
[That helper](../../tests/workspace/query-wait-stack.helpers.ts#L633) says:
"Worker claims are deliberately untargeted" and "temporarily defer them".
It directly executes `UPDATE pgboss.job ... SET start_after=...` for the other
jobs (lines 663-666), then restores them (line 682). Such job-row edits are
explicitly prohibited by this task, even in this proposed synthetic experiment.
They would also remove the very mixed-queue condition being investigated.
**This test helper is not an existing authorized public recovery API.**

## Commands and recorded outcomes

Executed source inspection only (all relevant excerpts, line numbers and a
completion result are in [t656-pgboss-inspection.txt](t656-pgboss-inspection.txt)):

```sh
nl -ba tests/workspace/postgres-baseline.bootstrap.ts | sed -n '70,86p;99,108p'
nl -ba tests/workspace/query-wait-stack.helpers.ts | sed -n '348,455p;630,689p'
cat packages/queue-boundary/src/install.ts | sed -n '44,72p'
nl -ba tests/workspace/existing-postgres.setup.ts | head -29
cat scripts/pgboss-proof/context.mjs | head -90
sed -n '114,131p' scripts/pgboss-spike.mjs
```

The committed capture was generated with Python standard-library `Path.read_text`
and numbered line slices; it imports no fixture/test/pg-boss module. Source reads
completed, exit 0. No database or application API request was executed.

The following candidate commands were **not run**, because their setup crosses
the boundary before test bodies execute:

```sh
corepack pnpm exec vitest run --project postgres-reuse tests/workspace/durable-processing.postgres.test.ts
AGENTDB_FIXTURE_PILOT_MODE=cold corepack pnpm exec vitest run --config vitest.postgres-reuse.config.ts tests/workspace/durable-processing.postgres.test.ts
node scripts/pgboss-capability-proof.mjs
node scripts/pgboss-spike.mjs
```

These existing suites are not presented as an exact three-job regression. No
new unexecuted PostgreSQL test is counted as coverage. Manually copying migration
DDL, bootstrapping a fresh vendor schema, bypassing global setup or reusing an
unidentified deployment would not establish a compliant experiment. Neither
migration prohibition nor direct-job-write prohibition was relaxed.

## Which conclusions remain supported

| Requested observation                 | Supported evidence now                                                                                                                                                                                                                                                                                                                                            | Explicit limit                                                                                                                                                                                                                                        |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ordinary mixed-queue claim ordering   | The retained synthetic fixture presents two held annotations then one eligible annotation; production orchestration returns the first fixture delivery. The actual adapter calls supported pg-boss fetch without an item selector.                                                                                                                                | **No real pg-boss ordering demonstration.** Fixture order does not prove vendor ordering, equal-priority scheduling or concurrency.                                                                                                                   |
| Requeue queue ownership               | [Migration 216:24](../../migrations/core/000216__review_checkpoint_requeue.sql#L24) checks tenant run.cancel authority, expected version, paused/review state and managed-decision blockers. [Migration 188:461](../../migrations/core/000188__resume_parent_cancellation.sql#L457) writes `v_old.queue_name`; line 467 publishes `'queueName',v_old.queue_name`. | Source-traced retained queue, **not an executed PostgreSQL requeue test**. No claim about runtime locking or actual stored jobs.                                                                                                                      |
| Existing safe selective API           | [Strict parser:151](../../packages/contracts/src/query-run.ts#L148): `assertExactKeys(record, ['poolId']);`. The inspected public operation catalog has no operator hold/reservation; requeue keeps ownership, cancel changes business lifecycle, park requires an attempt and global freeze blocks all queue mutations.                                          | No supported existing public operation was found that satisfies the stated holds-preserving selection contract at the inspected revisions. This is a contract/source conclusion, not an exhaustive live API experiment or proof about future designs. |
| Transactional safety of proposed hold | No implementation was added; the concrete proposal states required fences and acceptance tests.                                                                                                                                                                                                                                                                   | **No transactional-safety, audit, race, financial-approval or live-recovery proof.** Real acceptance remains future work.                                                                                                                             |

Transaction binding also resolves ownership from canonical state, rather than a
caller-supplied queue: [migration 120:66](../../migrations/core/000120__queue_transaction_capture.sql#L66)
selects `COALESCE(r.pool_id,w.pool_id)`, computes `core.queue_name_for_pool(v_pool)`
and writes `queue_name=v_name`. Migration 140 wraps that base for attempt budgets;
[migration 143:61](../../migrations/core/000143__worker_queue_freeze_guards.sql#L61)
adds the freeze guard. [bind-new.ts:65](../../packages/database/src/queue-delivery/bind-new.ts#L65)
uses those targets and the supported queue send/bind path. Thus requeue's initial
copy is followed by canonical pool binding, not a selectable alternate owner.
The [strict requeue schema](../../packages/contracts/src/schema/processing-schemas.ts#L130)
accepts only expectedVersion and reasonCode. This trace strengthens the ownership
argument but still does not constitute a real SQL test.

The original fallback remains supported as a bounded source-contract argument
plus the existing synthetic orchestration regression. The missing real experiment
limits its empirical strength; it does not add a selector or hold grant to the
inspected contract. Runtime still executes the returned claim; route/cohort
checks and invoice deployment/approval/reconciliation rules remain unchanged.
The main report retains their pinned quotations and sibling-source limits.

Existing evidence is not relabeled: 31 scoped passes (12 new, 19 contracts);
full local suite 1,116 passed / 1 process-tree failure, root cause unknown;
head/base attribution comparison each 13 passed / 1 failed. Previous final-head
CI 49637536633 at 860d87b2 passed active checks, with heavy database/stack jobs
skipped. None proves real pg-boss behavior for this scenario.

Usable invoice recovery remains unimplemented. This decision's permitted
constraint-documentation outcome is supplied; actual ordering and SQL-requeue
execution remain unperformed under the preserved prohibition. No request to
approve new authority, apply migrations, deploy or perform live recovery follows
from this report. Future resident-use prerequisites remain outside the fallback.
