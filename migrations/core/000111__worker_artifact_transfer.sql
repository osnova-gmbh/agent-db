-- Attempt-scoped text evidence for external Runtime workers. Bytes remain in object storage.
ALTER TABLE core.artifact_uploads ADD COLUMN execution_id uuid;
ALTER TABLE core.artifact_uploads ADD CONSTRAINT artifact_uploads_execution_fk
  FOREIGN KEY (tenant_id, execution_id) REFERENCES core.executions (tenant_id, execution_id);

CREATE FUNCTION core.require_worker_execution(p_execution_id uuid, p_generation integer, p_token text)
RETURNS core.executions LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_exec core.executions%ROWTYPE; v_attempt core.work_attempts%ROWTYPE;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id FOR UPDATE;
  IF v_exec.execution_id IS NULL THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.request_contexts WHERE backend_pid = pg_backend_pid()
      AND xact_id = pg_current_xact_id() AND attempt_id = v_exec.attempt_id
  ) THEN PERFORM core.fail_closed('stale_attempt', 'execution authority'); END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  PERFORM core.verify_attempt_credential(core.current_principal_id(), p_token, v_exec.attempt_id, p_execution_id);
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF v_exec.lifecycle <> 'running' THEN PERFORM core.fail_closed('invalid_transition', 'execution'); END IF;
  RETURN v_exec;
END; $$;
ALTER FUNCTION core.require_worker_execution(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_worker_execution(uuid, integer, text) FROM PUBLIC;

CREATE FUNCTION core.cmd_allocate_execution_artifact(
  p_execution_id uuid, p_generation integer, p_media_type text, p_sha256 text,
  p_byte_length bigint, p_idempotency_key text, p_request_hash bytea, p_token text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_exec core.executions%ROWTYPE; v_result jsonb; v_upload uuid := gen_random_uuid();
  v_actor uuid := core.current_principal_id();
BEGIN
  v_exec := core.require_worker_execution(p_execution_id, p_generation, p_token);
  IF p_media_type NOT IN ('application/json', 'text/plain') OR p_media_type IS NULL
    OR p_byte_length IS NULL OR p_byte_length NOT BETWEEN 0 AND 65536 THEN
    PERFORM core.fail_closed('validation_failed', 'bounded text artifact');
  END IF;
  PERFORM core.require_sha256(p_sha256);
  v_result := core.claim_idempotency(v_exec.tenant_id, v_actor,
    'worker.artifacts.allocate', p_idempotency_key, p_request_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  UPDATE core.request_contexts SET scope = 'tenant', tenant_id = v_exec.tenant_id
    WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  -- Do not replace an unrelated upload merely because its content has the same digest.
  v_result := core.cmd_allocate_artifact_upload(v_upload, p_media_type, 'restricted',
    NULL, p_byte_length, 'worker-allocate:' || encode(sha256(convert_to(p_idempotency_key, 'UTF8')), 'hex'), p_request_hash);
  UPDATE core.artifact_uploads SET execution_id = p_execution_id, sha256 = decode(p_sha256, 'hex')
    WHERE tenant_id = v_exec.tenant_id AND upload_id = v_upload;
  UPDATE core.request_contexts SET scope = 'worker', tenant_id = NULL
    WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  PERFORM core.finish_idempotency(v_exec.tenant_id, v_actor, 'worker.artifacts.allocate',
    p_idempotency_key, 201, v_result, 'upload', v_upload);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_execution_artifact(uuid, integer, text, text, bigint, text, bytea, text) TO agentdb_api;

CREATE FUNCTION core.cmd_finalize_execution_artifact(
  p_execution_id uuid, p_generation integer, p_upload_id uuid, p_sha256 text,
  p_byte_length bigint, p_idempotency_key text, p_request_hash bytea, p_token text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_exec core.executions%ROWTYPE; v_upload core.artifact_uploads%ROWTYPE;
  v_existing core.artifacts%ROWTYPE; v_result jsonb; v_actor uuid := core.current_principal_id();
BEGIN
  v_exec := core.require_worker_execution(p_execution_id, p_generation, p_token);
  v_result := core.claim_idempotency(v_exec.tenant_id, v_actor,
    'worker.artifacts.finalize', p_idempotency_key, p_request_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  SELECT * INTO v_upload FROM core.artifact_uploads
    WHERE tenant_id = v_exec.tenant_id AND upload_id = p_upload_id
      AND execution_id = p_execution_id FOR UPDATE;
  IF v_upload.upload_id IS NULL THEN PERFORM core.fail_closed('not_found', 'upload'); END IF;
  IF v_upload.lifecycle <> 'allocated' OR v_upload.expires_at <= clock_timestamp()
    OR v_upload.sha256 IS DISTINCT FROM core.require_sha256(p_sha256)
    OR v_upload.byte_length IS DISTINCT FROM p_byte_length THEN
    PERFORM core.fail_closed('validation_failed', 'upload commitment');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_exec.tenant_id::text || p_sha256, 0));
  SELECT * INTO v_existing FROM core.artifacts
    WHERE tenant_id = v_exec.tenant_id AND sha256 = v_upload.sha256;
  UPDATE core.request_contexts SET scope = 'tenant', tenant_id = v_exec.tenant_id
    WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  IF v_existing.artifact_id IS NULL THEN
    v_result := core.cmd_finalize_artifact_upload(p_upload_id, gen_random_uuid(),
      p_sha256, p_byte_length, 'worker-finalize:' || encode(sha256(convert_to(p_idempotency_key, 'UTF8')), 'hex'), p_request_hash);
  ELSE
    PERFORM core.lock_finalized_artifact(v_exec.tenant_id, v_existing.artifact_id);
    IF v_existing.media_type <> v_upload.media_type OR v_existing.classification <> 'restricted'
      OR v_existing.byte_length <> p_byte_length THEN
      PERFORM core.fail_closed('validation_failed', 'existing artifact commitment');
    END IF;
    v_result := core.cmd_get_artifact(v_existing.artifact_id);
    UPDATE core.artifact_uploads SET lifecycle = 'expired'
      WHERE tenant_id = v_exec.tenant_id AND upload_id = p_upload_id;
  END IF;
  UPDATE core.request_contexts SET scope = 'worker', tenant_id = NULL
    WHERE backend_pid = pg_backend_pid() AND xact_id = pg_current_xact_id();
  PERFORM core.cmd_record_evidence(p_execution_id, p_generation, p_sha256);
  PERFORM core.finish_idempotency(v_exec.tenant_id, v_actor, 'worker.artifacts.finalize',
    p_idempotency_key, 201, v_result, 'artifact', (v_result ->> 'artifactId')::uuid);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_execution_artifact(uuid, integer, uuid, text, bigint, text, bytea, text) TO agentdb_api;

CREATE FUNCTION core.cmd_get_claim_artifact(p_attempt_id uuid, p_artifact_id uuid, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_art core.artifacts%ROWTYPE; v_work core.work_items%ROWTYPE;
BEGIN
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id = p_attempt_id;
  v_attempt := core.require_current_attempt(p_attempt_id, v_attempt.generation);
  PERFORM core.verify_attempt_credential(core.current_principal_id(), p_token, p_attempt_id, NULL);
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS (
    SELECT 1 FROM core.request_contexts WHERE backend_pid = pg_backend_pid()
      AND xact_id = pg_current_xact_id() AND attempt_id = p_attempt_id
  ) THEN PERFORM core.fail_closed('stale_attempt', 'claim authority'); END IF;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  IF core.claim_resolve_input_artifact(v_attempt.tenant_id, v_work) IS DISTINCT FROM p_artifact_id THEN PERFORM core.fail_closed('not_found', 'claim artifact'); END IF;
  PERFORM core.lock_finalized_artifact(v_attempt.tenant_id, p_artifact_id);
  SELECT * INTO v_art FROM core.artifacts WHERE tenant_id = v_attempt.tenant_id AND artifact_id = p_artifact_id;
  RETURN jsonb_build_object('artifactId', v_art.artifact_id, 'sha256', encode(v_art.sha256, 'hex'),
    'byteLength', v_art.byte_length, 'mediaType', v_art.media_type,
    'classification', v_art.classification, 'classificationRegistryVersion', v_art.classification_registry_version,
    'handle', v_art.storage_uri);
END; $$;
ALTER FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_claim_artifact(uuid, uuid, text) TO agentdb_api;

UPDATE core.component_versions SET version = '000111__worker_artifact_transfer', recorded_at = now()
WHERE component = 'schema';

CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('productVersion', '0.1.0', 'apiVersion', '0.1.0',
    'schemaSurface', '000111__worker_artifact_transfer', 'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0', 'claimPayloadVersion', 1);
$$;

UPDATE core.component_versions SET version = 'f202c975bb4af993fbad56680b6b6e3cbc3b9ff90cf0dc51bb8b3966828065b7', recorded_at = now() WHERE component = 'openapi';

-- Match the shared execution response contract on finish as well as start.
CREATE OR REPLACE FUNCTION core.cmd_finish_execution(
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
  v_work core.work_items%ROWTYPE;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id FOR UPDATE;
  IF v_exec.execution_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'execution');
  END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_exec.work_item_id;
  IF p_lifecycle NOT IN ('succeeded', 'failed', 'interrupted') THEN
    PERFORM core.fail_closed('validation_failed', 'lifecycle');
  END IF;
  UPDATE core.executions
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_exec.tenant_id AND execution_id = p_execution_id;
  PERFORM core.append_work_shape_attributed_event(
    v_exec.tenant_id, gen_random_uuid(), 'execution.finished',
    jsonb_build_object(
      'executionId', p_execution_id, 'attemptId', v_exec.attempt_id,
      'workItemId', v_exec.work_item_id, 'lifecycle', p_lifecycle),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    p_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object('executionId', p_execution_id, 'attemptId', v_exec.attempt_id, 'lifecycle', p_lifecycle);
END;
$$;
ALTER FUNCTION core.cmd_finish_execution(uuid, integer, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_execution(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_execution(uuid, integer, text)
  TO agentdb_api, agentdb_coordinator;
