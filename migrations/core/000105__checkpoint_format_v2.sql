-- WS5-T05: durable checkpoint format v2 with bounded deterministic resume state.

CREATE FUNCTION core.validate_checkpoint_v2_payload(p_payload jsonb)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_cursor jsonb;
BEGIN
  IF p_payload IS NULL
     OR jsonb_typeof(p_payload) <> 'object'
     OR p_payload ->> 'format' IS DISTINCT FROM 'agentdb.checkpoint.v2'
     OR NOT (p_payload ?& ARRAY[
       'cursor', 'completedActions', 'pendingWaits', 'pendingActions', 'resumeFormat'
     ]) THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint v2 shape');
  END IF;
  IF p_payload ->> 'resumeFormat' IS DISTINCT FROM 'agentdb.checkpoint.v2' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint resume format');
  END IF;
  v_cursor := p_payload -> 'cursor';
  IF jsonb_typeof(v_cursor) <> 'object'
     OR COALESCE(v_cursor ->> 'kind', '') = ''
     OR char_length(v_cursor ->> 'kind') > 128
     OR COALESCE(v_cursor ->> 'value', '') = ''
     OR char_length(v_cursor ->> 'value') > 4096 THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint cursor');
  END IF;
  IF jsonb_typeof(p_payload -> 'completedActions') <> 'array'
     OR jsonb_array_length(p_payload -> 'completedActions') > 4096
     OR jsonb_typeof(p_payload -> 'pendingWaits') <> 'array'
     OR jsonb_array_length(p_payload -> 'pendingWaits') > 4096
     OR jsonb_typeof(p_payload -> 'pendingActions') <> 'array'
     OR jsonb_array_length(p_payload -> 'pendingActions') > 4096 THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint collections');
  END IF;
  IF p_payload ?| ARRAY[
    'credential', 'credentials', 'databaseTransaction', 'processHandle', 'stackTrace'
  ] THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint forbidden state');
  END IF;
  IF octet_length(convert_to(core.rfc8785_jsonb(p_payload), 'UTF8')) > 1048576 THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint size');
  END IF;
END;
$$;
ALTER FUNCTION core.validate_checkpoint_v2_payload(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_checkpoint_v2_payload(jsonb)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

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
  SELECT * INTO v_work
    FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id
     AND work_item_id = v_exec.work_item_id;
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
  IF octet_length(convert_to(core.rfc8785_jsonb(p_payload), 'UTF8')) > 1048576 THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint size');
  END IF;
  INSERT INTO core.checkpoints (
    tenant_id, checkpoint_id, attempt_id, execution_id, payload, format_version
  ) VALUES (
    v_attempt.tenant_id, p_checkpoint_id, v_exec.attempt_id, p_execution_id,
    p_payload, v_format_version
  );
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

CREATE OR REPLACE FUNCTION core.claim_build_resume(
  p_tenant uuid,
  p_work core.work_items
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  v_cp core.checkpoints%ROWTYPE;
  v_format text;
  v_payload text;
  v_digest bytea;
  v_bytes bigint;
BEGIN
  IF p_work.resume_checkpoint_id IS NULL THEN RETURN NULL; END IF;
  IF p_work.prior_execution_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'prior execution required');
  END IF;
  SELECT * INTO v_cp
    FROM core.checkpoints
   WHERE tenant_id = p_tenant
     AND checkpoint_id = p_work.resume_checkpoint_id;
  IF v_cp.checkpoint_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'checkpoint');
  END IF;
  v_format := COALESCE(v_cp.payload ->> 'format', 'agentdb.checkpoint.v1');
  IF v_cp.format_version = 1 AND v_format = 'agentdb.checkpoint.v1' THEN
    NULL;
  ELSIF v_cp.format_version = 2 AND v_format = 'agentdb.checkpoint.v2' THEN
    PERFORM core.validate_checkpoint_v2_payload(v_cp.payload);
  ELSE
    PERFORM core.fail_closed('validation_failed', 'checkpoint compatibility');
  END IF;
  v_payload := v_cp.payload::text;
  v_digest := sha256(convert_to(v_payload, 'UTF8'));
  v_bytes := octet_length(convert_to(v_payload, 'UTF8'));
  IF v_bytes > 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint bytes');
  END IF;
  RETURN jsonb_build_object(
    'artifactId', v_cp.checkpoint_id,
    'sha256', encode(v_digest, 'hex'),
    'byteLength', v_bytes,
    'mediaType', 'application/json',
    'classification', 'restricted',
    'classificationRegistryVersion', 1,
    'checkpointId', v_cp.checkpoint_id,
    'checkpointFormat', v_format,
    'priorExecutionId', p_work.prior_execution_id,
    'delivery', jsonb_build_object('inlineUtf8', v_payload)
  );
END;
$$;
ALTER FUNCTION core.claim_build_resume(uuid, core.work_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_build_resume(uuid, core.work_items)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000105__checkpoint_format_v2',
       recorded_at = now()
 WHERE component = 'schema';
