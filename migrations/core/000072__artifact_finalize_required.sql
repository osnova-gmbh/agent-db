-- WS5-T01: canonical evidence/context links require finalized tenant-matched bytes.
CREATE FUNCTION core.lock_finalized_artifact(
  p_tenant_id uuid,
  p_artifact_id uuid DEFAULT NULL,
  p_sha256 bytea DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_art_id uuid;
BEGIN
  IF p_tenant_id IS NULL THEN PERFORM core.fail_closed('validation_failed', 'tenant'); END IF;
  IF p_artifact_id IS NULL AND p_sha256 IS NULL THEN PERFORM core.fail_closed('validation_failed', 'artifact identity'); END IF;
  IF p_sha256 IS NOT NULL AND octet_length(p_sha256) <> 32 THEN PERFORM core.fail_closed('validation_failed', 'sha256'); END IF;
  BEGIN
    SELECT a.artifact_id INTO STRICT v_art_id
      FROM core.artifacts a
      JOIN core.artifact_uploads u
        ON u.tenant_id = a.tenant_id
       AND u.artifact_id = a.artifact_id
       AND u.lifecycle = 'finalized'
     WHERE a.tenant_id = p_tenant_id
       AND (p_artifact_id IS NULL OR a.artifact_id = p_artifact_id)
       AND (p_sha256 IS NULL OR a.sha256 = p_sha256)
       AND u.finalized_at IS NOT NULL
       AND u.handle IS NOT NULL AND btrim(u.handle) <> ''
       AND a.storage_uri IS NOT NULL AND btrim(a.storage_uri) <> ''
       AND u.handle = a.storage_uri
       AND u.sha256 IS NOT DISTINCT FROM a.sha256
       AND u.byte_length IS NOT DISTINCT FROM a.byte_length
       AND u.media_type IS NOT DISTINCT FROM a.media_type
       AND u.classification IS NOT DISTINCT FROM a.classification
       AND u.classification_registry_version IS NOT DISTINCT FROM a.classification_registry_version
     FOR UPDATE OF a, u;
  EXCEPTION
    WHEN NO_DATA_FOUND THEN PERFORM core.fail_closed('not_found', 'artifact');
    WHEN TOO_MANY_ROWS THEN PERFORM core.fail_closed('not_found', 'artifact');
  END;
  RETURN v_art_id;
END;
$$;
ALTER FUNCTION core.lock_finalized_artifact(uuid, uuid, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.lock_finalized_artifact(uuid, uuid, bytea) FROM PUBLIC;
CREATE OR REPLACE FUNCTION core.cmd_finalize_artifact_upload(
  p_upload_id uuid,
  p_artifact_id uuid,
  p_sha256 text,
  p_byte_length bigint,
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
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_upload core.artifact_uploads%ROWTYPE;
  v_digest bytea;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_upload FROM core.artifact_uploads
   WHERE tenant_id = v_tenant AND upload_id = p_upload_id FOR UPDATE;
  IF v_upload.upload_id IS NULL THEN PERFORM core.fail_closed('not_found', 'upload'); END IF;
  IF v_upload.lifecycle <> 'allocated' OR v_upload.expires_at <= core.now() THEN
    IF v_upload.lifecycle = 'allocated' AND v_upload.expires_at <= core.now() THEN
      UPDATE core.artifact_uploads SET lifecycle = 'expired'
       WHERE tenant_id = v_tenant AND upload_id = p_upload_id;
    END IF;
    PERFORM core.fail_closed('invalid_transition', v_upload.lifecycle);
  END IF;
  IF p_byte_length IS NULL OR p_byte_length < 0 THEN PERFORM core.fail_closed('validation_failed', 'byte_length'); END IF;
  v_digest := core.require_sha256(p_sha256);
  IF v_upload.sha256 IS NOT NULL AND v_upload.sha256 IS DISTINCT FROM v_digest THEN
    PERFORM core.fail_closed('validation_failed', 'sha256 mismatch');
  END IF;
  IF v_upload.byte_length IS NOT NULL AND v_upload.byte_length IS DISTINCT FROM p_byte_length THEN
    PERFORM core.fail_closed('validation_failed', 'byte_length mismatch');
  END IF;
  IF v_upload.handle IS NULL OR btrim(v_upload.handle) = '' THEN PERFORM core.fail_closed('validation_failed', 'handle'); END IF;
  INSERT INTO core.artifacts (
    tenant_id, artifact_id, sha256, byte_length, media_type, classification,
    storage_uri, classification_registry_version, created_by
  ) VALUES (
    v_tenant, p_artifact_id, v_digest, p_byte_length, v_upload.media_type, v_upload.classification,
    v_upload.handle, v_upload.classification_registry_version, v_actor
  );
  UPDATE core.artifact_uploads
     SET lifecycle = 'finalized', artifact_id = p_artifact_id, sha256 = v_digest,
         byte_length = p_byte_length, finalized_at = core.now()
   WHERE tenant_id = v_tenant AND upload_id = p_upload_id;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'artifact.finalized',
    jsonb_build_object(
      'artifactId', p_artifact_id, 'uploadId', p_upload_id,
      'sha256', p_sha256, 'byteLength', p_byte_length, 'generation', v_upload.generation),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL);
  v_result := jsonb_build_object(
    'artifactId', p_artifact_id, 'sha256', p_sha256, 'byteLength', p_byte_length,
    'mediaType', v_upload.media_type, 'classification', v_upload.classification,
    'handle', v_upload.handle, 'classificationRegistryVersion', v_upload.classification_registry_version
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, 200, v_result, 'artifact', p_artifact_id
  );
  RETURN v_result;
END;
$$;
CREATE OR REPLACE FUNCTION core.cmd_record_evidence(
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
  v_work core.work_items%ROWTYPE;
  v_art_id uuid;
  v_digest bytea;
  v_subject uuid;
BEGIN
  SELECT * INTO v_exec FROM core.executions WHERE execution_id = p_execution_id;
  IF v_exec.execution_id IS NULL THEN PERFORM core.fail_closed('not_found', 'execution'); END IF;
  v_attempt := core.require_current_attempt(v_exec.attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_exec.work_item_id;
  v_subject := COALESCE(v_exec.run_id, v_work.case_id);
  v_digest := core.require_sha256(p_sha256);
  v_art_id := core.lock_finalized_artifact(v_attempt.tenant_id, NULL, v_digest);
  IF v_subject IS NOT NULL THEN
    INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art_id, v_subject, 'evidence');
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'execution.evidence',
      jsonb_build_object('artifactId', v_art_id),
      v_subject, 'subject', v_subject, NULL, NULL, NULL);
  END IF;
  RETURN jsonb_build_object('executionId', p_execution_id, 'artifactId', v_art_id, 'sha256', p_sha256);
END;
$$;
CREATE OR REPLACE FUNCTION core.cmd_complete_attempt(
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
  v_work core.work_items%ROWTYPE;
  v_art_id uuid;
  v_digest bytea;
  v_result jsonb;
  v_subject uuid;
BEGIN
  v_replay := core.claim_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  v_digest := core.require_sha256(p_result_sha256);
  v_art_id := core.lock_finalized_artifact(v_attempt.tenant_id, NULL, v_digest);
  v_subject := COALESCE(v_work.run_id, v_work.case_id);
  IF v_subject IS NOT NULL THEN
    INSERT INTO core.artifact_links (tenant_id, link_id, artifact_id, object_id, rel)
    VALUES (v_attempt.tenant_id, gen_random_uuid(), v_art_id, v_subject, 'result');
  END IF;
  UPDATE core.work_attempts
     SET lifecycle = 'succeeded', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND attempt_id = p_attempt_id;
  UPDATE core.work_items
     SET lifecycle = 'settled', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id AND work_item_id = v_attempt.work_item_id;
  UPDATE core.queue_dispatches SET lifecycle = 'settled'
   WHERE tenant_id = v_attempt.tenant_id AND dispatch_id = v_attempt.dispatch_id;
  IF v_work.run_id IS NOT NULL THEN
    UPDATE core.runs
       SET lifecycle = 'succeeded', result_artifact_id = v_art_id,
           version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id AND run_id = v_work.run_id;
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'work.settled',
      jsonb_build_object('resultArtifactId', v_art_id),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key, NULL, NULL);
    PERFORM core.append_event(
      v_attempt.tenant_id, gen_random_uuid(), 'run.succeeded',
      jsonb_build_object('runId', v_work.run_id),
      v_work.run_id, 'subject', v_work.run_id, p_idempotency_key || ':run', NULL, NULL);
  END IF;
  v_result := jsonb_build_object(
    'attemptId', p_attempt_id, 'runId', v_work.run_id, 'resultArtifactId', v_art_id,
    'lifecycle', 'succeeded', 'jobId', core.queue_job_id(v_attempt.dispatch_id)
  );
  PERFORM core.finish_idempotency(NULL, v_worker, 'worker.complete', p_idempotency_key, 200, v_result, 'attempt', p_attempt_id);
  RETURN v_result;
END;
$$;
CREATE OR REPLACE FUNCTION core.cmd_create_context_item(
  p_item_id uuid,
  p_authority_class text,
  p_provenance text,
  p_classification text,
  p_purpose text,
  p_slot text,
  p_content text,
  p_artifact_id uuid,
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
  v_actor uuid := core.current_principal_id();
  v_tenant uuid := core.current_tenant_id();
  v_version integer := 1;
  v_art_id uuid;
  v_art_class text; v_art_class_version integer := 1;
  v_digest bytea;
  v_bytes bigint;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'context.items.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_authority_class NOT IN (
    'typed_state', 'command_guards', 'user_request', 'evidence', 'preferences', 'summaries'
  ) THEN PERFORM core.fail_closed('validation_failed', 'authority class'); END IF;
  IF p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification'); END IF;
  PERFORM core.require_inline_utf8(p_content);
  IF p_content IS NOT NULL AND p_artifact_id IS NOT NULL THEN PERFORM core.fail_closed('validation_failed', 'content xor artifact'); END IF;
  IF p_content IS NULL AND p_artifact_id IS NULL THEN PERFORM core.fail_closed('validation_failed', 'content or artifact required'); END IF;
  IF p_artifact_id IS NOT NULL THEN
    v_art_id := core.lock_finalized_artifact(v_tenant, p_artifact_id, NULL);
    SELECT sha256, byte_length, classification, classification_registry_version
      INTO v_digest, v_bytes, v_art_class, v_art_class_version
      FROM core.artifacts WHERE artifact_id = v_art_id;
    IF p_classification IS DISTINCT FROM v_art_class THEN PERFORM core.fail_closed('validation_failed', 'classification'); END IF;
  ELSE
    v_digest := sha256(convert_to(p_content, 'UTF8'));
    v_bytes := octet_length(convert_to(p_content, 'UTF8'));
  END IF;
  SELECT COALESCE(MAX(item_version), 0) + 1 INTO v_version
    FROM core.context_items WHERE tenant_id = v_tenant AND item_id = p_item_id;
  INSERT INTO core.context_items (
    tenant_id, item_id, item_version, authority_class, slot, provenance, classification,
    classification_registry_version, purpose, content, artifact_id, content_sha256, byte_length
  ) VALUES (
    v_tenant, p_item_id, v_version, p_authority_class, NULLIF(btrim(p_slot), ''),
    btrim(p_provenance), p_classification, v_art_class_version, NULLIF(btrim(p_purpose), ''),
    p_content, p_artifact_id, v_digest, v_bytes
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'context.item.created',
    jsonb_build_object(
      'itemId', p_item_id, 'itemVersion', v_version, 'authorityClass', p_authority_class,
      'sha256', encode(v_digest, 'hex'), 'byteLength', v_bytes),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL);
  v_result := jsonb_build_object(
    'itemId', p_item_id, 'itemVersion', v_version, 'authorityClass', p_authority_class,
    'classification', p_classification, 'sha256', encode(v_digest, 'hex'),
    'byteLength', v_bytes, 'classificationRegistryVersion', v_art_class_version
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'context.items.create', p_idempotency_key, 201, v_result, 'context_item', p_item_id
  );
  RETURN v_result;
END;
$$;

-- append_event_attributed payload-artifact finalization guard deferred to WS1-T05.
UPDATE core.component_versions
   SET version = '000072__artifact_finalize_required', recorded_at = now()
 WHERE component = 'schema';
