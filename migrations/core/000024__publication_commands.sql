-- Platform-admin publisher, definition, and immutable version commands.

CREATE FUNCTION core.cmd_create_publisher(
  p_publisher_id uuid,
  p_slug text,
  p_display_name text,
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
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(NULL, v_actor, 'admin.publishers.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  INSERT INTO core.publishers (publisher_id, slug, display_name, status)
  VALUES (p_publisher_id, lower(btrim(p_slug)), btrim(p_display_name), 'active');
  v_result := jsonb_build_object(
    'publisherId', p_publisher_id,
    'slug', lower(btrim(p_slug)),
    'displayName', btrim(p_display_name),
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.publishers.create', p_idempotency_key, 201, v_result, 'publisher', p_publisher_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_agent_definition(
  p_definition_id uuid,
  p_publisher_id uuid,
  p_stable_key text,
  p_display_name text,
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
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(NULL, v_actor, 'admin.definitions.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM core.publishers WHERE publisher_id = p_publisher_id AND status = 'active') THEN
    PERFORM core.fail_closed('not_found', 'publisher');
  END IF;
  INSERT INTO core.agent_definitions (definition_id, publisher_id, stable_key, display_name, status)
  VALUES (p_definition_id, p_publisher_id, lower(btrim(p_stable_key)), btrim(p_display_name), 'active');
  v_result := jsonb_build_object(
    'definitionId', p_definition_id,
    'publisherId', p_publisher_id,
    'stableKey', lower(btrim(p_stable_key)),
    'displayName', btrim(p_display_name),
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.definitions.create', p_idempotency_key, 201, v_result, 'definition', p_definition_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_agent_version(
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
  v_exec_art uuid := gen_random_uuid();
  v_man_art uuid := gen_random_uuid();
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
    (NULL, v_exec_art, v_exec, 32, 'application/octet-stream', 'internal'),
    (NULL, v_man_art, v_manifest, 32, 'application/json', 'internal');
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
