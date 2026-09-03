-- Create, read, and timeline case commands.

CREATE FUNCTION core.cmd_create_case(
  p_case_id uuid,
  p_title text,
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
  v_workspace uuid;
  v_result jsonb;
  v_row core.cases%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT workspace_id INTO v_workspace
    FROM core.workspaces
   WHERE tenant_id = v_tenant AND is_default AND lifecycle = 'active';
  IF v_workspace IS NULL THEN
    PERFORM core.fail_closed('invalid_transition', 'default workspace missing');
  END IF;
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
  VALUES (v_tenant, p_case_id, 'case', 1, v_workspace);
  INSERT INTO core.cases (
    tenant_id, case_id, workspace_id, title, lifecycle, completion_policy_version
  ) VALUES (
    v_tenant, p_case_id, v_workspace, btrim(p_title), 'open', 1
  );
  INSERT INTO core.case_participants (tenant_id, participant_id, case_id, principal_id, role)
  VALUES (v_tenant, gen_random_uuid(), p_case_id, v_actor, 'owner');
  INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
  VALUES (v_tenant, p_case_id, 'case:' || p_case_id::text, 0, decode(repeat('00', 32), 'hex'));
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'case.created',
    jsonb_build_object('caseId', p_case_id, 'title', btrim(p_title)),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  SELECT * INTO v_row FROM core.cases WHERE tenant_id = v_tenant AND case_id = p_case_id;
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.create', p_idempotency_key, 201, v_result, 'case', p_case_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_case(uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_case(uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_case(uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_get_case(p_case_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.cases%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_case_participant(p_case_id);
  SELECT * INTO v_row
    FROM core.cases
   WHERE tenant_id = core.current_tenant_id() AND case_id = p_case_id;
  IF v_row.case_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'case');
  END IF;
  RETURN core.case_json(v_row);
END;
$$;
ALTER FUNCTION core.cmd_get_case(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_case(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_case(uuid) TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_get_case_timeline(p_case_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_case_participant(p_case_id);
  RETURN jsonb_build_object(
    'caseId', p_case_id,
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'eventId', e.event_id,
        'typeKey', e.type_key,
        'payload', e.payload,
        'position', se.position
      ) ORDER BY se.position)
        FROM core.event_stream_entries se
        JOIN core.events e ON e.tenant_id = se.tenant_id AND e.event_id = se.event_id
       WHERE se.tenant_id = core.current_tenant_id() AND se.stream_id = p_case_id
    ), '[]'::jsonb)
  );
END;
$$;
ALTER FUNCTION core.cmd_get_case_timeline(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_get_case_timeline(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_get_case_timeline(uuid)
  TO agentdb_api, agentdb_coordinator;
