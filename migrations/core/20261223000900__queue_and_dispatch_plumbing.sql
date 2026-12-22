-- Queue and dispatch plumbing on the PostgreSQL 17 baseline.
--
-- The baseline dropped the SQL functions that bind new work, timers and action transitions
-- to pg-boss jobs inside the producing transaction, the action review queue, and three
-- coordinator maintenance sweeps. The TypeScript callers still use them
-- (queue-delivery/bind-new.ts, action-queue.ts, timer-queue.ts, action-review.ts and the
-- coordinator commands coordinator.queue.project_failed, coordinator.actions.release_dead
-- and coordinator.artifacts.claim_orphans), so every call failed with
-- "function ... does not exist". Each function below is ported from its last pre-baseline
-- definition and adapted to the baseline:
--   * a dispatch is its work item: work_items.job_id is the pg-boss job, and the single
--     logical service queue of the run's definition is work_items.queue_name;
--   * "created by this transaction" is the tuple xmin of the current top-level
--     transaction, as in core.queue_bind_transaction_job, together with the
--     agentdb.queue_transaction_nonce the queue callers set;
--   * a timer is a waits row (wait_kind 'timer', status 'waiting', wake_at); its job is
--     waits.job_id, and the timer id the callers pass is the wait id;
--   * request context comes from transaction-local GUCs; a coordinator transaction has no
--     scope and sees all tenants through a transaction-local platform scope that each
--     function restores before it returns;
--   * events are plain core.events rows written by core.record_tenant_event.
--
-- The baseline action model has no queue producer. Its lifecycle has no dispatching,
-- unknown, reconciliation_required or retry_authorized state, action_attempts carry no
-- pg-boss binding, actions carry no current attempt, and no baseline command moves an
-- action into a runnable state. The binding tables are restored with their readers,
-- binders and the review queue, but nothing creates a binding yet: the restoration of the
-- action commands must add the producer together with the provider claim. Until then the
-- coordinator action queues stay empty, and the four functions that would claim, settle
-- or release such a delivery (queue_claim_action_delivery, queue_record_action_delivery,
-- queue_action_delivery_target, queue_release_dead_action_delivery) are not restored:
-- each needs a provider attempt bound to a job, and the baseline has none.
--
-- queue_run_cancel_jobs and queue_finalize_run_cancel belong to the run cancellation
-- restoration (migration 20261223000300), which also restores core.cmd_cancel_run.

------------------------------------------------------------------------------
-- 0. Event helper
------------------------------------------------------------------------------

-- A flat core.events row carrying the ids the event is about (the numbered schema's
-- attributed events), written by the caller's principal and request id.
CREATE FUNCTION core.record_queue_event(p_tenant uuid, p_type text, p_payload jsonb,
  p_case uuid, p_task uuid, p_run uuid, p_work_item uuid, p_action uuid, p_cause uuid)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_event uuid := gen_random_uuid();
BEGIN
  INSERT INTO core.events (tenant_id, event_id, event_type, case_id, task_id, run_id,
    work_item_id, action_id, actor_principal_id, request_id, causation_event_id, payload,
    payload_sha256)
  VALUES (p_tenant, v_event, p_type, p_case, p_task, p_run, p_work_item, p_action,
    core.current_principal_id(), nullif(current_setting('agentdb.request_id', true), ''),
    p_cause, p_payload, sha256(convert_to(p_payload::text, 'UTF8')));
  RETURN v_event;
END;
$$;
ALTER FUNCTION core.record_queue_event(uuid, text, jsonb, uuid, uuid, uuid, uuid, uuid, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_queue_event(uuid, text, jsonb, uuid, uuid, uuid, uuid, uuid, uuid)
  FROM PUBLIC;

------------------------------------------------------------------------------
-- 1. Work created by a queue transaction
------------------------------------------------------------------------------

-- 000120 + 000140 + 000143: the unbound queued work this transaction inserted.
CREATE FUNCTION core.queue_transaction_targets()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  prior text := current_setting('agentdb.scope', true);
  item core.work_items;
  targets jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF nullif(current_setting('agentdb.queue_transaction_nonce', true), '') IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'queue transaction');
  END IF;
  IF t IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  FOR item IN SELECT * FROM core.work_items
      WHERE (t IS NULL OR tenant_id = t) AND xmin = pg_current_xact_id()::xid
        AND lifecycle = 'queued' AND job_id IS NULL
      ORDER BY work_item_id FOR UPDATE LOOP
    IF item.attempt_count >= item.max_attempts THEN
      PERFORM core.fail_closed('invalid_transition', 'attempt budget');
    END IF;
    IF item.available_at = 'infinity'::timestamptz THEN
      PERFORM core.fail_closed('invalid_transition', 'dispatch due time');
    END IF;
    targets := targets || jsonb_build_array(jsonb_build_object(
      'dispatchId', item.work_item_id, 'queueName', item.queue_name,
      'businessKey', 'work:' || item.work_item_id::text,
      'retryLimit', item.max_attempts - item.attempt_count - 1, 'retryDelay', 60,
      'startAfter', CASE WHEN item.available_at <= clock_timestamp() THEN NULL
        ELSE item.available_at END));
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN targets;
END;
$$;
ALTER FUNCTION core.queue_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_transaction_targets()
  TO agentdb_queue_api, agentdb_queue_coordinator;

-- 000321/000322 priority for every target above. A worker park keeps the baseline path;
-- any other queue transaction may rank only unbound work it inserted itself.
CREATE OR REPLACE FUNCTION core.queue_transaction_fair_priority(p_dispatch uuid)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  prior text := current_setting('agentdb.scope', true);
  item core.work_items;
  backlog bigint;
  seconds bigint;
BEGIN
  IF core.current_scope() IS DISTINCT FROM 'worker'
     AND nullif(current_setting('agentdb.queue_transaction_nonce', true), '') IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'scope');
  END IF;
  IF t IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  SELECT * INTO item FROM core.work_items
   WHERE (t IS NULL OR tenant_id = t) AND work_item_id = p_dispatch
     AND xmin=pg_current_xact_id()::xid AND lifecycle='queued' AND job_id IS NULL;
  IF NOT FOUND THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;
  SELECT count(*) INTO backlog FROM core.work_items
   WHERE tenant_id = item.tenant_id AND queue_name = item.queue_name
     AND work_item_id <> item.work_item_id AND lifecycle IN ('queued', 'claimed')
     AND job_id IS NOT NULL;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  seconds := GREATEST(0, floor(extract(epoch FROM clock_timestamp() - timestamptz '2026-01-01 00:00:00+00')))::bigint;
  RETURN -LEAST(seconds + 60 * backlog, 2147483647)::integer;
END;
$$;
GRANT EXECUTE ON FUNCTION core.queue_transaction_fair_priority(uuid) TO agentdb_queue_coordinator;

-- 000120 + 000143: bind the job sent for a target above. The worker park child keeps the
-- baseline rule; other work must be unbound work inserted by this queue transaction, and
-- the job must be the one just sent for it.
CREATE OR REPLACE FUNCTION core.queue_bind_transaction_job(p_dispatch uuid,p_job uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid := core.current_tenant_id();
  prior text := current_setting('agentdb.scope', true);
  item core.work_items;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF core.current_scope() = 'worker' THEN
    UPDATE core.work_items i SET job_id=p_job,updated_at=clock_timestamp()
      FROM core.work_attempts a
      WHERE i.tenant_id=t AND i.work_item_id=p_dispatch
        AND i.xmin=pg_current_xact_id()::xid AND i.lifecycle='queued' AND i.job_id IS NULL AND p_job IS NOT NULL
        AND a.tenant_id=i.tenant_id AND a.work_item_id=i.parent_work_item_id AND a.run_id=i.run_id
        AND a.attempt_id=nullif(current_setting('agentdb.attempt_id',true),'')::uuid AND a.lifecycle='parked';
    IF FOUND THEN RETURN; END IF;
  END IF;
  IF nullif(current_setting('agentdb.queue_transaction_nonce', true), '') IS NULL OR p_job IS NULL THEN
    PERFORM core.fail_closed('invalid_transition','park dispatch');
  END IF;
  IF t IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  SELECT * INTO item FROM core.work_items
   WHERE (t IS NULL OR tenant_id = t) AND work_item_id = p_dispatch
     AND xmin=pg_current_xact_id()::xid AND lifecycle='queued' AND job_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('invalid_transition','new dispatch');
  END IF;
  IF NOT EXISTS (SELECT FROM pgboss.job j WHERE j.id=p_job AND j.name=item.queue_name
      AND j.data->>'dispatchId'=p_dispatch::text AND j.state IN ('created','retry')) THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('not_found','queue job');
  END IF;
  UPDATE core.work_items SET job_id=p_job,updated_at=clock_timestamp()
   WHERE tenant_id=item.tenant_id AND work_item_id=p_dispatch;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
END;
$$;
GRANT EXECUTE ON FUNCTION core.queue_bind_transaction_job(uuid,uuid) TO agentdb_queue_coordinator;

------------------------------------------------------------------------------
-- 2. Timers: a time wait bound to one delayed pg-boss job
------------------------------------------------------------------------------

ALTER TABLE core.waits ADD COLUMN job_id uuid UNIQUE;

-- 000139 + 000143: the unbound scheduled time waits this transaction wrote.
CREATE FUNCTION core.queue_timer_transaction_targets()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  prior text := current_setting('agentdb.scope', true);
  w core.waits;
  targets jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF nullif(current_setting('agentdb.queue_transaction_nonce', true), '') IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'timer transaction');
  END IF;
  IF t IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  FOR w IN SELECT * FROM core.waits
      WHERE (t IS NULL OR tenant_id = t) AND xmin = pg_current_xact_id()::xid
        AND wait_kind = 'timer' AND status = 'waiting' AND wake_at IS NOT NULL AND job_id IS NULL
      ORDER BY wake_at, wait_id FOR UPDATE LOOP
    targets := targets || jsonb_build_array(jsonb_build_object(
      'tenantId', w.tenant_id, 'timerId', w.wait_id, 'waitId', w.wait_id,
      'queueName', 'agentdb.timer', 'startAfter', w.wake_at));
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN targets;
END;
$$;
ALTER FUNCTION core.queue_timer_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_timer_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_timer_transaction_targets()
  TO agentdb_queue_api, agentdb_queue_coordinator;

-- 000139 + 000143
CREATE FUNCTION core.queue_bind_timer_job(p_tenant uuid, p_timer uuid, p_job uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  prior text := current_setting('agentdb.scope', true);
  w core.waits;
  job record;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF nullif(current_setting('agentdb.queue_transaction_nonce', true), '') IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'timer transaction');
  END IF;
  IF t IS NOT NULL AND t IS DISTINCT FROM p_tenant THEN
    PERFORM core.fail_closed('not_found', 'timer binding');
  END IF;
  IF t IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  SELECT * INTO w FROM core.waits
   WHERE tenant_id = p_tenant AND wait_id = p_timer AND xmin = pg_current_xact_id()::xid
     AND wait_kind = 'timer' AND status = 'waiting' AND job_id IS NULL
   FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('not_found', 'timer binding');
  END IF;
  SELECT * INTO job FROM pgboss.job WHERE id = p_job AND name = 'agentdb.timer' FOR UPDATE;
  IF job.id IS NULL OR job.state NOT IN ('created', 'retry')
     OR job.data->>'tenantId' IS DISTINCT FROM p_tenant::text
     OR job.data->>'timerId' IS DISTINCT FROM p_timer::text
     OR job.data->>'waitId' IS DISTINCT FROM w.wait_id::text THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('invalid_transition', 'timer job binding');
  END IF;
  UPDATE core.waits SET job_id = p_job WHERE tenant_id = p_tenant AND wait_id = p_timer;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
END;
$$;
ALTER FUNCTION core.queue_bind_timer_job(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_timer_job(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_timer_job(uuid, uuid, uuid)
  TO agentdb_queue_api, agentdb_queue_coordinator;

-- 000139 + 000142 + 000210. The 000210 wrapper also re-checked wait continuations through
-- wait_requirements, which the baseline removed; resume stays explicit.
CREATE FUNCTION core.queue_release_timer(p_tenant uuid, p_timer uuid, p_wait uuid,
  p_job uuid, p_retry integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior text := current_setting('agentdb.scope', true);
  w core.waits;
  job record;
BEGIN
  PERFORM core.queue_require_recovery_active();
  SELECT * INTO job FROM pgboss.job WHERE id = p_job AND name = 'agentdb.timer' FOR UPDATE;
  IF job.id IS NULL OR job.state <> 'active'
     OR job.retry_count IS DISTINCT FROM p_retry
     OR job.data->>'tenantId' IS DISTINCT FROM p_tenant::text
     OR job.data->>'timerId' IS DISTINCT FROM p_timer::text
     OR job.data->>'waitId' IS DISTINCT FROM p_wait::text
     OR clock_timestamp() >= job.started_on + job.expire_seconds * interval '1 second'
     OR (job.heartbeat_seconds IS NOT NULL AND
       clock_timestamp() >= job.heartbeat_on + job.heartbeat_seconds * interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt', 'timer delivery');
  END IF;
  IF p_timer IS DISTINCT FROM p_wait THEN PERFORM core.fail_closed('not_found', 'bound timer'); END IF;
  PERFORM core.require_active_tenant(p_tenant);
  PERFORM set_config('agentdb.scope', 'platform', true);
  SELECT * INTO w FROM core.waits WHERE tenant_id = p_tenant AND wait_id = p_wait FOR UPDATE;
  IF w.wait_id IS NULL OR w.job_id IS DISTINCT FROM p_job THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('not_found', 'bound timer');
  END IF;
  IF w.status <> 'waiting' THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    RETURN jsonb_build_object('fired', false);
  END IF;
  IF w.wait_kind <> 'timer' OR w.wake_at IS NULL OR w.wake_at > core.now_utc() THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('invalid_transition', 'timer not due');
  END IF;
  UPDATE core.waits SET status = 'expired'
   WHERE tenant_id = p_tenant AND wait_id = p_wait AND status = 'waiting';
  PERFORM core.record_queue_event(p_tenant, 'timer.fired', jsonb_build_object('waitId', p_wait),
    w.case_id, w.task_id, w.run_id, NULL, NULL, NULL);
  PERFORM core.record_queue_event(p_tenant, 'wait.expired', jsonb_build_object('waitId', p_wait),
    w.case_id, w.task_id, w.run_id, NULL, NULL, NULL);
  IF w.case_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = p_tenant
      AND case_id = w.case_id AND status = 'waiting') THEN
    UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = core.now_utc()
     WHERE tenant_id = p_tenant AND case_id = w.case_id AND lifecycle = 'waiting';
  END IF;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN jsonb_build_object('fired', true);
END;
$$;
ALTER FUNCTION core.queue_release_timer(uuid, uuid, uuid, uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_timer(uuid, uuid, uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_release_timer(uuid, uuid, uuid, uuid, integer)
  TO agentdb_queue_coordinator;

------------------------------------------------------------------------------
-- 3. Action transitions bound to pg-boss jobs
------------------------------------------------------------------------------

-- 000124. Baseline lifecycle words: a dispatch job serves 'prepared' and 'approved', a
-- review job serves 'review_required' (the former 'awaiting_approval'). The baseline has
-- no reconciliation state, so no reconcile transition is ever runnable.
CREATE TABLE core.action_queue_jobs (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  action_id uuid NOT NULL,
  kind text NOT NULL,
  transition_version bigint NOT NULL,
  queue_name text NOT NULL,
  pgboss_job_id uuid UNIQUE,
  queue_transaction_nonce uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, action_id, kind, transition_version),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id),
  CONSTRAINT action_queue_jobs_kind_check CHECK (kind IN ('dispatch', 'reconcile', 'review')),
  CONSTRAINT action_queue_jobs_version_check CHECK (transition_version >= 1)
);
ALTER TABLE core.action_queue_jobs OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_queue_jobs FROM PUBLIC;
SELECT core.apply_forced_rls('core.action_queue_jobs');
CREATE POLICY action_queue_jobs_isolation ON core.action_queue_jobs
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE FUNCTION core.action_queue_runnable(p_kind text, p_lifecycle text)
RETURNS boolean
LANGUAGE sql IMMUTABLE
SET search_path = pg_catalog
AS $$
  SELECT (p_kind = 'dispatch' AND p_lifecycle IN ('prepared', 'approved'))
      OR (p_kind = 'review' AND p_lifecycle = 'review_required');
$$;
ALTER FUNCTION core.action_queue_runnable(text, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.action_queue_runnable(text, text) FROM PUBLIC;

-- 000124 + 000143
CREATE FUNCTION core.queue_action_transaction_targets()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  nonce uuid := nullif(current_setting('agentdb.queue_transaction_nonce', true), '')::uuid;
  prior text := current_setting('agentdb.scope', true);
  q core.action_queue_jobs;
  targets jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF nonce IS NULL THEN PERFORM core.fail_closed('permission_denied', 'action transaction'); END IF;
  IF core.current_tenant_id() IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  FOR q IN SELECT j.* FROM core.action_queue_jobs j
      JOIN core.actions a ON a.tenant_id = j.tenant_id AND a.action_id = j.action_id
      WHERE j.queue_transaction_nonce = nonce AND j.pgboss_job_id IS NULL
        AND core.action_queue_runnable(j.kind, a.lifecycle)
      ORDER BY j.action_id, j.transition_version FOR UPDATE OF j LOOP
    targets := targets || jsonb_build_array(jsonb_build_object(
      'tenantId', q.tenant_id, 'actionId', q.action_id, 'kind', q.kind,
      'transitionVersion', q.transition_version::text, 'queueName', q.queue_name,
      'businessKey', 'action:' || q.action_id::text, 'retryLimit', 2, 'retryDelay', 60));
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN targets;
END;
$$;
ALTER FUNCTION core.queue_action_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_transaction_targets()
  TO agentdb_queue_api, agentdb_queue_coordinator;

-- 000321 + 000322: aged tenant-fair priority, counting the tenant's other waiting actions.
CREATE FUNCTION core.queue_action_fair_priority(p_tenant uuid, p_action uuid, p_kind text,
  p_version bigint)
RETURNS integer
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  nonce uuid := nullif(current_setting('agentdb.queue_transaction_nonce', true), '')::uuid;
  prior text := current_setting('agentdb.scope', true);
  waiting bigint;
  tag bigint;
BEGIN
  IF nonce IS NULL THEN PERFORM core.fail_closed('permission_denied', 'action transaction'); END IF;
  IF core.current_tenant_id() IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  PERFORM 1 FROM core.action_queue_jobs
   WHERE tenant_id = p_tenant AND action_id = p_action AND kind = p_kind
     AND transition_version = p_version AND queue_transaction_nonce = nonce
     AND pgboss_job_id IS NULL;
  IF NOT FOUND THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('not_found', 'action transition');
  END IF;
  SELECT count(*) INTO waiting FROM (
    SELECT 1 FROM core.actions a WHERE a.tenant_id = p_tenant AND a.action_id <> p_action
      AND core.action_queue_runnable(p_kind, a.lifecycle) LIMIT 10000) w;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  tag := GREATEST(floor(extract(epoch FROM clock_timestamp()))::bigint - 1767225600, 0) + 60 * waiting;
  IF tag > 2147483647 THEN PERFORM core.fail_closed('validation_failed', 'queue priority'); END IF;
  RETURN -tag::integer;
END;
$$;
ALTER FUNCTION core.queue_action_fair_priority(uuid, uuid, text, bigint) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_fair_priority(uuid, uuid, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_fair_priority(uuid, uuid, text, bigint)
  TO agentdb_queue_api, agentdb_queue_coordinator;

-- 000124 + 000143. The baseline shared outbox carries no action publication to retire.
CREATE FUNCTION core.queue_bind_action_job(p_tenant uuid, p_action uuid, p_kind text,
  p_version bigint, p_job uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  nonce uuid := nullif(current_setting('agentdb.queue_transaction_nonce', true), '')::uuid;
  prior text := current_setting('agentdb.scope', true);
  q core.action_queue_jobs;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF nonce IS NULL THEN PERFORM core.fail_closed('permission_denied', 'action transaction'); END IF;
  IF core.current_tenant_id() IS NULL THEN PERFORM set_config('agentdb.scope', 'platform', true); END IF;
  SELECT * INTO q FROM core.action_queue_jobs
   WHERE tenant_id = p_tenant AND action_id = p_action AND kind = p_kind
     AND transition_version = p_version AND queue_transaction_nonce = nonce FOR UPDATE;
  IF q.action_id IS NULL OR q.pgboss_job_id IS NOT NULL THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('not_found', 'action transition');
  END IF;
  IF NOT EXISTS (SELECT FROM pgboss.job j WHERE j.id = p_job AND j.name = q.queue_name
      AND j.state IN ('created', 'retry') AND j.data->>'tenantId' = p_tenant::text
      AND j.data->>'actionId' = p_action::text AND j.data->>'kind' = p_kind
      AND j.data->>'transitionVersion' = p_version::text) THEN
    PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
    PERFORM core.fail_closed('not_found', 'action queue job');
  END IF;
  UPDATE core.action_queue_jobs SET pgboss_job_id = p_job, queue_transaction_nonce = NULL
   WHERE tenant_id = p_tenant AND action_id = p_action AND kind = p_kind
     AND transition_version = p_version;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
END;
$$;
ALTER FUNCTION core.queue_bind_action_job(uuid, uuid, text, bigint, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_action_job(uuid, uuid, text, bigint, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_action_job(uuid, uuid, text, bigint, uuid)
  TO agentdb_queue_api, agentdb_queue_coordinator;

------------------------------------------------------------------------------
-- 4. Action review queue (one queue per tenant, separate approver principal)
------------------------------------------------------------------------------

-- 000132: durable claim and decision receipts.
CREATE TABLE core.action_review_claims (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  request_key text NOT NULL,
  action_id uuid NOT NULL,
  transition_version bigint NOT NULL,
  job_id uuid NOT NULL,
  retry_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, principal_id, request_key),
  UNIQUE (job_id, retry_count),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id)
);
ALTER TABLE core.action_review_claims OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_review_claims FROM PUBLIC;
SELECT core.apply_forced_rls('core.action_review_claims');
CREATE POLICY action_review_claims_isolation ON core.action_review_claims
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.action_review_decisions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  request_key text NOT NULL,
  request_hash bytea NOT NULL,
  job_id uuid NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, principal_id, request_key),
  CONSTRAINT action_review_decisions_hash_check CHECK (octet_length(request_hash) = 32)
);
ALTER TABLE core.action_review_decisions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_review_decisions FROM PUBLIC;
SELECT core.apply_forced_rls('core.action_review_decisions');
CREATE POLICY action_review_decisions_isolation ON core.action_review_decisions
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- 000133: a review job retired by an ordinary action transition is cancelled through
-- pg-boss in the same queue transaction.
CREATE TABLE core.action_review_cancellations (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  action_id uuid NOT NULL,
  job_id uuid PRIMARY KEY,
  queue_name text NOT NULL,
  queue_transaction_nonce uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  FOREIGN KEY (tenant_id, action_id) REFERENCES core.actions (tenant_id, action_id)
);
ALTER TABLE core.action_review_cancellations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.action_review_cancellations FROM PUBLIC;
SELECT core.apply_forced_rls('core.action_review_cancellations');
CREATE POLICY action_review_cancellations_isolation ON core.action_review_cancellations
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- 000133. Once the queue cutover is enabled (core.queue_cutover_state, migration
-- 20261223000100), retiring a bound review job outside a queue transaction is refused.
CREATE FUNCTION core.capture_action_review_cancellation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  q core.action_queue_jobs;
  nonce uuid := nullif(current_setting('agentdb.queue_transaction_nonce', true), '')::uuid;
BEGIN
  IF OLD.lifecycle <> 'review_required' OR NEW.lifecycle = 'review_required' THEN
    RETURN NULL;
  END IF;
  SELECT * INTO q FROM core.action_queue_jobs
   WHERE tenant_id = NEW.tenant_id AND action_id = NEW.action_id
     AND kind = 'review' AND transition_version = OLD.version;
  IF q.pgboss_job_id IS NULL OR
     nullif(current_setting('agentdb.review_settlement_job_id', true), '')::uuid
       IS NOT DISTINCT FROM q.pgboss_job_id THEN
    RETURN NULL;
  END IF;
  IF nonce IS NULL THEN
    IF EXISTS (SELECT FROM core.queue_cutover_state WHERE singleton AND enabled) THEN
      PERFORM core.fail_closed('invalid_transition', 'review cancellation requires queue transaction');
    END IF;
    RETURN NULL;
  END IF;
  INSERT INTO core.action_review_cancellations
    (tenant_id, action_id, job_id, queue_name, queue_transaction_nonce)
  VALUES (NEW.tenant_id, NEW.action_id, q.pgboss_job_id, q.queue_name, nonce)
  ON CONFLICT (job_id) DO NOTHING;
  RETURN NULL;
END;
$$;
ALTER FUNCTION core.capture_action_review_cancellation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_action_review_cancellation() FROM PUBLIC;
CREATE TRIGGER capture_action_review_cancellation AFTER UPDATE OF lifecycle ON core.actions
  FOR EACH ROW EXECUTE FUNCTION core.capture_action_review_cancellation();

-- The tenant purge (20261223000100) reads and deletes every tenant table through its own
-- owner policies and refuses to run while a tenant table lacks them. Its job sweep also
-- finds the pg-boss jobs these tables bind (job_id, pgboss_job_id).
DO $$
DECLARE r regclass;
BEGIN
  FOREACH r IN ARRAY ARRAY['core.action_queue_jobs','core.action_review_claims',
      'core.action_review_decisions','core.action_review_cancellations']::regclass[] LOOP
    EXECUTE format('CREATE POLICY %I ON %s AS PERMISSIVE FOR SELECT TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(split_part(r::text,'.',2),'read'), r);
    EXECUTE format('CREATE POLICY %I ON %s AS PERMISSIVE FOR DELETE TO agentdb_owner '
      'USING (tenant_id = (SELECT core.tenant_purge_target()))',
      core.tenant_purge_policy_name(split_part(r::text,'.',2),'delete'), r);
  END LOOP;
END $$;

-- 000133
CREATE FUNCTION core.queue_action_review_cancellations()
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  nonce uuid := nullif(current_setting('agentdb.queue_transaction_nonce', true), '')::uuid;
  result jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF nonce IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'review cancellation transaction');
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('jobId', c.job_id, 'queueName', c.queue_name)
      ORDER BY c.job_id), '[]'::jsonb)
    INTO result FROM core.action_review_cancellations c
   WHERE c.queue_transaction_nonce = nonce;
  RETURN result;
END;
$$;
ALTER FUNCTION core.queue_action_review_cancellations() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_review_cancellations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_review_cancellations() TO agentdb_queue_api;

-- 000133 + 000143
CREATE FUNCTION core.queue_finish_action_review_cancellation(p_job uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  nonce uuid := nullif(current_setting('agentdb.queue_transaction_nonce', true), '')::uuid;
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF nonce IS NULL THEN
    PERFORM core.fail_closed('permission_denied', 'review cancellation transaction');
  END IF;
  DELETE FROM core.action_review_cancellations
   WHERE job_id = p_job AND queue_transaction_nonce = nonce;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'review cancellation intent'); END IF;
END;
$$;
ALTER FUNCTION core.queue_finish_action_review_cancellation(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finish_action_review_cancellation(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finish_action_review_cancellation(uuid) TO agentdb_queue_api;

-- 000132: the tenant principal holding an active membership and an action.approve grant.
CREATE FUNCTION core.require_action_approver()
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(t);
  IF NOT EXISTS (SELECT FROM core.principals p
      JOIN core.memberships m ON m.principal_id = p.principal_id AND m.tenant_id = t
      JOIN core.capability_grants g ON g.principal_id = p.principal_id AND g.tenant_id = t
      WHERE p.principal_id = actor AND p.status = 'active'
        AND m.revoked_at IS NULL AND m.valid_from <= clock_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
        AND g.revoked_at IS NULL AND g.capability = 'action.approve') THEN
    PERFORM core.fail_closed('permission_denied', 'action approver');
  END IF;
  RETURN t;
END;
$$;
ALTER FUNCTION core.require_action_approver() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_action_approver() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_action_approver() TO agentdb_queue_api;

-- 000132
CREATE FUNCTION core.action_review_queue_name()
RETURNS text
LANGUAGE sql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT 'agentdb.action.review.' || core.require_action_approver()::text;
$$;
ALTER FUNCTION core.action_review_queue_name() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.action_review_queue_name() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.action_review_queue_name() TO agentdb_queue_api;

CREATE FUNCTION core.review_claim_json(p_claim core.action_review_claims)
RETURNS jsonb
LANGUAGE sql STABLE
SET search_path = pg_catalog
AS $$
  SELECT jsonb_build_object('tenantId', p_claim.tenant_id, 'actionId', p_claim.action_id,
    'transitionVersion', p_claim.transition_version, 'jobId', p_claim.job_id,
    'deliveryGeneration', p_claim.retry_count);
$$;
ALTER FUNCTION core.review_claim_json(core.action_review_claims) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.review_claim_json(core.action_review_claims) FROM PUBLIC;

-- Locks a fetched review job and returns its data while pg-boss holds it active within both
-- deadlines at the given delivery generation; NULL otherwise.
CREATE FUNCTION core.lock_live_review_job(p_job uuid, p_name text, p_retry integer)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  job record;
BEGIN
  SELECT id, state, retry_count, started_on, expire_seconds, heartbeat_on, heartbeat_seconds, data
    INTO job FROM pgboss.job WHERE id = p_job AND name = p_name FOR UPDATE;
  IF job.id IS NULL OR job.state <> 'active' OR job.retry_count IS DISTINCT FROM p_retry
     OR clock_timestamp() >= job.started_on + job.expire_seconds * interval '1 second'
     OR (job.heartbeat_seconds IS NOT NULL AND
       clock_timestamp() >= job.heartbeat_on + job.heartbeat_seconds * interval '1 second') THEN
    RETURN NULL;
  END IF;
  RETURN job.data;
END;
$$;
ALTER FUNCTION core.lock_live_review_job(uuid, text, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_live_review_job(uuid, text, integer) FROM PUBLIC;

-- 000132 + 000142
CREATE FUNCTION core.queue_replay_action_review_claim(p_key text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  c core.action_review_claims;
BEGIN
  PERFORM core.queue_require_recovery_active();
  t := core.require_action_approver();
  SELECT * INTO c FROM core.action_review_claims
   WHERE tenant_id = t AND principal_id = core.current_principal_id() AND request_key = p_key
   FOR UPDATE;
  IF c.job_id IS NULL THEN RETURN NULL; END IF;
  IF core.lock_live_review_job(c.job_id, 'agentdb.action.review.' || t::text, c.retry_count) IS NULL THEN
    PERFORM core.fail_closed('stale_attempt', 'review claim replay');
  END IF;
  RETURN core.review_claim_json(c);
END;
$$;
ALTER FUNCTION core.queue_replay_action_review_claim(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_action_review_claim(text) TO agentdb_queue_api;

-- The fetched review job of this tenant, locked in claim order (binding, job, action).
CREATE FUNCTION core.review_delivery(p_tenant uuid, p_job uuid, p_retry integer)
RETURNS core.action_queue_jobs
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  q core.action_queue_jobs;
  data jsonb;
BEGIN
  SELECT * INTO q FROM core.action_queue_jobs
   WHERE tenant_id = p_tenant AND kind = 'review' AND pgboss_job_id = p_job FOR UPDATE;
  IF q.action_id IS NULL OR q.queue_name IS DISTINCT FROM 'agentdb.action.review.' || p_tenant::text THEN
    PERFORM core.fail_closed('not_found', 'review queue target');
  END IF;
  data := core.lock_live_review_job(p_job, q.queue_name, p_retry);
  IF data IS NULL
     OR data->>'tenantId' IS DISTINCT FROM p_tenant::text
     OR data->>'actionId' IS DISTINCT FROM q.action_id::text
     OR data->>'kind' IS DISTINCT FROM 'review'
     OR data->>'transitionVersion' IS DISTINCT FROM q.transition_version::text THEN
    PERFORM core.fail_closed('stale_attempt', 'review queue delivery');
  END IF;
  RETURN q;
END;
$$;
ALTER FUNCTION core.review_delivery(uuid, uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.review_delivery(uuid, uuid, integer) FROM PUBLIC;

-- 000132 + 000142. An exhausted review delivery is left to an operator: the action stays
-- in review_required, the transition version moves on and the job is acknowledged.
CREATE FUNCTION core.queue_claim_action_review(p_job uuid, p_retry integer, p_key text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  q core.action_queue_jobs;
  a core.actions;
  limit_count integer;
  c core.action_review_claims;
BEGIN
  PERFORM core.queue_require_recovery_active();
  t := core.require_action_approver();
  q := core.review_delivery(t, p_job, p_retry);
  SELECT * INTO a FROM core.actions WHERE tenant_id = t AND action_id = q.action_id FOR UPDATE;
  IF a.lifecycle <> 'review_required' OR a.version IS DISTINCT FROM q.transition_version THEN
    RETURN jsonb_build_object('disposition', 'settled');
  END IF;
  SELECT retry_limit INTO limit_count FROM pgboss.job WHERE id = p_job AND name = q.queue_name;
  IF p_retry >= limit_count AND EXISTS (SELECT FROM core.action_review_claims WHERE job_id = p_job) THEN
    UPDATE core.actions SET version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = t AND action_id = a.action_id;
    PERFORM core.record_queue_event(t, 'action.review_required', jsonb_build_object(
      'actionId', a.action_id, 'reason', 'approval_delivery_exhausted'),
      a.case_id, a.task_id, a.run_id, NULL, a.action_id, NULL);
    RETURN jsonb_build_object('disposition', 'settled');
  END IF;
  INSERT INTO core.action_review_claims (tenant_id, principal_id, request_key, action_id,
    transition_version, job_id, retry_count)
  VALUES (t, core.current_principal_id(), p_key, a.action_id, q.transition_version, p_job, p_retry)
  RETURNING * INTO c;
  RETURN core.review_claim_json(c) || jsonb_build_object('disposition', 'claimed');
END;
$$;
ALTER FUNCTION core.queue_claim_action_review(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_action_review(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_action_review(uuid, integer, text) TO agentdb_queue_api;

-- 000132 + 000142
CREATE FUNCTION core.queue_replay_action_review_decision(p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  r core.action_review_decisions;
BEGIN
  PERFORM core.queue_require_recovery_active();
  t := core.require_action_approver();
  SELECT * INTO r FROM core.action_review_decisions
   WHERE tenant_id = t AND principal_id = core.current_principal_id() AND request_key = p_key;
  IF r.job_id IS NULL THEN RETURN NULL; END IF;
  IF r.request_hash IS DISTINCT FROM p_hash THEN
    PERFORM core.fail_closed('idempotency_conflict', 'review decision');
  END IF;
  RETURN r.result;
END;
$$;
ALTER FUNCTION core.queue_replay_action_review_decision(text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_decision(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_action_review_decision(text, bytea) TO agentdb_queue_api;

-- 000132 + 000142. approve/reject move review_required to approved/rejected; ignore leaves
-- the action to an operator in review_required at a new version. Only the principal that
-- claimed this delivery may decide it.
CREATE FUNCTION core.queue_decide_action_review(p_job uuid, p_retry integer, p_decision text,
  p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  q core.action_queue_jobs;
  a core.actions;
  result jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  t := core.require_action_approver();
  IF p_decision IS NULL OR p_decision NOT IN ('approve', 'reject', 'ignore')
     OR p_hash IS NULL OR octet_length(p_hash) <> 32 THEN
    PERFORM core.fail_closed('validation_failed', 'review decision');
  END IF;
  q := core.review_delivery(t, p_job, p_retry);
  IF NOT EXISTS (SELECT FROM core.action_review_claims c WHERE c.tenant_id = t
      AND c.principal_id = core.current_principal_id() AND c.job_id = p_job
      AND c.retry_count = p_retry) THEN
    PERFORM core.fail_closed('permission_denied', 'review claim owner');
  END IF;
  SELECT * INTO a FROM core.actions WHERE tenant_id = t AND action_id = q.action_id FOR UPDATE;
  IF a.lifecycle <> 'review_required' OR a.version IS DISTINCT FROM q.transition_version THEN
    PERFORM core.fail_closed('stale_attempt', 'review action version');
  END IF;
  PERFORM set_config('agentdb.review_settlement_job_id', p_job::text, true);
  UPDATE core.actions SET lifecycle = CASE p_decision WHEN 'approve' THEN 'approved'
      WHEN 'reject' THEN 'rejected' ELSE lifecycle END,
    version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = t AND action_id = a.action_id
   RETURNING * INTO a;
  PERFORM core.record_queue_event(t, CASE p_decision WHEN 'approve' THEN 'action.approved'
      WHEN 'reject' THEN 'action.rejected' ELSE 'action.review_required' END,
    jsonb_strip_nulls(jsonb_build_object('actionId', a.action_id, 'reviewJobId', p_job,
      'reason', CASE WHEN p_decision = 'ignore' THEN 'approval_ignored' END)),
    a.case_id, a.task_id, a.run_id, NULL, a.action_id, NULL);
  result := jsonb_build_object('actionId', a.action_id, 'runId', a.run_id,
    'actionType', a.action_type, 'riskTier', a.risk_tier, 'lifecycle', a.lifecycle,
    'version', a.version);
  INSERT INTO core.action_review_decisions (tenant_id, principal_id, request_key, request_hash,
    job_id, result)
  VALUES (t, core.current_principal_id(), p_key, p_hash, p_job, result);
  RETURN result;
END;
$$;
ALTER FUNCTION core.queue_decide_action_review(uuid, integer, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_decide_action_review(uuid, integer, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_decide_action_review(uuid, integer, text, text, bytea)
  TO agentdb_queue_api;

------------------------------------------------------------------------------
-- 5. Coordinator maintenance sweeps (agentdb_coordinator, no request scope)
------------------------------------------------------------------------------

-- 000144: a pg-boss terminal failure of the live delivery ends the work item. The old
-- projection also raised a work-exhaustion signal and evaluated task settlement; the
-- baseline has neither the signal normalizer nor the task settlement function.
CREATE FUNCTION core.queue_project_failed_jobs(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior text := current_setting('agentdb.scope', true);
  r record;
  job record;
  item core.work_items;
  cause uuid;
  dead uuid;
  run_failed boolean;
  projected jsonb := '[]'::jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM set_config('agentdb.scope', 'platform', true);
  FOR r IN SELECT i.tenant_id, i.work_item_id, i.job_id, i.queue_name, a.attempt_id,
      a.generation, a.delivery_generation
    FROM core.work_items i
    JOIN core.work_attempts a ON a.tenant_id = i.tenant_id AND a.work_item_id = i.work_item_id
      AND a.generation = i.generation
    JOIN pgboss.job j ON j.id = i.job_id AND j.name = i.queue_name
    WHERE j.state = 'failed' AND a.lifecycle = 'active' AND i.lifecycle = 'claimed'
      AND a.delivery_generation = j.retry_count
    ORDER BY i.created_at, i.work_item_id
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 20), 1), 100)
    FOR UPDATE OF a SKIP LOCKED
  LOOP
    -- Same lock order as a worker: attempt, then the pg-boss row, then the work item.
    SELECT state, retry_count INTO job FROM pgboss.job
     WHERE id = r.job_id AND name = r.queue_name FOR UPDATE;
    IF job.state IS DISTINCT FROM 'failed' OR job.retry_count IS DISTINCT FROM r.delivery_generation THEN
      CONTINUE;
    END IF;
    SELECT * INTO item FROM core.work_items
     WHERE tenant_id = r.tenant_id AND work_item_id = r.work_item_id FOR UPDATE;
    IF item.lifecycle <> 'claimed' OR item.generation <> r.generation OR item.job_id IS DISTINCT FROM r.job_id THEN
      CONTINUE;
    END IF;
    -- 'failed', not 'expired': the baseline reserves active -> expired for a redelivery,
    -- which captures the resume checkpoint (capture_expired_checkpoint).
    UPDATE core.work_attempts SET lifecycle = 'failed', error_code = 'queue_retry_budget_exhausted',
      finished_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND attempt_id = r.attempt_id AND lifecycle = 'active';
    UPDATE core.executions SET status = 'failed', finished_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND attempt_id = r.attempt_id AND status = 'running';
    UPDATE core.work_items SET lifecycle = 'dead', settlement_kind = 'exhausted',
      updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND work_item_id = r.work_item_id;
    UPDATE core.runs SET lifecycle = 'failed', finished_at = clock_timestamp(),
      version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = r.tenant_id AND run_id = item.run_id
       AND lifecycle NOT IN ('failed', 'succeeded', 'cancelled');
    run_failed := FOUND;
    cause := core.record_queue_event(r.tenant_id, 'attempt.expired', jsonb_build_object(
      'workItemId', r.work_item_id, 'rootWorkItemId', item.root_work_item_id,
      'attemptId', r.attempt_id, 'dispatchId', r.work_item_id, 'generation', r.generation,
      'expirationCount', job.retry_count + 1, 'retryPolicyVersion', 1, 'exhausted', true),
      item.case_id, item.task_id, item.run_id, r.work_item_id, NULL, NULL);
    dead := core.record_queue_event(r.tenant_id, 'work.dead', jsonb_build_object(
      'workItemId', r.work_item_id, 'rootWorkItemId', item.root_work_item_id,
      'attemptId', r.attempt_id, 'dispatchId', r.work_item_id,
      'expirationCount', job.retry_count + 1, 'retryPolicyVersion', 1,
      'recoverability', 'requires_operator', 'reasonCode', 'queue_retry_budget_exhausted'),
      item.case_id, item.task_id, item.run_id, r.work_item_id, NULL, cause);
    IF run_failed THEN
      PERFORM core.record_queue_event(r.tenant_id, 'run.failed', jsonb_build_object(
        'runId', item.run_id, 'workItemId', r.work_item_id, 'attemptId', r.attempt_id),
        item.case_id, item.task_id, item.run_id, r.work_item_id, NULL, dead);
    END IF;
    IF item.case_id IS NOT NULL THEN
      INSERT INTO core.attention_items (tenant_id, attention_id, case_id, task_id, run_id,
        work_item_id, severity, category, summary, details)
      VALUES (r.tenant_id, r.work_item_id, item.case_id, item.task_id, item.run_id,
        r.work_item_id, 'high', 'dead_work',
        'Dead work requires authorized redrive: ' || r.work_item_id::text,
        jsonb_build_object('reasonCode', 'dead_work', 'causeEventId', dead))
      ON CONFLICT (tenant_id, attention_id) DO NOTHING;
      IF FOUND THEN
        PERFORM core.record_queue_event(r.tenant_id, 'attention.requested', jsonb_build_object(
          'attentionId', r.work_item_id, 'workItemId', r.work_item_id, 'reasonCode', 'dead_work'),
          item.case_id, NULL, NULL, r.work_item_id, NULL, dead);
      END IF;
    END IF;
    projected := projected || jsonb_build_array(jsonb_build_object(
      'attemptId', r.attempt_id, 'workItemId', r.work_item_id));
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN projected;
END;
$$;
ALTER FUNCTION core.queue_project_failed_jobs(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_project_failed_jobs(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_project_failed_jobs(integer) TO agentdb_coordinator;

-- 000270: the sweep closed provider attempts whose pg-boss delivery died. A baseline
-- action attempt (core.action_attempts) is never bound to a pg-boss delivery and holds no
-- provider resource lock, so there is nothing to release; the sweep keeps its fence.
CREATE FUNCTION core.queue_release_dead_action_attempts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  IF p_limit IS NOT NULL AND p_limit < 0 THEN
    PERFORM core.fail_closed('validation_failed', 'limit');
  END IF;
  RETURN '[]'::jsonb;
END;
$$;
ALTER FUNCTION core.queue_release_dead_action_attempts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_dead_action_attempts(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_release_dead_action_attempts(integer) TO agentdb_coordinator;

-- 000055 + 000078: claim expired upload leases for deletion from the artifact store. An
-- upload is a pending core.artifacts row; the claim retires it (status 'deleted') with its
-- retention claim and audit event ids, so it is claimed exactly once.
CREATE FUNCTION core.cmd_claim_orphan_artifacts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior text := current_setting('agentdb.scope', true);
  v_row core.artifacts;
  v_claim uuid;
  v_audit uuid;
  v_claims jsonb := '[]'::jsonb;
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  FOR v_row IN SELECT * FROM core.artifacts a
      WHERE a.status = 'pending' AND (a.metadata->>'expiresAt')::timestamptz <= core.now_utc()
        AND NOT EXISTS (SELECT FROM core.artifacts o WHERE o.storage_handle = a.storage_handle
          AND o.artifact_id <> a.artifact_id AND o.status <> 'deleted')
      ORDER BY a.created_at, a.artifact_id
      LIMIT GREATEST(COALESCE(p_limit, 20), 1)
      FOR UPDATE SKIP LOCKED
  LOOP
    v_claim := gen_random_uuid();
    v_audit := core.record_tenant_event(v_row.tenant_id, 'artifact.orphan.claimed',
      jsonb_build_object('claimId', v_claim, 'uploadId', v_row.artifact_id, 'generation', 1));
    UPDATE core.artifacts SET status = 'deleted',
      metadata = metadata || jsonb_build_object('retentionClaimId', v_claim, 'auditId', v_audit)
     WHERE tenant_id = v_row.tenant_id AND artifact_id = v_row.artifact_id;
    v_claims := v_claims || jsonb_build_array(jsonb_build_object(
      'handle', v_row.storage_handle, 'retentionClaimId', v_claim, 'auditId', v_audit));
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN v_claims;
END;
$$;
ALTER FUNCTION core.cmd_claim_orphan_artifacts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_orphan_artifacts(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_orphan_artifacts(integer) TO agentdb_coordinator;
