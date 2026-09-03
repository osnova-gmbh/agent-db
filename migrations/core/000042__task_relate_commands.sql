-- Task assignment history and cycle-free dependency edges.

CREATE FUNCTION core.cmd_assign_task(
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
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'task.assigned',
    jsonb_build_object('taskId', p_task_id, 'principalId', p_principal_id),
    v_task.case_id, 'subject', v_task.case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'assignmentId', p_assignment_id, 'taskId', p_task_id, 'principalId', p_principal_id
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'tasks.assign', p_idempotency_key, 201, v_result, 'assignment', p_assignment_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_assign_task(uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_assign_task(uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_assign_task(uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_add_task_dependency(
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
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'task.dependency.added',
    jsonb_build_object('predecessorId', p_predecessor_id, 'successorId', p_successor_id),
    v_succ.case_id, 'subject', v_succ.case_id, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'dependencyId', p_dependency_id,
    'predecessorId', p_predecessor_id,
    'successorId', p_successor_id
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'tasks.depend', p_idempotency_key, 201, v_result, 'dependency', p_dependency_id);
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_add_task_dependency(uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
