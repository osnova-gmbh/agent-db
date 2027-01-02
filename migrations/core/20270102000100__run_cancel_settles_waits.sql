-- Cancelling a paused run must settle the waits that paused it.
-- core.cmd_cancel_run cancelled the run's attempts, executions and queue rows (including the
-- parked row a wait holds), but left the run's waits 'waiting'. Such a wait can never continue:
-- its parked row is done and its run is terminal. It still kept the case 'waiting' and, when
-- mandatory, made core.cmd_resume_task answer completion_requirements_unmet for every later
-- run of the same task. A human wait bound to a governance decision cannot be finished by
-- the client either (cmd_finish_wait refuses decision-bound waits), so only cancelling the
-- whole case cleared it. Cancel now settles the run's waiting waits as 'cancelled' (version
-- bumped, one wait.cancelled event each) and reopens a case that no longer waits on anything,
-- as cmd_finish_wait and the timer sweep do.
CREATE OR REPLACE FUNCTION core.cmd_cancel_run(p_run uuid, p_version bigint, k text, h bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE t uuid := core.current_tenant_id(); actor uuid := core.current_principal_id(); r core.runs;
  w core.waits; result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  IF t IS NULL OR p_run IS NULL OR NOT core.run_permitted(t, actor, p_run) THEN
    PERFORM core.fail_closed('not_found', 'run');
  END IF;
  PERFORM core.lock_request_key(t, actor, 'runs.cancel', k);
  result := core.claim_idempotency(t, actor, 'runs.cancel', k, h);
  IF result IS NOT NULL THEN RETURN result; END IF;
  SELECT * INTO r FROM core.runs WHERE tenant_id = t AND run_id = p_run FOR UPDATE;
  IF p_version IS DISTINCT FROM r.version THEN PERFORM core.fail_closed('version_conflict', 'run version'); END IF;
  IF r.lifecycle IN ('succeeded', 'failed', 'cancelled') THEN PERFORM core.fail_closed('invalid_transition', r.lifecycle); END IF;
  UPDATE core.executions e SET status = 'cancelled', finished_at = clock_timestamp()
    WHERE e.tenant_id = t AND e.run_id = p_run AND e.status = 'running';
  UPDATE core.work_attempts a SET lifecycle = 'cancelled', finished_at = clock_timestamp()
    WHERE a.tenant_id = t AND a.run_id = p_run AND a.lifecycle = 'active';
  UPDATE core.queue SET state = 'done', updated_at = clock_timestamp()
    WHERE tenant_id = t AND run_id = p_run AND state IN ('ready', 'claimed', 'held', 'parked');
  FOR w IN UPDATE core.waits SET status = 'cancelled', version = version + 1, updated_at = clock_timestamp()
      WHERE tenant_id = t AND run_id = p_run AND status = 'waiting' RETURNING * LOOP
    PERFORM core.record_work_event(t, 'wait.cancelled', jsonb_build_object('waitId', w.wait_id),
      w.case_id, w.task_id, p_run, w.work_item_id);
    IF w.case_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.waits o WHERE o.tenant_id = t
        AND o.case_id = w.case_id AND o.status = 'waiting') THEN
      UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = clock_timestamp()
        WHERE tenant_id = t AND case_id = w.case_id AND lifecycle = 'waiting';
    END IF;
  END LOOP;
  UPDATE core.runs SET lifecycle = 'cancelled', finished_at = clock_timestamp(), version = version + 1,
    updated_at = clock_timestamp() WHERE tenant_id = t AND run_id = p_run RETURNING * INTO r;
  PERFORM core.record_work_event(t, 'run.cancelled', jsonb_build_object('runId', p_run), r.case_id, r.task_id, p_run);
  result := jsonb_build_object('runId', p_run, 'lifecycle', 'cancelled', 'version', r.version,
    'installationId', r.installation_id, 'versionId', r.version_id);
  PERFORM core.finish_idempotency(t, actor, 'runs.cancel', k, 200, result, 'run', p_run);
  RETURN result;
END $$;

-- The timer sweep changed a wait's status without its version: a client holding the wait's
-- version could not tell the fired wait from the waiting one. It now bumps the version and
-- updated_at like every other wait transition.
CREATE OR REPLACE FUNCTION core.sweep_due_timer_waits(p_limit integer DEFAULT 100)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE prior text := current_setting('agentdb.scope', true); w core.waits; successor uuid;
  fired integer := 0;
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  FOR w IN SELECT * FROM core.waits
      WHERE status = 'waiting' AND wait_kind = 'timer' AND wake_at IS NOT NULL
        AND wake_at <= clock_timestamp()
      ORDER BY wake_at, wait_id
      LIMIT LEAST(GREATEST(coalesce(p_limit, 100), 1), 1000)
      FOR UPDATE SKIP LOCKED
  LOOP
    UPDATE core.waits SET status = 'satisfied', satisfied_at = clock_timestamp(),
        version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = w.tenant_id AND wait_id = w.wait_id AND status = 'waiting';
    successor := core.queue_release_parked(w.tenant_id, w.wait_id, 'timer');
    PERFORM core.record_tenant_event(w.tenant_id, 'timer.fired', jsonb_build_object('waitId', w.wait_id,
      'runId', w.run_id, 'workItemId', w.work_item_id, 'continuationItemId', successor));
    IF w.case_id IS NOT NULL AND NOT EXISTS (SELECT FROM core.waits WHERE tenant_id = w.tenant_id
        AND case_id = w.case_id AND status = 'waiting') THEN
      UPDATE core.cases SET lifecycle = 'open', version = version + 1, updated_at = clock_timestamp()
       WHERE tenant_id = w.tenant_id AND case_id = w.case_id AND lifecycle = 'waiting';
    END IF;
    fired := fired + 1;
  END LOOP;
  PERFORM set_config('agentdb.scope', coalesce(prior, ''), true);
  RETURN fired;
END $$;
