-- Cancelling a run must not deadlock with the timer sweep or a wait continuation.
-- core.cmd_cancel_run locked the run row first and then the run's queue rows and waits.
-- core.sweep_due_timer_waits and the wait continuation lock the other way round: the wait,
-- then the parked queue row (queue_release_parked), then the run (queue_continue). A cancel
-- racing a firing timer or a delivered signal on the same parked wait therefore deadlocked
-- (SQLSTATE 40P01). PostgreSQL broke the cycle only after deadlock_timeout, the victim was
-- rolled back, and a timer sweep that lost rolled back every timer of its batch. The cancel
-- now takes the run's waiting waits and live queue rows before the run row, in a stable
-- order, so both paths lock in the same order: one waits for the other and then either
-- answers a clean version conflict (the run moved on) or finds the wait already settled.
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
  -- Lock order: waits, then queue rows, then the run, as core.sweep_due_timer_waits
  -- (wait -> queue_release_parked -> queue_continue) and the wait continuation take them.
  PERFORM 1 FROM core.waits WHERE tenant_id = t AND run_id = p_run AND status = 'waiting'
    ORDER BY wait_id FOR UPDATE;
  PERFORM 1 FROM core.queue WHERE tenant_id = t AND run_id = p_run
    AND state IN ('ready', 'claimed', 'held', 'parked') ORDER BY item_id FOR UPDATE;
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
