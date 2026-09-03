-- Execution start/evidence/finish and attempt settle.

CREATE FUNCTION core.cmd_start_execution(
  p_execution_id uuid,
  p_attempt_id uuid,
  p_generation integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_run uuid;
BEGIN
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT run_id INTO v_run
    FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  INSERT INTO core.executions (
    tenant_id, execution_id, attempt_id, work_item_id, run_id, lifecycle
  ) VALUES (
    v_attempt.tenant_id, p_execution_id, p_attempt_id, v_attempt.work_item_id, v_run, 'running'
  );
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'execution.started',
    jsonb_build_object('executionId', p_execution_id),
    v_run, 'subject', v_run, NULL, NULL, NULL
  );
  RETURN jsonb_build_object('executionId', p_execution_id, 'attemptId', p_attempt_id, 'lifecycle', 'running');
END;
$$;
ALTER FUNCTION core.cmd_start_execution(uuid, uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_start_execution(uuid, uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_start_execution(uuid, uuid, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_record_evidence(
  p_execution_id uuid,
  p_generation integer,
  p_sha256 text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_exec core.executions%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_art uuid := gen_random_uuid();
  v_digest bytea;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id;
  IF v_exec.execution_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'execution');
  END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  v_digest := core.require_sha256(p_sha256);
  INSERT INTO core.artifacts (tenant_id, artifact_id, sha256, byte_length, media_type, classification)
  VALUES (v_attempt.tenant_id, v_art, v_digest, 32, 'application/octet-stream', 'internal');
  INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
  VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art, v_exec.run_id, 'evidence');
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'execution.evidence',
    jsonb_build_object('artifactId', v_art),
    v_exec.run_id, 'subject', v_exec.run_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object('executionId', p_execution_id, 'artifactId', v_art, 'sha256', p_sha256);
END;
$$;
ALTER FUNCTION core.cmd_record_evidence(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_record_evidence(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_record_evidence(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_finish_execution(
  p_execution_id uuid,
  p_generation integer,
  p_lifecycle text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_exec core.executions%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id FOR UPDATE;
  IF v_exec.execution_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'execution');
  END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  IF p_lifecycle NOT IN ('succeeded', 'failed', 'interrupted') THEN
    PERFORM core.fail_closed('validation_failed', 'lifecycle');
  END IF;
  UPDATE core.executions
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_exec.tenant_id AND execution_id = p_execution_id;
  PERFORM core.append_event(
    v_exec.tenant_id, gen_random_uuid(), 'execution.finished',
    jsonb_build_object('executionId', p_execution_id, 'lifecycle', p_lifecycle),
    v_exec.run_id, 'subject', v_exec.run_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object('executionId', p_execution_id, 'lifecycle', p_lifecycle);
END;
$$;
ALTER FUNCTION core.cmd_finish_execution(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_execution(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_execution(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_complete_attempt(
  p_attempt_id uuid,
  p_generation integer,
  p_result_sha256 text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_worker uuid := core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE;
  v_run uuid;
  v_art uuid := gen_random_uuid();
  v_digest bytea;
  v_result jsonb;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT run_id INTO v_run
    FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  v_digest := core.require_sha256(p_result_sha256);
  INSERT INTO core.artifacts (tenant_id, artifact_id, sha256, byte_length, media_type, classification)
  VALUES (v_attempt.tenant_id, v_art, v_digest, 32, 'application/json', 'internal');
  INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
  VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art, v_run, 'result');
  UPDATE core.work_attempts
     SET lifecycle = 'succeeded', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.work_items
     SET lifecycle = 'settled', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.queue_dispatches
     SET lifecycle = 'settled'
   WHERE tenant_id = v_attempt.tenant_id AND dispatch_id = v_attempt.dispatch_id;
  UPDATE core.runs
     SET lifecycle = 'succeeded',
         result_artifact_id = v_art,
         version = version + 1,
         updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND run_id = v_run;
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'work.settled',
    jsonb_build_object('resultArtifactId', v_art),
    v_run, 'subject', v_run, p_idempotency_key, NULL, NULL
  );
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'run.succeeded',
    jsonb_build_object('runId', v_run),
    v_run, 'subject', v_run, p_idempotency_key || ':run', NULL, NULL
  );
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id,
    'runId', v_run,
    'resultArtifactId', v_art,
    'lifecycle', 'succeeded',
    'jobId', core.queue_job_id(v_attempt.dispatch_id)
  );
  PERFORM core.finish_idempotency(
    NULL, v_worker, 'worker.complete', p_idempotency_key, 200, v_result, 'attempt', p_attempt_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_complete_attempt(uuid, integer, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_fail_attempt(
  p_attempt_id uuid,
  p_generation integer,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_worker uuid := core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE;
  v_run uuid;
  v_result jsonb;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.fail', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT run_id INTO v_run
    FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.work_attempts
     SET lifecycle = 'failed', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.work_items
     SET lifecycle = 'settled', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.runs
     SET lifecycle = 'failed', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_attempt.tenant_id AND run_id = v_run;
  PERFORM core.append_event(
    v_attempt.tenant_id, gen_random_uuid(), 'run.failed',
    jsonb_build_object('attemptId', p_attempt_id),
    v_run, 'subject', v_run, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('attemptId', p_attempt_id, 'lifecycle', 'failed');
  PERFORM core.finish_idempotency(
    NULL, v_worker, 'worker.fail', p_idempotency_key, 200, v_result, 'attempt', p_attempt_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_fail_attempt(uuid, integer, text, bytea)
  TO agentdb_api, agentdb_coordinator;
