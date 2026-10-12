-- A new definition/version may commit to an already published executable/manifest.
-- Reuse only exact global commitment metadata; never update an existing artifact.
CREATE OR REPLACE FUNCTION core.cmd_create_agent_version(
  p_version_id uuid,
  p_definition_id uuid,
  p_version_label text,
  p_executable_sha256 text,
  p_manifest_sha256 text,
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
  v_exec bytea;
  v_manifest bytea;
  v_exec_art uuid;
  v_man_art uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(NULL, v_actor, 'admin.versions.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.agent_definitions WHERE definition_id = p_definition_id AND status = 'active'
  ) THEN
    PERFORM core.fail_closed('not_found', 'definition');
  END IF;
  v_exec := core.require_sha256(p_executable_sha256);
  v_manifest := core.require_sha256(p_manifest_sha256);
  INSERT INTO core.artifacts (tenant_id, artifact_id, sha256, byte_length, media_type, classification)
  VALUES
    (NULL, gen_random_uuid(), v_exec, 32, 'application/octet-stream', 'internal'),
    (NULL, gen_random_uuid(), v_manifest, 32, 'application/json', 'internal')
  ON CONFLICT ((COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)), sha256) DO NOTHING;
  -- A separate statement observes the winner of a concurrent insert at READ COMMITTED.
  SELECT artifact_id INTO v_exec_art FROM core.artifacts
  WHERE tenant_id IS NULL AND sha256 = v_exec AND byte_length = 32
    AND media_type = 'application/octet-stream' AND classification = 'internal'
    AND storage_uri IS NULL;
  SELECT artifact_id INTO v_man_art FROM core.artifacts
  WHERE tenant_id IS NULL AND sha256 = v_manifest AND byte_length = 32
    AND media_type = 'application/json' AND classification = 'internal'
    AND storage_uri IS NULL;
  IF v_exec_art IS NULL OR v_man_art IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'publication artifact metadata');
  END IF;
  INSERT INTO core.agent_versions (
    version_id, definition_id, version_label, executable_sha256, manifest_sha256,
    executable_artifact_id, manifest_artifact_id, status
  ) VALUES (
    p_version_id, p_definition_id, btrim(p_version_label), v_exec, v_manifest,
    v_exec_art, v_man_art, 'published'
  );
  v_result := jsonb_build_object(
    'versionId', p_version_id,
    'definitionId', p_definition_id,
    'versionLabel', btrim(p_version_label),
    'executableSha256', p_executable_sha256,
    'manifestSha256', p_manifest_sha256,
    'status', 'published'
  );
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.versions.create', p_idempotency_key, 201, v_result, 'version', p_version_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;
