-- Worker checkpoints, wait-aware park, and due-timer expiry.

CREATE FUNCTION core.cmd_create_checkpoint(
  p_checkpoint_id uuid,
  p_execution_id uuid,
  p_generation integer,
  p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_exec core.executions%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_format text;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id;
  IF v_exec.execution_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'execution');
  END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  v_format := p_payload ->> 'format';
  IF v_format IS DISTINCT FROM 'agentdb.checkpoint.v1' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint format');
  END IF;
  INSERT INTO core.checkpoints (
    tenant_id, checkpoint_id, attempt_id, execution_id, payload, format_version
  ) VALUES (
    v_attempt.tenant_id, p_checkpoint_id, v_exec.attempt_id, p_execution_id, p_payload, 1
  );
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'checkpoint.created',
    jsonb_build_object('checkpointId', p_checkpoint_id, 'executionId', p_execution_id),
    COALESCE(v_exec.run_id, (
      SELECT case_id FROM core.work_items
       WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_exec.work_item_id
    )),
    'subject',
    COALESCE(v_exec.run_id, (
      SELECT case_id FROM core.work_items
       WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_exec.work_item_id
    )),
    NULL, NULL, NULL
  );
  RETURN jsonb_build_object(
    'checkpointId', p_checkpoint_id, 'executionId', p_execution_id, 'format', v_format
  );
END;
$$;
ALTER FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_park_attempt(p_attempt_id uuid, p_generation integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_checkpoint uuid := gen_random_uuid();
  v_waiting boolean := false;
BEGIN
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id
   FOR UPDATE;
  SELECT EXISTS (
    SELECT 1 FROM core.waits w
     WHERE w.tenant_id = v_work.tenant_id AND w.lifecycle = 'pending'
       AND (w.case_id = v_work.case_id OR w.task_id = v_work.task_id)
  ) INTO v_waiting;
  INSERT INTO core.checkpoints (tenant_id, checkpoint_id, attempt_id, payload, format_version)
  VALUES (
    v_attempt.tenant_id, v_checkpoint, p_attempt_id,
    jsonb_build_object('format', 'agentdb.checkpoint.v1', 'parked', true), 1
  );
  UPDATE core.work_attempts
     SET lifecycle = 'parked', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  IF v_waiting THEN
    UPDATE core.work_items
       SET lifecycle = 'parked',
           current_attempt_id = NULL,
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
    UPDATE core.queue_dispatches
       SET lifecycle = 'obsolete'
     WHERE tenant_id = v_attempt.tenant_id AND dispatch_id = v_attempt.dispatch_id;
  ELSE
    UPDATE core.work_items
       SET lifecycle = 'queued',
           current_attempt_id = NULL,
           generation = generation + 1,
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  END IF;
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'work.parked',
    jsonb_build_object('attemptId', p_attempt_id, 'waiting', v_waiting),
    v_work.run_id, 'subject', v_work.run_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object(
    'attemptId', p_attempt_id, 'lifecycle', 'parked',
    'checkpointId', v_checkpoint, 'waiting', v_waiting
  );
END;
$$;

CREATE FUNCTION core.expire_due_waits(p_case_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_count integer := 0;
  v_wait core.waits%ROWTYPE;
BEGIN
  FOR v_wait IN
    SELECT w.* FROM core.waits w
     WHERE w.tenant_id = v_tenant AND w.case_id = p_case_id
       AND w.lifecycle = 'pending' AND w.kind = 'time'
       AND w.due_at IS NOT NULL AND w.due_at <= core.now()
     FOR UPDATE
  LOOP
    UPDATE core.waits
       SET lifecycle = 'expired', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND wait_id = v_wait.wait_id;
    UPDATE core.timers
       SET lifecycle = 'fired', fired_at = core.now()
     WHERE tenant_id = v_tenant AND wait_id = v_wait.wait_id AND lifecycle = 'scheduled';
    PERFORM core.append_event(
      v_tenant, gen_random_uuid(), 'timer.fired',
      jsonb_build_object('waitId', v_wait.wait_id),
      p_case_id, 'subject', p_case_id, NULL, NULL, NULL
    );
    PERFORM core.append_event(
      v_tenant, gen_random_uuid(), 'wait.expired',
      jsonb_build_object('waitId', v_wait.wait_id),
      p_case_id, 'subject', p_case_id, NULL, NULL, NULL
    );
    v_count := v_count + 1;
  END LOOP;
  IF v_count > 0 AND NOT EXISTS (
    SELECT 1 FROM core.waits
     WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'pending'
  ) THEN
    UPDATE core.cases
       SET lifecycle = 'open', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'waiting';
  END IF;
  RETURN v_count;
END;
$$;
ALTER FUNCTION core.expire_due_waits(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.expire_due_waits(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.expire_due_waits(uuid) TO agentdb_api, agentdb_coordinator;
