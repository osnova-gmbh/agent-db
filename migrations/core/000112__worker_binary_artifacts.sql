-- Bounded binary transfer and immutable, host-authorized input attachments.
ALTER TABLE core.runs ADD COLUMN input_attachments jsonb
  CHECK (jsonb_typeof(input_attachments) = 'array' AND jsonb_array_length(input_attachments) <= 32);
-- Existing runs have no delegated attachments. New admissions freeze their set before commit.
UPDATE core.runs SET input_attachments = '[]'::jsonb;

CREATE FUNCTION core.validate_input_attachments(p_attachments jsonb)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_item jsonb; v_art core.artifacts%ROWTYPE; v_result jsonb; v_seen uuid[] := '{}'; v_id uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  IF p_attachments IS NULL OR jsonb_typeof(p_attachments) <> 'array' OR jsonb_array_length(p_attachments) > 32 THEN
    PERFORM core.fail_closed('validation_failed', 'input attachments');
  END IF;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_attachments) LOOP
    IF jsonb_typeof(v_item) <> 'object' OR NOT (v_item ?& ARRAY['artifactId','sha256','byteLength','mediaType'])
      OR (SELECT count(*) FROM jsonb_object_keys(v_item)) <> 4
      OR jsonb_typeof(v_item->'artifactId') <> 'string' OR jsonb_typeof(v_item->'sha256') <> 'string'
      OR jsonb_typeof(v_item->'mediaType') <> 'string' OR jsonb_typeof(v_item->'byteLength') <> 'number'
      OR (v_item->>'byteLength') !~ '^[0-9]+$' OR (v_item->>'byteLength')::numeric > 5000000 THEN
      PERFORM core.fail_closed('validation_failed', 'input attachment commitment');
    END IF;
    v_id := (v_item->>'artifactId')::uuid;
    IF v_id = ANY(v_seen) THEN PERFORM core.fail_closed('validation_failed', 'duplicate input attachment'); END IF;
    v_seen := array_append(v_seen, v_id);
    PERFORM core.lock_finalized_artifact(core.current_tenant_id(), v_id, core.require_sha256(v_item->>'sha256'));
    SELECT * INTO v_art FROM core.artifacts WHERE tenant_id = core.current_tenant_id() AND artifact_id = v_id;
    IF v_art.byte_length IS DISTINCT FROM (v_item->>'byteLength')::bigint OR v_art.media_type IS DISTINCT FROM v_item->>'mediaType' THEN
      PERFORM core.fail_closed('validation_failed', 'input attachment commitment');
    END IF;
  END LOOP;
  SELECT COALESCE(jsonb_agg(value ORDER BY value->>'artifactId'), '[]'::jsonb) INTO v_result FROM jsonb_array_elements(p_attachments);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.validate_input_attachments(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_input_attachments(jsonb) FROM PUBLIC, agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.bind_run_input_attachments(p_run_id uuid, p_attachments jsonb)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE v_run core.runs%ROWTYPE; v_item jsonb;
BEGIN
  SELECT * INTO v_run FROM core.runs WHERE tenant_id = core.current_tenant_id() AND run_id = p_run_id FOR UPDATE;
  IF v_run.run_id IS NULL THEN PERFORM core.fail_closed('not_found', 'run'); END IF;
  IF v_run.input_attachments IS NOT NULL THEN
    IF v_run.input_attachments IS DISTINCT FROM p_attachments THEN PERFORM core.fail_closed('idempotency_conflict', 'input attachments are immutable'); END IF;
    RETURN;
  END IF;
  UPDATE core.runs SET input_attachments = p_attachments WHERE tenant_id = v_run.tenant_id AND run_id = p_run_id;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_attachments) LOOP
    INSERT INTO core.artifact_links(tenant_id, link_id, artifact_id, object_id, rel)
    VALUES(v_run.tenant_id, gen_random_uuid(), (v_item->>'artifactId')::uuid, p_run_id, 'input_attachment');
  END LOOP;
END; $$;
ALTER FUNCTION core.bind_run_input_attachments(uuid, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.bind_run_input_attachments(uuid, jsonb) FROM PUBLIC, agentdb_api, agentdb_coordinator;

ALTER FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid) RENAME TO accept_query_without_attachments;
REVOKE ALL ON FUNCTION core.accept_query_without_attachments(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid) FROM PUBLIC, agentdb_api, agentdb_coordinator;
CREATE FUNCTION core.cmd_accept_query(
  p_run_id uuid, p_work_item_id uuid, p_dispatch_id uuid, p_grant_id uuid,
  p_input_sha256 text, p_input_text text, p_installation_id uuid,
  p_idempotency_key text, p_request_hash bytea,
  p_case_id uuid DEFAULT NULL, p_task_id uuid DEFAULT NULL, p_input_attachments jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_result jsonb; v_attachments jsonb;
BEGIN
  v_attachments := core.validate_input_attachments(p_input_attachments);
  v_result := core.accept_query_without_attachments(p_run_id, p_work_item_id, p_dispatch_id, p_grant_id,
    p_input_sha256, p_input_text, p_installation_id, p_idempotency_key, p_request_hash, p_case_id, p_task_id);
  PERFORM core.bind_run_input_attachments((v_result->>'runId')::uuid, v_attachments);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_accept_query(uuid, uuid, uuid, uuid, text, text, uuid, text, bytea, uuid, uuid, jsonb) TO agentdb_api, agentdb_coordinator;

ALTER FUNCTION core.cmd_admit_case_intake_triage(uuid, uuid, uuid, uuid, uuid, uuid, text, bytea) RENAME TO admit_triage_without_attachments;
REVOKE ALL ON FUNCTION core.admit_triage_without_attachments(uuid, uuid, uuid, uuid, uuid, uuid, text, bytea) FROM PUBLIC, agentdb_api, agentdb_coordinator;
CREATE FUNCTION core.cmd_admit_case_intake_triage(
  p_intake_id uuid, p_run_id uuid, p_work_item_id uuid, p_dispatch_id uuid, p_grant_id uuid,
  p_installation_id uuid, p_idempotency_key text, p_request_hash bytea, p_input_attachments jsonb DEFAULT '[]'::jsonb
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_result jsonb; v_attachments jsonb;
BEGIN
  v_attachments := core.validate_input_attachments(p_input_attachments);
  v_result := core.admit_triage_without_attachments(p_intake_id, p_run_id, p_work_item_id, p_dispatch_id,
    p_grant_id, p_installation_id, p_idempotency_key, p_request_hash);
  PERFORM core.bind_run_input_attachments((v_result->>'runId')::uuid, v_attachments);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_admit_case_intake_triage(uuid, uuid, uuid, uuid, uuid, uuid, text, bytea, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_admit_case_intake_triage(uuid, uuid, uuid, uuid, uuid, uuid, text, bytea, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_admit_case_intake_triage(uuid, uuid, uuid, uuid, uuid, uuid, text, bytea, jsonb) TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_allocate_execution_artifact(
  p_execution_id uuid, p_generation integer, p_media_type text, p_sha256 text,
  p_byte_length bigint, p_idempotency_key text, p_request_hash bytea, p_token text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_exec core.executions%ROWTYPE; v_result jsonb; v_upload uuid := gen_random_uuid();
  v_actor uuid := core.current_principal_id();
BEGIN
  v_exec := core.require_worker_execution(p_execution_id, p_generation, p_token);
  IF p_media_type IS NULL OR p_media_type !~ '^[a-zA-Z0-9!#$&^_.+-]+/[a-zA-Z0-9!#$&^_.+-]+$' OR length(p_media_type) > 128
    OR p_byte_length IS NULL OR p_byte_length NOT BETWEEN 0 AND 5000000 THEN
    PERFORM core.fail_closed('validation_failed', 'bounded binary artifact');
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

CREATE OR REPLACE FUNCTION core.cmd_get_claim_artifact(p_attempt_id uuid, p_artifact_id uuid, p_token text)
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
  IF core.claim_resolve_input_artifact(v_attempt.tenant_id, v_work) IS DISTINCT FROM p_artifact_id AND NOT EXISTS (
    SELECT 1 FROM core.artifact_links l JOIN core.runs r
      ON r.tenant_id = l.tenant_id AND r.run_id = l.object_id
    WHERE l.tenant_id = v_attempt.tenant_id AND l.object_id = v_work.run_id
      AND l.rel = 'input_attachment' AND l.artifact_id = p_artifact_id
      AND r.input_attachments @> jsonb_build_array(jsonb_build_object('artifactId', p_artifact_id))
  ) THEN PERFORM core.fail_closed('not_found', 'claim artifact'); END IF;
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


CREATE FUNCTION core.cmd_get_execution_artifact_upload(p_execution_id uuid, p_upload_id uuid, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_exec core.executions%ROWTYPE; v_attempt core.work_attempts%ROWTYPE; v_upload core.artifact_uploads%ROWTYPE;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id;
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id = v_exec.attempt_id;
  v_exec := core.require_worker_execution(p_execution_id, v_attempt.generation, p_token);
  SELECT * INTO v_upload FROM core.artifact_uploads
    WHERE tenant_id = v_exec.tenant_id AND execution_id = p_execution_id AND upload_id = p_upload_id FOR UPDATE;
  IF v_upload.upload_id IS NULL THEN PERFORM core.fail_closed('not_found', 'upload'); END IF;
  IF v_upload.lifecycle NOT IN ('allocated', 'finalized', 'expired') THEN PERFORM core.fail_closed('invalid_transition', 'upload'); END IF;
  RETURN jsonb_build_object('uploadId', v_upload.upload_id, 'handle', v_upload.handle,
    'sha256', encode(v_upload.sha256, 'hex'), 'byteLength', v_upload.byte_length,
    'lifecycle', v_upload.lifecycle, 'expiresAt', v_upload.expires_at);
END; $$;
ALTER FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_execution_artifact_upload(uuid, uuid, text) TO agentdb_api;

-- Reuploads reuse finalized tenant/content identity; expire only the duplicate handle.
ALTER FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  RENAME TO finalize_new_artifact_upload;
REVOKE ALL ON FUNCTION core.finalize_new_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  FROM PUBLIC, agentdb_api, agentdb_coordinator;
CREATE FUNCTION core.cmd_finalize_artifact_upload(
  p_upload_id uuid, p_artifact_id uuid, p_sha256 text, p_byte_length bigint,
  p_idempotency_key text, p_request_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
  v_existing core.artifacts%ROWTYPE; v_upload core.artifact_uploads%ROWTYPE; v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_sha256(p_sha256);
  SELECT * INTO v_upload FROM core.artifact_uploads
    WHERE tenant_id = v_tenant AND upload_id = p_upload_id FOR UPDATE;
  IF v_upload.upload_id IS NULL THEN PERFORM core.fail_closed('not_found', 'upload'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(v_tenant::text || p_sha256, 0));
  SELECT * INTO v_existing FROM core.artifacts WHERE tenant_id = v_tenant AND sha256 = decode(p_sha256, 'hex');
  IF v_existing.artifact_id IS NULL THEN
    RETURN core.finalize_new_artifact_upload(p_upload_id, p_artifact_id, p_sha256, p_byte_length,
      p_idempotency_key, p_request_hash);
  END IF;
  v_result := core.claim_idempotency(v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, p_request_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  IF v_upload.lifecycle <> 'allocated' OR v_upload.expires_at <= core.now() THEN
    PERFORM core.fail_closed('invalid_transition', 'upload');
  END IF;
  IF p_byte_length IS NULL OR p_byte_length < 0
    OR (v_upload.sha256 IS NOT NULL AND v_upload.sha256 <> decode(p_sha256, 'hex'))
    OR (v_upload.byte_length IS NOT NULL AND v_upload.byte_length <> p_byte_length)
    OR v_existing.byte_length <> p_byte_length OR v_existing.media_type <> v_upload.media_type
    OR v_existing.classification <> v_upload.classification
    OR v_existing.classification_registry_version <> v_upload.classification_registry_version THEN
    PERFORM core.fail_closed('validation_failed', 'existing artifact commitment');
  END IF;
  PERFORM core.lock_finalized_artifact(v_tenant, v_existing.artifact_id);
  v_result := core.cmd_get_artifact(v_existing.artifact_id);
  UPDATE core.artifact_uploads SET lifecycle = 'expired'
    WHERE tenant_id = v_tenant AND upload_id = p_upload_id;
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key,
    200, v_result, 'artifact', v_existing.artifact_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea) TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions SET version = '000112__worker_binary_artifacts', recorded_at = now() WHERE component = 'schema';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT jsonb_build_object('productVersion', '0.1.0', 'apiVersion', '0.1.0',
    'schemaSurface', '000112__worker_binary_artifacts', 'queueSurface', '12.27.0/37',
    'sdkSurface', '1/0.1.0', 'claimPayloadVersion', 1);
$$;

UPDATE core.component_versions SET version = '3c4ec8a2d7d2b55502d10e6e7c83b07ce310ec3e5c71ec2d1bcce1e074e72026', recorded_at = now() WHERE component = 'openapi';
