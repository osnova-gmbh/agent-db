-- Run read, cancel, and exclusive grant commands.

CREATE FUNCTION core.cmd_get_run(p_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
  v_row core.runs%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.read');
  SELECT * INTO v_row FROM core.runs WHERE tenant_id = v_tenant AND run_id = p_run_id;
  IF v_row.run_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'run');
  END IF;
  RETURN jsonb_build_object(
    'runId', v_row.run_id,
    'lifecycle', v_row.lifecycle,
    'version', v_row.version,
    'installationId', v_row.installation_id,
    'versionId', v_row.version_id
  );
END;
$$;
ALTER FUNCTION core.cmd_get_run(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_run(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_run(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_get_run_events(p_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.events');
  RETURN jsonb_build_object(
    'items',
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'eventId', e.event_id,
        'typeKey', e.type_key,
        'occurredAt', e.occurred_at,
        'payload', e.payload
      ) ORDER BY en.position)
        FROM core.event_stream_entries en
        JOIN core.events e ON e.event_id = en.event_id
       WHERE en.stream_id = p_run_id AND en.tenant_id = v_tenant
    ), '[]'::jsonb)
  );
END;
$$;
ALTER FUNCTION core.cmd_get_run_events(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_run_events(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_run_events(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_get_run_result(p_run_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
  v_row core.runs%ROWTYPE;
  v_sha text;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.result');
  SELECT * INTO v_row FROM core.runs WHERE tenant_id = v_tenant AND run_id = p_run_id;
  IF v_row.run_id IS NULL OR v_row.result_artifact_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'result');
  END IF;
  SELECT encode(sha256, 'hex') INTO v_sha
    FROM core.artifacts WHERE artifact_id = v_row.result_artifact_id;
  RETURN jsonb_build_object(
    'runId', v_row.run_id,
    'lifecycle', v_row.lifecycle,
    'resultArtifactId', v_row.result_artifact_id,
    'sha256', v_sha
  );
END;
$$;
ALTER FUNCTION core.cmd_get_run_result(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_run_result(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_run_result(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_cancel_run(
  p_run_id uuid,
  p_expected_version bigint,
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
  v_tenant uuid;
  v_row core.runs%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.cancel');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'runs.cancel', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT * INTO v_row FROM core.runs WHERE tenant_id = v_tenant AND run_id = p_run_id FOR UPDATE;
  IF v_row.run_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'run');
  END IF;
  IF p_expected_version IS DISTINCT FROM v_row.version THEN
    PERFORM core.fail_closed('version_conflict', 'run version');
  END IF;
  IF v_row.lifecycle IN ('succeeded', 'failed', 'cancelled') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.runs
     SET lifecycle = 'cancelled', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_tenant AND run_id = p_run_id;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'run.cancelled', jsonb_build_object('runId', p_run_id),
    p_run_id, 'subject', p_run_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('runId', p_run_id, 'lifecycle', 'cancelled', 'version', v_row.version + 1);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'runs.cancel', p_idempotency_key, 200, v_result, 'run', p_run_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_cancel_run(uuid, bigint, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_cancel_run(uuid, bigint, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_cancel_run(uuid, bigint, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_grant_run_access(
  p_grant_id uuid,
  p_run_id uuid,
  p_principal_id uuid,
  p_permissions text[],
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
  v_tenant uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.grant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'runs.grants.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  INSERT INTO core.run_access_grants (tenant_id, grant_id, run_id, principal_id, permissions)
  VALUES (v_tenant, p_grant_id, p_run_id, p_principal_id, p_permissions);
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'run.grant.created',
    jsonb_build_object('grantId', p_grant_id),
    p_run_id, 'subject', p_run_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('grantId', p_grant_id, 'principalId', p_principal_id, 'permissions', p_permissions);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'runs.grants.create', p_idempotency_key, 201, v_result, 'grant', p_grant_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_grant_run_access(uuid, uuid, uuid, text[], text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_grant_run_access(uuid, uuid, uuid, text[], text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_grant_run_access(uuid, uuid, uuid, text[], text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_revoke_run_grant(
  p_run_id uuid,
  p_grant_id uuid,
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
  v_tenant uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run_id, 'run.grant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'runs.grants.revoke', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  UPDATE core.run_access_grants
     SET revoked_at = clock_timestamp(), version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = v_tenant AND grant_id = p_grant_id AND run_id = p_run_id AND revoked_at IS NULL;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'grant');
  END IF;
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'run.grant.revoked',
    jsonb_build_object('grantId', p_grant_id),
    p_run_id, 'subject', p_run_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('grantId', p_grant_id, 'revoked', true);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'runs.grants.revoke', p_idempotency_key, 200, v_result, 'grant', p_grant_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_revoke_run_grant(uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_revoke_run_grant(uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_revoke_run_grant(uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
