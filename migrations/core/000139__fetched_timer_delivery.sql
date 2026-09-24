-- Every scheduled time wait is bound to one delayed pg-boss job before its
-- producer transaction commits. Historical rows are bound by C1 cutover.
ALTER TABLE core.timers ADD COLUMN pgboss_job_id uuid UNIQUE;
ALTER TABLE core.timers ADD COLUMN queue_transaction_nonce uuid;

CREATE FUNCTION core.capture_timer_queue_nonce() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce text:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'');
BEGIN
  IF v_nonce IS NOT NULL THEN NEW.queue_transaction_nonce:=v_nonce::uuid; END IF;
  RETURN NEW;
END; $$;

ALTER FUNCTION core.capture_timer_queue_nonce() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_timer_queue_nonce() FROM PUBLIC;
CREATE TRIGGER capture_timer_queue_nonce BEFORE INSERT ON core.timers
  FOR EACH ROW EXECUTE FUNCTION core.capture_timer_queue_nonce();

CREATE FUNCTION core.require_bound_timer_job() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_timer core.timers%ROWTYPE; v_enabled boolean;
BEGIN
  SELECT * INTO v_timer FROM core.timers WHERE tenant_id=NEW.tenant_id
    AND timer_id=NEW.timer_id;
  IF v_timer.timer_id IS NULL OR v_timer.lifecycle<>'scheduled' THEN RETURN NULL; END IF;
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  IF v_timer.pgboss_job_id IS NULL AND
    (v_timer.queue_transaction_nonce IS NOT NULL OR v_enabled) THEN
    PERFORM core.fail_closed('invalid_transition','timer missing queue job'); END IF;
  RETURN NULL;
END; $$;
ALTER FUNCTION core.require_bound_timer_job() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_bound_timer_job() FROM PUBLIC;
CREATE CONSTRAINT TRIGGER timer_requires_queue_job AFTER INSERT OR UPDATE
  ON core.timers DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
  EXECUTE FUNCTION core.require_bound_timer_job();

CREATE FUNCTION core.queue_timer_transaction_targets() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_nonce uuid; v_target record; v_result jsonb:='[]'::jsonb;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','timer transaction'); END IF;
  FOR v_target IN SELECT t.* FROM core.timers t JOIN core.waits w
      ON w.tenant_id=t.tenant_id AND w.wait_id=t.wait_id
    WHERE t.queue_transaction_nonce=v_nonce AND t.pgboss_job_id IS NULL
      AND t.lifecycle='scheduled' AND w.lifecycle='pending' AND w.kind='time'
    ORDER BY t.due_at,t.timer_id FOR UPDATE OF t
  LOOP
    v_result:=v_result||jsonb_build_array(jsonb_build_object(
      'tenantId',v_target.tenant_id,'timerId',v_target.timer_id,
      'waitId',v_target.wait_id,'queueName','agentdb.timer',
      'startAfter',v_target.due_at));
  END LOOP;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_timer_transaction_targets() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_timer_transaction_targets() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_timer_transaction_targets()
  TO agentdb_queue_api,agentdb_queue_coordinator;

CREATE FUNCTION core.queue_bind_timer_job(p_tenant uuid,p_timer uuid,p_job uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_timer core.timers%ROWTYPE; v_nonce uuid; v_job record;
BEGIN
  v_nonce:=NULLIF(current_setting('agentdb.queue_transaction_nonce',true),'')::uuid;
  IF v_nonce IS NULL THEN PERFORM core.fail_closed('permission_denied','timer transaction'); END IF;
  SELECT * INTO v_timer FROM core.timers WHERE tenant_id=p_tenant AND timer_id=p_timer
    AND queue_transaction_nonce=v_nonce FOR UPDATE;
  IF v_timer.timer_id IS NULL OR v_timer.lifecycle<>'scheduled'
    OR v_timer.pgboss_job_id IS NOT NULL THEN
    PERFORM core.fail_closed('not_found','timer binding'); END IF;
  SELECT * INTO v_job FROM pgboss.job WHERE id=p_job AND name='agentdb.timer' FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state NOT IN ('created','retry')
    OR v_job.data->>'tenantId' IS DISTINCT FROM p_tenant::text
    OR v_job.data->>'timerId' IS DISTINCT FROM p_timer::text
    OR v_job.data->>'waitId' IS DISTINCT FROM v_timer.wait_id::text THEN
    PERFORM core.fail_closed('invalid_transition','timer job binding'); END IF;
  UPDATE core.timers SET pgboss_job_id=p_job,queue_transaction_nonce=NULL
    WHERE tenant_id=p_tenant AND timer_id=p_timer;
END; $$;
ALTER FUNCTION core.queue_bind_timer_job(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_timer_job(uuid,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_timer_job(uuid,uuid,uuid)
  TO agentdb_queue_api,agentdb_queue_coordinator;

CREATE FUNCTION core.queue_release_timer(p_tenant uuid,p_timer uuid,p_wait uuid,
  p_job uuid,p_retry integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_timer core.timers%ROWTYPE; v_wait core.waits%ROWTYPE; v_job record;
BEGIN
  SELECT * INTO v_job FROM pgboss.job WHERE id=p_job AND name='agentdb.timer' FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active'
    OR v_job.retry_count IS DISTINCT FROM p_retry
    OR v_job.data->>'tenantId' IS DISTINCT FROM p_tenant::text
    OR v_job.data->>'timerId' IS DISTINCT FROM p_timer::text
    OR v_job.data->>'waitId' IS DISTINCT FROM p_wait::text
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','timer delivery'); END IF;
  SELECT * INTO v_timer FROM core.timers WHERE tenant_id=p_tenant AND timer_id=p_timer
    FOR UPDATE;
  IF v_timer.timer_id IS NULL OR v_timer.wait_id IS DISTINCT FROM p_wait
    OR v_timer.pgboss_job_id IS DISTINCT FROM p_job THEN
    PERFORM core.fail_closed('not_found','bound timer'); END IF;
  PERFORM core.require_active_tenant(p_tenant);
  PERFORM core.adopt_system_context();
  SELECT * INTO v_wait FROM core.waits WHERE tenant_id=p_tenant AND wait_id=p_wait FOR UPDATE;
  IF v_wait.wait_id IS NULL THEN PERFORM core.fail_closed('not_found','timer wait'); END IF;
  IF v_timer.lifecycle<>'scheduled' OR v_wait.lifecycle<>'pending' THEN
    RETURN jsonb_build_object('fired',false); END IF;
  IF v_wait.kind<>'time' OR v_timer.due_at>core.now() THEN
    PERFORM core.fail_closed('invalid_transition','timer not due'); END IF;
  UPDATE core.waits SET lifecycle='expired',version=version+1,updated_at=core.now()
    WHERE tenant_id=p_tenant AND wait_id=p_wait AND lifecycle='pending';
  UPDATE core.timers SET lifecycle='fired',fired_at=core.now()
    WHERE tenant_id=p_tenant AND timer_id=p_timer AND lifecycle='scheduled';
  PERFORM core.append_wait_attributed_event(
    p_tenant,gen_random_uuid(),'timer.fired',jsonb_build_object('waitId',p_wait),
    v_wait.case_id,v_wait.task_id,NULL,'case-task:timer.fired:'||p_wait::text);
  PERFORM core.append_wait_attributed_event(
    p_tenant,gen_random_uuid(),'wait.expired',jsonb_build_object('waitId',p_wait),
    v_wait.case_id,v_wait.task_id,NULL,'case-task:wait.expired:'||p_wait::text);
  IF NOT EXISTS(SELECT 1 FROM core.waits WHERE tenant_id=p_tenant
    AND case_id=v_wait.case_id AND lifecycle='pending') THEN
    UPDATE core.cases SET lifecycle='open',version=version+1,updated_at=core.now()
      WHERE tenant_id=p_tenant AND case_id=v_wait.case_id AND lifecycle='waiting';
  END IF;
  RETURN jsonb_build_object('fired',true);
END; $$;
ALTER FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer)
  TO agentdb_queue_coordinator;

CREATE OR REPLACE FUNCTION core.queue_cutover_readiness() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_enabled boolean; v_dispatches integer; v_attempts integer;
  v_actions integer; v_action_attempts integer; v_publications integer;
  v_timers integer;
BEGIN
  SELECT enabled INTO v_enabled FROM core.queue_cutover_state WHERE singleton;
  SELECT count(*) INTO v_dispatches FROM core.queue_dispatches d
    WHERE d.lifecycle IN ('pending','published') AND d.pgboss_job_id IS NULL;
  SELECT count(*) INTO v_attempts FROM core.work_attempts a
    WHERE a.lifecycle='active' AND a.pgboss_job_id IS NULL;
  SELECT count(*) INTO v_action_attempts FROM core.action_attempts a
    WHERE a.lifecycle='active' AND a.pgboss_job_id IS NULL;
  SELECT count(*) INTO v_actions FROM core.actions a
    WHERE a.lifecycle IN ('prepared','approved','retry_authorized',
      'reconciliation_required','awaiting_approval','unknown')
      AND NOT EXISTS(SELECT 1 FROM core.action_queue_jobs q
        WHERE q.tenant_id=a.tenant_id AND q.action_id=a.action_id
          AND q.transition_version=a.version AND q.pgboss_job_id IS NOT NULL
          AND q.kind=CASE
            WHEN a.lifecycle IN ('reconciliation_required','unknown') THEN 'reconcile'
            WHEN a.lifecycle='awaiting_approval' THEN 'review'
            ELSE 'dispatch' END);
  SELECT count(*) INTO v_publications FROM core.outbox_messages o
    WHERE o.destination='queue.publication' AND o.lifecycle IN ('pending','publishing');
  SELECT count(*) INTO v_timers FROM core.timers t JOIN core.waits w
    ON w.tenant_id=t.tenant_id AND w.wait_id=t.wait_id
    WHERE t.lifecycle='scheduled' AND w.lifecycle='pending' AND w.kind='time'
      AND t.pgboss_job_id IS NULL;
  RETURN jsonb_build_object('ready',COALESCE(v_enabled,false)
    AND v_dispatches=0 AND v_attempts=0 AND v_action_attempts=0
    AND v_actions=0 AND v_publications=0 AND v_timers=0,
    'cutoverEnabled',COALESCE(v_enabled,false),
    'unboundRunnableDispatches',v_dispatches,
    'unboundActiveAttempts',v_attempts,
    'unboundActiveActionAttempts',v_action_attempts,
    'unboundRunnableActions',v_actions,
    'pendingLegacyPublications',v_publications,
    'unboundScheduledTimers',v_timers);
END; $$;

UPDATE core.component_versions
  SET version='000139__fetched_timer_delivery',recorded_at=clock_timestamp()
  WHERE component='schema';
UPDATE core.component_versions
  SET version='ee40c3ef0c96b2fa8b3b19ad97ad523b8b1a71f4e07d9a30715513350c8d1115',
    recorded_at=clock_timestamp()
  WHERE component='openapi';
