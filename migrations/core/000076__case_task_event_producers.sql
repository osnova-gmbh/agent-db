-- WS1-T03: migrate case and task event producers to append_event_attributed.

CREATE FUNCTION core.tenant_audit_stream_id(p_tenant_id uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE v_stream_id uuid;
BEGIN
  SELECT stream_id INTO v_stream_id
    FROM core.event_streams
   WHERE tenant_id = p_tenant_id AND stream_key = 'tenant-audit';
  IF v_stream_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'tenant audit stream');
  END IF;
  RETURN v_stream_id;
END;
$$;
ALTER FUNCTION core.tenant_audit_stream_id(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_audit_stream_id(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.tenant_audit_stream_id(uuid)
  FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_case_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_case_id uuid,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE v_audit uuid;
BEGIN
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  PERFORM core.append_event_attributed(
    p_tenant_id, p_event_id, p_type_key, 1, p_payload,
    jsonb_build_array(jsonb_build_object('objectId', p_case_id, 'roleName', 'subject')),
    jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object('streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text)
    ),
    'internal', 1, 1, 1,
    NULL, p_idempotency_key, p_source_identity, p_causation_id, NULL
  );
END;
$$;
ALTER FUNCTION core.append_case_attributed_event(
  uuid, uuid, text, jsonb, uuid, text, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_case_attributed_event(
  uuid, uuid, text, jsonb, uuid, text, text, uuid
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_case_attributed_event(
  uuid, uuid, text, jsonb, uuid, text, text, uuid
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_task_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_task_id uuid,
  p_case_id uuid,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE v_audit uuid;
BEGIN
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  PERFORM core.append_event_attributed(
    p_tenant_id, p_event_id, p_type_key, 1, p_payload,
    jsonb_build_array(
      jsonb_build_object('objectId', p_task_id, 'roleName', 'subject'),
      jsonb_build_object('objectId', p_case_id, 'roleName', 'context')
    ),
    jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object('streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text),
      jsonb_build_object('streamId', p_task_id, 'streamKey', 'task:' || p_task_id::text)
    ),
    'internal', 1, 1, 1,
    NULL, p_idempotency_key, p_source_identity, p_causation_id, NULL
  );
END;
$$;
ALTER FUNCTION core.append_task_attributed_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_task_attributed_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text, uuid
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_task_attributed_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text, uuid
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_wait_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_type_key text,
  p_payload jsonb,
  p_case_id uuid,
  p_task_id uuid,
  p_idempotency_key text DEFAULT NULL,
  p_source_identity text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE v_audit uuid;
BEGIN
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  IF p_task_id IS NOT NULL THEN
    PERFORM core.append_event_attributed(
      p_tenant_id, p_event_id, p_type_key, 1, p_payload,
      jsonb_build_array(
        jsonb_build_object('objectId', p_task_id, 'roleName', 'subject'),
        jsonb_build_object('objectId', p_case_id, 'roleName', 'context')
      ),
      jsonb_build_array(
        jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
        jsonb_build_object('streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text),
        jsonb_build_object('streamId', p_task_id, 'streamKey', 'task:' || p_task_id::text)
      ),
      'internal', 1, 1, 1,
      NULL, p_idempotency_key, p_source_identity, NULL, NULL
    );
  ELSE
    PERFORM core.append_case_attributed_event(
      p_tenant_id, p_event_id, p_type_key, p_payload, p_case_id,
      p_idempotency_key, p_source_identity, NULL
    );
  END IF;
END;
$$;
ALTER FUNCTION core.append_wait_attributed_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_wait_attributed_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_wait_attributed_event(
  uuid, uuid, text, jsonb, uuid, uuid, text, text
) FROM agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.append_task_dependency_attributed_event(
  p_tenant_id uuid,
  p_event_id uuid,
  p_payload jsonb,
  p_successor_id uuid,
  p_predecessor_id uuid,
  p_case_id uuid,
  p_idempotency_key text DEFAULT NULL,
  p_causation_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE v_audit uuid;
BEGIN
  v_audit := core.tenant_audit_stream_id(p_tenant_id);
  PERFORM core.append_event_attributed(
    p_tenant_id, p_event_id, 'task.dependency.added', 1, p_payload,
    jsonb_build_array(
      jsonb_build_object('objectId', p_successor_id, 'roleName', 'subject'),
      jsonb_build_object('objectId', p_predecessor_id, 'roleName', 'predecessor'),
      jsonb_build_object('objectId', p_case_id, 'roleName', 'context')
    ),
    jsonb_build_array(
      jsonb_build_object('streamId', v_audit, 'streamKey', 'tenant-audit'),
      jsonb_build_object(
        'streamId', p_case_id, 'streamKey', 'case:' || p_case_id::text
      ),
      jsonb_build_object(
        'streamId', p_successor_id, 'streamKey', 'task:' || p_successor_id::text
      ),
      jsonb_build_object(
        'streamId', p_predecessor_id, 'streamKey', 'task:' || p_predecessor_id::text
      )
    ),
    'internal', 1, 1, 1,
    NULL, p_idempotency_key, NULL, p_causation_id, NULL
  );
END;
$$;
ALTER FUNCTION core.append_task_dependency_attributed_event(
  uuid, uuid, jsonb, uuid, uuid, uuid, text, uuid
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_task_dependency_attributed_event(
  uuid, uuid, jsonb, uuid, uuid, uuid, text, uuid
) FROM PUBLIC;
REVOKE ALL ON FUNCTION core.append_task_dependency_attributed_event(
  uuid, uuid, jsonb, uuid, uuid, uuid, text, uuid
) FROM agentdb_api, agentdb_coordinator;

INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
SELECT t.tenant_id, t.task_id, 'task:' || t.task_id::text, 0, decode(repeat('00', 32), 'hex')
  FROM core.tasks t
 WHERE NOT EXISTS (
   SELECT 1 FROM core.event_streams es
    WHERE es.tenant_id = t.tenant_id AND es.stream_id = t.task_id
 );

CREATE OR REPLACE FUNCTION core.cmd_create_case(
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
  PERFORM core.append_case_attributed_event(
    v_tenant, gen_random_uuid(), 'case.created',
    jsonb_build_object('caseId', p_case_id, 'title', btrim(p_title)),
    p_case_id, p_idempotency_key, NULL, NULL
  );
  SELECT * INTO v_row FROM core.cases WHERE tenant_id = v_tenant AND case_id = p_case_id;
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.create', p_idempotency_key, 201, v_result, 'case', p_case_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_transition_case(
  p_case_id uuid,
  p_expected_version bigint,
  p_lifecycle text,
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
  v_row core.cases%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.transition', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF p_lifecycle NOT IN ('open', 'waiting') OR v_row.lifecycle NOT IN ('open', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.cases
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_case_attributed_event(
    v_tenant, gen_random_uuid(), 'case.transitioned',
    jsonb_build_object('lifecycle', p_lifecycle),
    p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.transition', p_idempotency_key, 200, v_result, 'case', p_case_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_complete_case(
  p_case_id uuid,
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
  v_tenant uuid := core.current_tenant_id();
  v_row core.cases%ROWTYPE;
  v_unmet jsonb;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.complete', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF v_row.lifecycle NOT IN ('open', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  PERFORM core.require_case_complete_authority(p_case_id);
  v_unmet := core.completion_unmet(p_case_id);
  IF v_unmet IS NOT NULL THEN
    PERFORM core.fail_closed('completion_requirements_unmet', v_unmet::text);
  END IF;
  UPDATE core.cases
     SET lifecycle = 'completed',
         outcome = jsonb_build_object('status', 'completed', 'at', core.now()),
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_case_attributed_event(
    v_tenant, gen_random_uuid(), 'case.completed',
    jsonb_build_object('caseId', p_case_id),
    p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.complete', p_idempotency_key, 200, v_result, 'case', p_case_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_cancel_case(
  p_case_id uuid,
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
  v_tenant uuid := core.current_tenant_id();
  v_row core.cases%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.cancel', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF v_row.lifecycle NOT IN ('open', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.cases
     SET lifecycle = 'cancelled',
         outcome = jsonb_build_object('status', 'cancelled', 'at', core.now()),
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_case_attributed_event(
    v_tenant, gen_random_uuid(), 'case.cancelled',
    jsonb_build_object('caseId', p_case_id),
    p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.cancel', p_idempotency_key, 200, v_result, 'case', p_case_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_reopen_case(
  p_case_id uuid,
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
  v_tenant uuid := core.current_tenant_id();
  v_row core.cases%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.reopen', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  v_row := core.lock_case(p_case_id);
  IF v_row.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'case version');
  END IF;
  IF v_row.lifecycle NOT IN ('completed', 'cancelled') THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.cases
     SET lifecycle = 'open',
         prior_outcome = outcome,
         outcome = NULL,
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id
   RETURNING * INTO v_row;
  PERFORM core.append_case_attributed_event(
    v_tenant, gen_random_uuid(), 'case.reopened',
    jsonb_build_object('priorOutcome', v_row.prior_outcome),
    p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := core.case_json(v_row);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.reopen', p_idempotency_key, 200, v_result, 'case', p_case_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_mutate_participant(
  p_participant_id uuid,
  p_case_id uuid,
  p_principal_id uuid,
  p_role text,
  p_remove boolean,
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
  v_result jsonb;
  v_removed_participant_id uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'cases.participants', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  PERFORM core.lock_case(p_case_id);
  IF p_remove THEN
    UPDATE core.case_participants
       SET removed_at = core.now()
     WHERE tenant_id = v_tenant AND case_id = p_case_id
       AND principal_id = p_principal_id AND removed_at IS NULL
     RETURNING participant_id INTO v_removed_participant_id;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'participant'); END IF;
    PERFORM core.append_case_attributed_event(
      v_tenant, gen_random_uuid(), 'case.participant.removed',
      jsonb_build_object(
        'participantId', v_removed_participant_id,
        'principalId', p_principal_id
      ),
      p_case_id, p_idempotency_key, NULL, NULL
    );
    v_result := jsonb_build_object(
      'caseId', p_case_id,
      'participantId', v_removed_participant_id,
      'principalId', p_principal_id,
      'removed', true
    );
    PERFORM core.finish_idempotency(
      v_tenant, v_actor, 'cases.participants', p_idempotency_key, 201, v_result,
      'participant', v_removed_participant_id
    );
    RETURN v_result;
  ELSE
    INSERT INTO core.case_participants (tenant_id, participant_id, case_id, principal_id, role)
    VALUES (v_tenant, p_participant_id, p_case_id, p_principal_id, COALESCE(p_role, 'member'));
    PERFORM core.append_case_attributed_event(
      v_tenant, gen_random_uuid(), 'case.participant.added',
      jsonb_build_object(
        'participantId', p_participant_id,
        'principalId', p_principal_id,
        'role', COALESCE(p_role, 'member')
      ),
      p_case_id, p_idempotency_key, NULL, NULL
    );
    v_result := jsonb_build_object(
      'participantId', p_participant_id, 'caseId', p_case_id,
      'principalId', p_principal_id, 'role', COALESCE(p_role, 'member')
    );
  END IF;
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'cases.participants', p_idempotency_key, 201, v_result,
    'participant', p_participant_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_create_task(
  p_task_id uuid,
  p_case_id uuid,
  p_title text,
  p_required boolean,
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
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'tasks.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  PERFORM core.lock_case(p_case_id);
  SELECT workspace_id INTO v_workspace FROM core.cases
   WHERE tenant_id = v_tenant AND case_id = p_case_id;
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version, workspace_id)
  VALUES (v_tenant, p_task_id, 'task', 1, v_workspace);
  INSERT INTO core.tasks (tenant_id, task_id, case_id, title, required, lifecycle)
  VALUES (v_tenant, p_task_id, p_case_id, btrim(p_title), COALESCE(p_required, true), 'ready');
  INSERT INTO core.event_streams (tenant_id, stream_id, stream_key, current_position, current_hash)
  VALUES (v_tenant, p_task_id, 'task:' || p_task_id::text, 0, decode(repeat('00', 32), 'hex'));
  PERFORM core.append_task_attributed_event(
    v_tenant, gen_random_uuid(), 'task.created',
    jsonb_build_object('taskId', p_task_id, 'caseId', p_case_id),
    p_task_id, p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'taskId', p_task_id, 'caseId', p_case_id, 'title', btrim(p_title),
    'required', COALESCE(p_required, true), 'lifecycle', 'ready', 'version', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'tasks.create', p_idempotency_key, 201, v_result, 'task', p_task_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_transition_task(
  p_task_id uuid,
  p_expected_version bigint,
  p_lifecycle text,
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
  v_task core.tasks%ROWTYPE;
  v_ok boolean := false;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'tasks.transition', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_task FROM core.tasks WHERE tenant_id = v_tenant AND task_id = p_task_id FOR UPDATE;
  IF v_task.task_id IS NULL THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  PERFORM core.require_case_participant(v_task.case_id);
  PERFORM core.lock_case(v_task.case_id);
  IF v_task.version IS DISTINCT FROM p_expected_version THEN
    PERFORM core.fail_closed('version_conflict', 'task version');
  END IF;
  IF v_task.lifecycle = 'blocked' AND p_lifecycle = 'ready' THEN v_ok := true; END IF;
  IF v_task.lifecycle = 'ready' AND p_lifecycle IN ('in_progress', 'cancelled') THEN v_ok := true; END IF;
  IF v_task.lifecycle = 'in_progress' AND p_lifecycle IN ('waiting', 'completed', 'failed', 'cancelled') THEN
    v_ok := true;
  END IF;
  IF v_task.lifecycle = 'waiting' AND p_lifecycle IN ('in_progress', 'completed', 'failed', 'cancelled') THEN
    v_ok := true;
  END IF;
  IF NOT v_ok THEN PERFORM core.fail_closed('invalid_transition', v_task.lifecycle); END IF;
  UPDATE core.tasks
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND task_id = p_task_id
   RETURNING * INTO v_task;
  PERFORM core.append_task_attributed_event(
    v_tenant, gen_random_uuid(), 'task.transitioned',
    jsonb_build_object('taskId', p_task_id, 'lifecycle', p_lifecycle),
    p_task_id, v_task.case_id, p_idempotency_key, NULL, NULL
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'tasks.transition', p_idempotency_key, 200,
    jsonb_build_object(
      'taskId', p_task_id, 'lifecycle', p_lifecycle, 'version', v_task.version, 'caseId', v_task.case_id
    ),
    'task', p_task_id
  );
  RETURN jsonb_build_object(
    'taskId', p_task_id, 'lifecycle', p_lifecycle, 'version', v_task.version, 'caseId', v_task.case_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_assign_task(
  p_assignment_id uuid,
  p_task_id uuid,
  p_principal_id uuid,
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
  v_task core.tasks%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'tasks.assign', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_task FROM core.tasks WHERE tenant_id = v_tenant AND task_id = p_task_id;
  IF v_task.task_id IS NULL THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  PERFORM core.require_case_participant(v_task.case_id);
  PERFORM core.lock_case(v_task.case_id);
  UPDATE core.task_assignments
     SET unassigned_at = core.now()
   WHERE tenant_id = v_tenant AND task_id = p_task_id AND unassigned_at IS NULL;
  INSERT INTO core.task_assignments (tenant_id, assignment_id, task_id, principal_id)
  VALUES (v_tenant, p_assignment_id, p_task_id, p_principal_id);
  PERFORM core.append_task_attributed_event(
    v_tenant, gen_random_uuid(), 'task.assigned',
    jsonb_build_object('taskId', p_task_id, 'principalId', p_principal_id),
    p_task_id, v_task.case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'assignmentId', p_assignment_id, 'taskId', p_task_id, 'principalId', p_principal_id
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'tasks.assign', p_idempotency_key, 201, v_result,
    'assignment', p_assignment_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_add_task_dependency(
  p_dependency_id uuid,
  p_successor_id uuid,
  p_predecessor_id uuid,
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
  v_succ core.tasks%ROWTYPE;
  v_pred core.tasks%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'tasks.depend', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_succ FROM core.tasks WHERE tenant_id = v_tenant AND task_id = p_successor_id;
  SELECT * INTO v_pred FROM core.tasks WHERE tenant_id = v_tenant AND task_id = p_predecessor_id;
  IF v_succ.task_id IS NULL OR v_pred.task_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  IF v_succ.case_id IS DISTINCT FROM v_pred.case_id THEN
    PERFORM core.fail_closed('validation_failed', 'cross-case dependency');
  END IF;
  PERFORM core.require_case_participant(v_succ.case_id);
  PERFORM core.lock_case(v_succ.case_id);
  IF core.task_dep_creates_cycle(v_succ.case_id, p_predecessor_id, p_successor_id) THEN
    PERFORM core.fail_closed('validation_failed', 'dependency cycle');
  END IF;
  INSERT INTO core.task_dependencies (
    tenant_id, dependency_id, case_id, predecessor_id, successor_id
  ) VALUES (
    v_tenant, p_dependency_id, v_succ.case_id, p_predecessor_id, p_successor_id
  );
  IF v_pred.lifecycle NOT IN ('completed', 'cancelled') AND v_succ.lifecycle = 'ready' THEN
    UPDATE core.tasks
       SET lifecycle = 'blocked', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND task_id = p_successor_id;
  END IF;
  PERFORM core.append_task_dependency_attributed_event(
    v_tenant, gen_random_uuid(),
    jsonb_build_object('predecessorId', p_predecessor_id, 'successorId', p_successor_id),
    p_successor_id, p_predecessor_id, v_succ.case_id, p_idempotency_key, NULL
  );
  v_result := jsonb_build_object(
    'dependencyId', p_dependency_id,
    'predecessorId', p_predecessor_id,
    'successorId', p_successor_id
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'tasks.depend', p_idempotency_key, 201, v_result,
    'dependency', p_dependency_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_create_wait(
  p_wait_id uuid,
  p_case_id uuid,
  p_task_id uuid,
  p_kind text,
  p_due_at timestamptz,
  p_mandatory boolean,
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
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'waits.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  PERFORM core.lock_case(p_case_id);
  IF p_kind = 'time' AND p_due_at IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'dueAt required');
  END IF;
  INSERT INTO core.waits (
    tenant_id, wait_id, case_id, task_id, kind, due_at, mandatory, lifecycle
  ) VALUES (
    v_tenant, p_wait_id, p_case_id, p_task_id, p_kind, p_due_at, COALESCE(p_mandatory, true), 'pending'
  );
  IF p_kind = 'time' THEN
    INSERT INTO core.timers (tenant_id, timer_id, wait_id, due_at, lifecycle)
    VALUES (v_tenant, gen_random_uuid(), p_wait_id, p_due_at, 'scheduled');
  END IF;
  UPDATE core.cases
     SET lifecycle = 'waiting', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'open';
  IF p_task_id IS NOT NULL THEN
    UPDATE core.tasks
       SET lifecycle = 'waiting', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND task_id = p_task_id AND lifecycle = 'in_progress';
  END IF;
  PERFORM core.append_wait_attributed_event(
    v_tenant, gen_random_uuid(), 'wait.created',
    jsonb_build_object('waitId', p_wait_id, 'kind', p_kind),
    p_case_id, p_task_id, p_idempotency_key, NULL
  );
  v_result := jsonb_build_object(
    'waitId', p_wait_id, 'caseId', p_case_id, 'kind', p_kind,
    'dueAt', p_due_at, 'mandatory', COALESCE(p_mandatory, true), 'lifecycle', 'pending'
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'waits.create', p_idempotency_key, 201, v_result, 'wait', p_wait_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_finish_wait(
  p_wait_id uuid,
  p_lifecycle text,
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
  v_wait core.waits%ROWTYPE;
  v_event text;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'waits.finish', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_wait FROM core.waits WHERE tenant_id = v_tenant AND wait_id = p_wait_id FOR UPDATE;
  IF v_wait.wait_id IS NULL THEN PERFORM core.fail_closed('not_found', 'wait'); END IF;
  PERFORM core.require_case_participant(v_wait.case_id);
  PERFORM core.lock_case(v_wait.case_id);
  IF v_wait.lifecycle <> 'pending' THEN
    PERFORM core.fail_closed('invalid_transition', v_wait.lifecycle);
  END IF;
  IF p_lifecycle NOT IN ('satisfied', 'expired', 'cancelled') THEN
    PERFORM core.fail_closed('validation_failed', 'lifecycle');
  END IF;
  UPDATE core.waits
     SET lifecycle = p_lifecycle, version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND wait_id = p_wait_id
   RETURNING * INTO v_wait;
  IF p_lifecycle = 'cancelled' THEN
    UPDATE core.timers SET lifecycle = 'cancelled'
     WHERE tenant_id = v_tenant AND wait_id = p_wait_id AND lifecycle = 'scheduled';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.waits
     WHERE tenant_id = v_tenant AND case_id = v_wait.case_id AND lifecycle = 'pending'
  ) THEN
    UPDATE core.cases
       SET lifecycle = 'open', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND case_id = v_wait.case_id AND lifecycle = 'waiting';
  END IF;
  v_event := CASE p_lifecycle
    WHEN 'satisfied' THEN 'wait.satisfied'
    WHEN 'expired' THEN 'wait.expired'
    ELSE 'wait.cancelled'
  END;
  PERFORM core.append_wait_attributed_event(
    v_tenant, gen_random_uuid(), v_event,
    jsonb_build_object('waitId', p_wait_id),
    v_wait.case_id, v_wait.task_id, p_idempotency_key, NULL
  );
  v_result := jsonb_build_object('waitId', p_wait_id, 'lifecycle', p_lifecycle, 'caseId', v_wait.case_id);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'waits.finish', p_idempotency_key, 200, v_result, 'wait', p_wait_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_request_attention(
  p_attention_id uuid,
  p_case_id uuid,
  p_reason text,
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
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'attention.request', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  PERFORM core.lock_case(p_case_id);
  INSERT INTO core.attention_items (tenant_id, attention_id, case_id, reason, lifecycle)
  VALUES (v_tenant, p_attention_id, p_case_id, btrim(p_reason), 'open');
  PERFORM core.append_case_attributed_event(
    v_tenant, gen_random_uuid(), 'attention.requested',
    jsonb_build_object('attentionId', p_attention_id),
    p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'attentionId', p_attention_id, 'caseId', p_case_id, 'reason', btrim(p_reason), 'lifecycle', 'open'
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'attention.request', p_idempotency_key, 201, v_result,
    'attention', p_attention_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_resolve_attention(
  p_attention_id uuid,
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
  v_row core.attention_items%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'attention.resolve', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_row FROM core.attention_items
   WHERE tenant_id = v_tenant AND attention_id = p_attention_id FOR UPDATE;
  IF v_row.attention_id IS NULL THEN PERFORM core.fail_closed('not_found', 'attention'); END IF;
  PERFORM core.require_case_participant(v_row.case_id);
  PERFORM core.lock_case(v_row.case_id);
  IF v_row.lifecycle <> 'open' THEN
    PERFORM core.fail_closed('invalid_transition', v_row.lifecycle);
  END IF;
  UPDATE core.attention_items
     SET lifecycle = 'resolved', version = version + 1, updated_at = core.now()
   WHERE tenant_id = v_tenant AND attention_id = p_attention_id
   RETURNING * INTO v_row;
  PERFORM core.append_case_attributed_event(
    v_tenant, gen_random_uuid(), 'attention.resolved',
    jsonb_build_object('attentionId', p_attention_id),
    v_row.case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object('attentionId', p_attention_id, 'lifecycle', 'resolved', 'caseId', v_row.case_id);
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'attention.resolve', p_idempotency_key, 200, v_result,
    'attention', p_attention_id
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION core.expire_due_waits(p_case_id uuid)
RETURNS integer
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.current_tenant_id();
  v_count integer := 0;
  v_wait core.waits%ROWTYPE;
BEGIN
  PERFORM core.require_recovery_active();
  PERFORM core.lock_case(p_case_id);
  FOR v_wait IN
    SELECT w.* FROM core.waits w
     WHERE w.tenant_id = v_tenant AND w.case_id = p_case_id
       AND w.lifecycle = 'pending' AND w.kind = 'time'
       AND w.due_at IS NOT NULL AND w.due_at <= core.now()
     FOR UPDATE
  LOOP
    UPDATE core.waits
       SET lifecycle = 'expired', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND wait_id = v_wait.wait_id;
    UPDATE core.timers
       SET lifecycle = 'fired', fired_at = core.now()
     WHERE tenant_id = v_tenant AND wait_id = v_wait.wait_id AND lifecycle = 'scheduled';
    PERFORM core.append_wait_attributed_event(
      v_tenant, gen_random_uuid(), 'timer.fired',
      jsonb_build_object('waitId', v_wait.wait_id),
      v_wait.case_id, v_wait.task_id, NULL,
      'case-task:timer.fired:' || v_wait.wait_id::text
    );
    PERFORM core.append_wait_attributed_event(
      v_tenant, gen_random_uuid(), 'wait.expired',
      jsonb_build_object('waitId', v_wait.wait_id),
      v_wait.case_id, v_wait.task_id, NULL,
      'case-task:wait.expired:' || v_wait.wait_id::text
    );
    v_count := v_count + 1;
  END LOOP;
  IF v_count > 0 AND NOT EXISTS (
    SELECT 1 FROM core.waits
     WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'pending'
  ) THEN
    UPDATE core.cases
       SET lifecycle = 'open', version = version + 1, updated_at = core.now()
     WHERE tenant_id = v_tenant AND case_id = p_case_id AND lifecycle = 'waiting';
  END IF;
  RETURN v_count;
END;
$$;

UPDATE core.component_versions
   SET version = '000076__case_task_event_producers',
       recorded_at = now()
 WHERE component = 'schema';
UPDATE core.component_versions
   SET version = 'ef0f1e52b4e594fe9277b41e15d269ee2cfe290514aa3a43781fbfd39971f052',
       recorded_at = now()
 WHERE component = 'openapi';
