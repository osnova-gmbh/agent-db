-- A committed checkpoint must survive worker loss before park.
-- Preserve append-only checkpoint receipts; bind recovery in the same transaction.

CREATE OR REPLACE FUNCTION core.cmd_create_checkpoint(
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
  v_work core.work_items%ROWTYPE;
  v_format text;
  v_format_version integer;
BEGIN
  SELECT * INTO v_exec
    FROM core.executions
   WHERE execution_id = p_execution_id;
  IF v_exec.execution_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'execution');
  END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  -- Claim/replacement may lock work before attempt. Never wait while holding
  -- the inverse attempt lock; an ordinary retry must obtain fresh authority.
  BEGIN
    SELECT * INTO v_work
      FROM core.work_items
     WHERE tenant_id = v_attempt.tenant_id
       AND work_item_id = v_attempt.work_item_id
     FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    PERFORM core.fail_closed('version_conflict', 'checkpoint work changing');
  END;
  IF v_work.work_item_id IS NULL
     OR v_work.current_attempt_id IS DISTINCT FROM v_attempt.attempt_id
     OR v_work.lifecycle IS DISTINCT FROM 'claimed'
     OR v_work.generation IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt', 'checkpoint work authority');
  END IF;
  -- Re-read after the attempt lock: execution finish/start serialize there.
  -- Do not acquire an execution lock before the attempt lock.
  SELECT * INTO v_exec FROM core.executions
   WHERE tenant_id = v_attempt.tenant_id AND execution_id = p_execution_id;
  IF v_exec.execution_id IS NULL
     OR v_exec.work_item_id IS DISTINCT FROM v_work.work_item_id
     OR v_exec.attempt_id IS DISTINCT FROM v_attempt.attempt_id
     OR v_exec.lifecycle IS DISTINCT FROM 'running'
     OR core.latest_attempt_execution_id(v_attempt.tenant_id, v_attempt.attempt_id)
        IS DISTINCT FROM p_execution_id THEN
    PERFORM core.fail_closed('invalid_transition', 'current running execution required');
  END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint payload');
  END IF;
  v_format := p_payload ->> 'format';
  CASE v_format
    WHEN 'agentdb.checkpoint.v1' THEN
      v_format_version := 1;
    WHEN 'agentdb.checkpoint.v2' THEN
      PERFORM core.validate_checkpoint_v2_payload(p_payload);
      v_format_version := 2;
    ELSE
      PERFORM core.fail_closed('validation_failed', 'checkpoint format');
  END CASE;
  -- claim_build_resume hashes and delivers jsonb::text, including its spaces.
  -- Reject an unclaimable checkpoint before appending any row or moving a pin.
  IF octet_length(convert_to(p_payload::text, 'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint bytes');
  END IF;
  INSERT INTO core.checkpoints (
    tenant_id, checkpoint_id, attempt_id, execution_id, payload, format_version
  ) VALUES (
    v_attempt.tenant_id, p_checkpoint_id, v_exec.attempt_id, p_execution_id,
    p_payload, v_format_version
  );
  UPDATE core.work_items
     SET resume_checkpoint_id = p_checkpoint_id,
         prior_execution_id = p_execution_id,
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_work.work_item_id;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, gen_random_uuid(), 'checkpoint.created',
    jsonb_build_object(
      'checkpointId', p_checkpoint_id, 'executionId', p_execution_id,
      'attemptId', v_exec.attempt_id, 'workItemId', v_exec.work_item_id,
      'format', v_format
    ),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    p_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object(
    'checkpointId', p_checkpoint_id,
    'executionId', p_execution_id,
    'format', v_format
  );
END;
$$;
ALTER FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_checkpoint(uuid, uuid, integer, jsonb)
  TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000192__checkpoint_publication_recovery',
       recorded_at = clock_timestamp()
 WHERE component = 'schema';

UPDATE core.component_versions
   SET version = '20f6921e52e33d3167ea1e459cd8b47249174dd2ff7bed2bcf97ff85d16e9c9b',
       recorded_at = clock_timestamp()
 WHERE component = 'openapi';
