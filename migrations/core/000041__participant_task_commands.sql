-- Participant add/remove and task create, assign, transition, and relate.

CREATE FUNCTION core.cmd_mutate_participant(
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
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'cases.participants', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  PERFORM core.require_case_participant(p_case_id);
  PERFORM core.lock_case(p_case_id);
  IF p_remove THEN
    UPDATE core.case_participants
       SET removed_at = core.now()
     WHERE tenant_id = v_tenant AND case_id = p_case_id
       AND principal_id = p_principal_id AND removed_at IS NULL;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'participant'); END IF;
    PERFORM core.append_event(
      v_tenant, gen_random_uuid(), 'case.participant.removed',
      jsonb_build_object('principalId', p_principal_id),
      p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
    );
    v_result := jsonb_build_object('caseId', p_case_id, 'principalId', p_principal_id, 'removed', true);
  ELSE
    INSERT INTO core.case_participants (tenant_id, participant_id, case_id, principal_id, role)
    VALUES (v_tenant, p_participant_id, p_case_id, p_principal_id, COALESCE(p_role, 'member'));
    PERFORM core.append_event(
      v_tenant, gen_random_uuid(), 'case.participant.added',
      jsonb_build_object('principalId', p_principal_id, 'role', COALESCE(p_role, 'member')),
      p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
    );
    v_result := jsonb_build_object(
      'participantId', p_participant_id, 'caseId', p_case_id,
      'principalId', p_principal_id, 'role', COALESCE(p_role, 'member')
    );
  END IF;
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'cases.participants', p_idempotency_key, 201, v_result, 'participant', p_participant_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_mutate_participant(uuid, uuid, uuid, text, boolean, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_mutate_participant(uuid, uuid, uuid, text, boolean, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_mutate_participant(uuid, uuid, uuid, text, boolean, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_task(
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
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'task.created',
    jsonb_build_object('taskId', p_task_id, 'caseId', p_case_id),
    p_case_id, 'subject', p_case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'taskId', p_task_id, 'caseId', p_case_id, 'title', btrim(p_title),
    'required', COALESCE(p_required, true), 'lifecycle', 'ready', 'version', 1
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'tasks.create', p_idempotency_key, 201, v_result, 'task', p_task_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_task(uuid, uuid, text, boolean, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_task(uuid, uuid, text, boolean, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_task(uuid, uuid, text, boolean, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_transition_task(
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
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'task.transitioned',
    jsonb_build_object('taskId', p_task_id, 'lifecycle', p_lifecycle),
    v_task.case_id, 'subject', v_task.case_id, p_idempotency_key, NULL, NULL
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
ALTER FUNCTION core.cmd_transition_task(uuid, bigint, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_task(uuid, bigint, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_task(uuid, bigint, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;
