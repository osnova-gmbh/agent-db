# Populated pg-boss cutover

This is an offline, one-way cutover for an existing AgentDb database. The
operator command requires a PostgreSQL superuser because partial row-level
visibility could produce a false zero inventory. Keep the credential in
`AGENTDB_CUTOVER_URL`; do not put it in command arguments or logs. The command
does not accept URL TLS options, so reach a remote database through a secure
local tunnel.

## Before the switch

1. Quiesce new admissions, worker claims and provider dispatches. Keep the old
   API reachable for the checkpoint predrain and keep the old coordinator's
   attempt expiry/reconciliation path running. Do not start the new coordinator.
   Drain active legacy work and action attempts to **terminal lifecycle rows**;
   passage of the lease deadline alone does not change an active row. The old
   coordinator command `core.cmd_expire_stale_work_attempts` fences elapsed
   unbound work attempts and records their retry successor. Expired provider
   authority must pass through the old action expiry/read-back path to `unknown`
   or another durable outcome; never assume an external financial write failed.
   Check `core.work_attempts` and `core.action_attempts` for remaining active,
   unbound rows. Resolve any residual before stopping the old coordinator.
2. Run the Library `drain-uploaded --apply` operation until no discovery
   checkpoint has a saved `source_artifact`. This preserves an already uploaded
   attachment even if Gmail can no longer provide it. Register mailbox sources
   only after this drain; registration rejects a pending uploaded source.
3. Stop the old coordinator and API admission traffic. Deploy the additive core and queue migrations
   through `000145__provider_consume_freeze_guard`, keeping
   `queue_cutover_state.enabled=false`.
4. Build the AgentDb packages, set `AGENTDB_CUTOVER_URL` in the operator shell,
   then run `node scripts/queue-cutover.mjs inventory`. Review all state counts,
   active attempts, old jobs and published outbox rows without evidence.

## Migrate and enable

Run `node scripts/queue-cutover.mjs apply` until it reports `finished:true`.
Each step is one database transaction: it cancels the old live job, carries
forward consumed attempts and the effective processing retry policy, binds one
new pg-boss job to the durable business transition, and repairs outbox
evidence. A failed queue send rolls the step back. Repeating `apply` or
restarting the command is safe; it does not allocate another job for a bound
transition. The command stops after 1,000 steps per invocation.

Review `inventory` again. Confirm zero unbound runnable dispatches and actions,
scheduled timers, active legacy attempts, pending legacy publications, live
`agentdb.work` jobs, published outbox rows without evidence, and uploaded
discovery checkpoints. Confirm exhausted work and uncertain provider actions
have visible review or reconciliation state. Run
`node scripts/queue-cutover.mjs enable` only after these checks. It locks the
relevant tables, repeats the zero checks, sets the cutover flag and asserts
readiness in one transaction. Start the queue-backed API/coordinator and new
workers only after `enable` succeeds.

The operator migrates only the latest eligible work dispatch. Older dispatches
are fenced as obsolete. Processing `attempts` is the effective consumed
counter, including prior policy refunds; generic work counts attempts across
its root work lineage. Completed, paused and review-required processing gets
no job. A provider action with an unknown or previously consumed dispatch
authority gets a reconciliation job, never a fresh financial write. Existing
tenant, intake receipt, PDF content, action idempotency, Gmail source/event and
discovery checkpoint identities stay in core tables; no pg-boss row becomes an
identity source.

## Interruption and rollback

If a step fails, leave producers stopped, fix the cause, inspect inventory and
repeat `apply`. Do not restart old claimers after a partial cutover: old jobs
may already be cancelled and new jobs bound. If `enable` or a later deployment
fails, stop new delivery and reconcile active/uncertain business effects before
resuming. A database rollback requires an explicit restoration plan for both
core state and pg-boss jobs; changing only `queue_cutover_state.enabled` is not
a rollback.
