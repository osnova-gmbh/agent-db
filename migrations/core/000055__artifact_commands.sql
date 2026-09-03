-- Allocate, finalize, read, and fenced orphan cleanup for artifacts.

CREATE FUNCTION core.adopt_system_context()
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.current_principal_id() IS NOT NULL THEN
    RETURN;
  END IF;
  INSERT INTO core.request_contexts (
    backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id
  ) VALUES (
    pg_backend_pid(), pg_current_xact_id(), 'platform', NULL,
    '11111111-1111-1111-1111-111111111111', gen_random_uuid(), gen_random_uuid()
  );
END;
$$;
ALTER FUNCTION core.adopt_system_context() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.adopt_system_context() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.adopt_system_context() TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_allocate_artifact_upload(
  p_upload_id uuid,
  p_media_type text,
  p_classification text,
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
  v_digest bytea;
  v_handle text;
  v_generation integer := 1;
  v_prior core.artifact_uploads%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  IF p_classification NOT IN ('public', 'internal', 'confidential', 'restricted') THEN
    PERFORM core.fail_closed('validation_failed', 'classification');
  END IF;
  v_digest := CASE WHEN p_sha256 IS NULL OR btrim(p_sha256) = '' THEN NULL ELSE core.require_sha256(p_sha256) END;
  IF v_digest IS NOT NULL THEN
    SELECT u.* INTO v_prior
      FROM core.artifact_uploads u
     WHERE u.tenant_id = v_tenant
       AND u.upload_id = (
         SELECT p.upload_id
           FROM core.artifact_uploads p
          WHERE p.tenant_id = v_tenant
            AND p.sha256 = v_digest
            AND p.lifecycle = 'allocated'
          ORDER BY p.generation DESC
          LIMIT 1
       )
     FOR UPDATE;
    IF v_prior.upload_id IS NOT NULL THEN
      v_generation := v_prior.generation + 1;
      UPDATE core.artifact_uploads
         SET lifecycle = 'replaced', replaced_by_upload_id = p_upload_id
       WHERE tenant_id = v_tenant AND upload_id = v_prior.upload_id;
      PERFORM core.append_event(
        v_tenant, gen_random_uuid(), 'artifact.upload.replaced',
        jsonb_build_object('uploadId', v_prior.upload_id, 'generation', v_prior.generation),
        NULL, NULL, NULL, NULL, NULL, NULL
      );
    END IF;
  END IF;
  v_handle := 't/' || v_tenant::text || '/u/' || p_upload_id::text || '/g/' || v_generation::text;
  INSERT INTO core.artifact_uploads (
    tenant_id, upload_id, handle, sha256, byte_length, media_type, classification,
    classification_registry_version, generation, lifecycle, expires_at
  ) VALUES (
    v_tenant, p_upload_id, v_handle, v_digest, p_byte_length, btrim(p_media_type), p_classification,
    1, v_generation, 'allocated', core.now() + interval '15 minutes'
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'artifact.upload.allocated',
    jsonb_build_object('uploadId', p_upload_id, 'generation', v_generation, 'sha256', p_sha256),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'uploadId', p_upload_id, 'handle', v_handle, 'generation', v_generation,
    'expiresAt', (core.now() + interval '15 minutes')
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'artifacts.allocate', p_idempotency_key, 201, v_result, 'upload', p_upload_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_allocate_artifact_upload(uuid, text, text, text, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_finalize_artifact_upload(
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
  SELECT * INTO v_upload
    FROM core.artifact_uploads
   WHERE tenant_id = v_tenant AND upload_id = p_upload_id
   FOR UPDATE;
  IF v_upload.upload_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'upload');
  END IF;
  IF v_upload.lifecycle <> 'allocated' OR v_upload.expires_at <= core.now() THEN
    IF v_upload.lifecycle = 'allocated' AND v_upload.expires_at <= core.now() THEN
      UPDATE core.artifact_uploads SET lifecycle = 'expired'
       WHERE tenant_id = v_tenant AND upload_id = p_upload_id;
    END IF;
    PERFORM core.fail_closed('invalid_transition', v_upload.lifecycle);
  END IF;
  v_digest := core.require_sha256(p_sha256);
  IF v_upload.sha256 IS NOT NULL AND v_upload.sha256 IS DISTINCT FROM v_digest THEN
    PERFORM core.fail_closed('validation_failed', 'sha256 mismatch');
  END IF;
  INSERT INTO core.artifacts (
    tenant_id, artifact_id, sha256, byte_length, media_type, classification,
    storage_uri, classification_registry_version, created_by
  ) VALUES (
    v_tenant, p_artifact_id, v_digest, p_byte_length, v_upload.media_type, v_upload.classification,
    v_upload.handle, 1, v_actor
  );
  UPDATE core.artifact_uploads
     SET lifecycle = 'finalized', artifact_id = p_artifact_id, sha256 = v_digest,
         byte_length = p_byte_length, finalized_at = core.now()
   WHERE tenant_id = v_tenant AND upload_id = p_upload_id;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'artifact.finalized',
    jsonb_build_object(
      'artifactId', p_artifact_id, 'uploadId', p_upload_id,
      'sha256', p_sha256, 'byteLength', p_byte_length, 'generation', v_upload.generation
    ),
    NULL, NULL, NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'artifactId', p_artifact_id, 'sha256', p_sha256, 'byteLength', p_byte_length,
    'mediaType', v_upload.media_type, 'classification', v_upload.classification,
    'handle', v_upload.handle, 'classificationRegistryVersion', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'artifacts.finalize', p_idempotency_key, 200, v_result, 'artifact', p_artifact_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finalize_artifact_upload(uuid, uuid, text, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_get_artifact(p_artifact_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.artifacts%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_row
    FROM core.artifacts
   WHERE artifact_id = p_artifact_id AND tenant_id = core.current_tenant_id();
  IF v_row.artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'artifact');
  END IF;
  RETURN jsonb_build_object(
    'artifactId', v_row.artifact_id,
    'sha256', encode(v_row.sha256, 'hex'),
    'byteLength', v_row.byte_length,
    'mediaType', v_row.media_type,
    'classification', v_row.classification,
    'handle', v_row.storage_uri,
    'classificationRegistryVersion', v_row.classification_registry_version
  );
END;
$$;
ALTER FUNCTION core.cmd_get_artifact(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_artifact(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_artifact(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_claim_orphan_artifacts(p_limit integer)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_claims jsonb := '[]'::jsonb;
  v_upload core.artifact_uploads%ROWTYPE;
  v_claim uuid;
  v_audit uuid;
  n integer := 0;
BEGIN
  PERFORM core.adopt_system_context();
  UPDATE core.artifact_uploads
     SET lifecycle = 'expired'
   WHERE lifecycle = 'allocated' AND expires_at <= core.now();
  FOR v_upload IN
    SELECT * FROM core.artifact_uploads
     WHERE lifecycle IN ('expired', 'replaced')
     ORDER BY created_at
     LIMIT GREATEST(COALESCE(p_limit, 20), 1)
     FOR UPDATE SKIP LOCKED
  LOOP
    IF EXISTS (
      SELECT 1 FROM core.artifacts a WHERE a.storage_uri = v_upload.handle
    ) OR EXISTS (
      SELECT 1 FROM core.artifact_uploads u
       WHERE u.handle = v_upload.handle AND u.lifecycle IN ('allocated', 'finalized')
         AND u.upload_id IS DISTINCT FROM v_upload.upload_id
    ) THEN
      CONTINUE;
    END IF;
    v_claim := gen_random_uuid();
    v_audit := gen_random_uuid();
    INSERT INTO core.artifact_retention_claims (
      tenant_id, claim_id, handle, upload_id, generation, audit_id
    ) VALUES (
      v_upload.tenant_id, v_claim, v_upload.handle, v_upload.upload_id, v_upload.generation, v_audit
    );
    PERFORM core.append_event(
      v_upload.tenant_id, gen_random_uuid(), 'artifact.orphan.claimed',
      jsonb_build_object(
        'claimId', v_claim, 'uploadId', v_upload.upload_id, 'generation', v_upload.generation
      ),
      NULL, NULL, NULL, NULL, NULL, NULL
    );
    v_claims := v_claims || jsonb_build_array(jsonb_build_object(
      'handle', v_upload.handle, 'retentionClaimId', v_claim, 'auditId', v_audit
    ));
    n := n + 1;
  END LOOP;
  RETURN v_claims;
END;
$$;
ALTER FUNCTION core.cmd_claim_orphan_artifacts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_claim_orphan_artifacts(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_claim_orphan_artifacts(integer)
  TO agentdb_api, agentdb_coordinator;
