-- WS3-T05: require a fenced checkpoint v2 before releasing a parked attempt.

CREATE OR REPLACE FUNCTION core.cmd_park_attempt(
  p_attempt_id uuid,
  p_generation integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_checkpoint core.checkpoints%ROWTYPE;
  v_waiting boolean := false;
  v_execution_id uuid;
BEGIN
  v_attempt := core.require_current_attempt(p_attempt_id, p_generation);
  SELECT * INTO v_work
    FROM core.work_items
   WHERE tenant_id = v_attempt.tenant_id
     AND work_item_id = v_attempt.work_item_id
   FOR UPDATE;
  SELECT c.* INTO v_checkpoint
    FROM core.checkpoints c
   WHERE c.tenant_id = v_attempt.tenant_id
     AND c.attempt_id = p_attempt_id
     AND c.format_version = 2
     AND c.payload ->> 'format' = 'agentdb.checkpoint.v2'
   ORDER BY c.created_at DESC, c.checkpoint_id DESC
   LIMIT 1;
  IF v_checkpoint.checkpoint_id IS NULL THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'checkpoint v2 required');
  END IF;
  v_execution_id := core.latest_attempt_execution_id(v_attempt.tenant_id, p_attempt_id);
  IF v_execution_id IS NULL
     OR v_checkpoint.execution_id IS DISTINCT FROM v_execution_id THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'current checkpoint v2 required');
  END IF;
  SELECT EXISTS (
    SELECT 1
      FROM core.waits wait_row
     WHERE wait_row.tenant_id = v_work.tenant_id
       AND wait_row.lifecycle = 'pending'
       AND (
         wait_row.case_id = v_work.case_id
         OR wait_row.task_id = v_work.task_id
       )
  ) INTO v_waiting;
  UPDATE core.work_attempts
     SET lifecycle = 'parked',
         version = version + 1,
         updated_at = core.now()
   WHERE tenant_id = v_attempt.tenant_id
     AND attempt_id = p_attempt_id;
  IF v_waiting THEN
    UPDATE core.work_items
       SET lifecycle = 'parked',
           current_attempt_id = NULL,
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id
       AND work_item_id = v_attempt.work_item_id;
    UPDATE core.queue_dispatches
       SET lifecycle = 'obsolete'
     WHERE tenant_id = v_attempt.tenant_id
       AND dispatch_id = v_attempt.dispatch_id;
  ELSE
    UPDATE core.work_items
       SET lifecycle = 'queued',
           current_attempt_id = NULL,
           generation = generation + 1,
           version = version + 1,
           updated_at = core.now()
     WHERE tenant_id = v_attempt.tenant_id
       AND work_item_id = v_attempt.work_item_id;
  END IF;
  PERFORM core.append_work_shape_attributed_event(
    v_attempt.tenant_id, gen_random_uuid(), 'work.parked',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', v_work.work_item_id,
      'dispatchId', v_attempt.dispatch_id,
      'attemptId', p_attempt_id,
      'checkpointId', v_checkpoint.checkpoint_id,
      'waiting', v_waiting,
      'executionId', v_execution_id
    )),
    v_work.parent_shape, v_work.run_id, v_work.case_id, v_work.task_id,
    v_execution_id, NULL, NULL, NULL
  );
  RETURN jsonb_build_object(
    'attemptId', p_attempt_id,
    'lifecycle', 'parked',
    'checkpointId', v_checkpoint.checkpoint_id,
    'waiting', v_waiting
  );
END;
$$;
ALTER FUNCTION core.cmd_park_attempt(uuid, integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_park_attempt(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_park_attempt(uuid, integer)
  TO agentdb_api, agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.cmd_resume_task(
  p_work_item_id uuid,
  p_dispatch_id uuid,
  p_task_id uuid,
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
  v_checkpoint core.checkpoints%ROWTYPE;
  v_prior uuid;
  v_prior_work core.work_items%ROWTYPE;
  v_old_dispatch uuid;
  v_created jsonb;
  v_context jsonb;
  v_result jsonb;
  v_leaf_count integer;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'tasks.resume', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_task
    FROM core.tasks
   WHERE tenant_id = v_tenant
     AND task_id = p_task_id;
  IF v_task.task_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  PERFORM core.require_case_participant(v_task.case_id);
  PERFORM core.lock_case(v_task.case_id);
  PERFORM core.expire_due_waits(v_task.case_id);
  v_context := core.build_resume_context(v_task.case_id);
  SELECT count(*) INTO v_leaf_count
    FROM core.work_items work
   WHERE work.tenant_id = v_tenant
     AND work.task_id = p_task_id
     AND work.lifecycle = 'parked'
     AND work.pool_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM core.work_attempts attempt
        WHERE attempt.tenant_id = work.tenant_id
          AND attempt.work_item_id = work.work_item_id
          AND attempt.lifecycle = 'parked'
     )
     AND NOT EXISTS (
       SELECT 1
         FROM core.work_items successor
        WHERE successor.tenant_id = work.tenant_id
          AND successor.supersedes_work_item_id = work.work_item_id
     );
  IF v_leaf_count = 0 THEN
    PERFORM core.fail_closed('validation_failed', 'resumable leaf');
  ELSIF v_leaf_count > 1 THEN
    PERFORM core.fail_closed('ambiguous_route', 'resumable leaf');
  END IF;
  SELECT work.* INTO v_prior_work
    FROM core.work_items work
   WHERE work.tenant_id = v_tenant
     AND work.task_id = p_task_id
     AND work.lifecycle = 'parked'
     AND work.pool_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM core.work_attempts attempt
        WHERE attempt.tenant_id = work.tenant_id
          AND attempt.work_item_id = work.work_item_id
          AND attempt.lifecycle = 'parked'
     )
     AND NOT EXISTS (
       SELECT 1
         FROM core.work_items successor
        WHERE successor.tenant_id = work.tenant_id
          AND successor.supersedes_work_item_id = work.work_item_id
     )
   FOR UPDATE;
  SELECT checkpoint.* INTO v_checkpoint
    FROM core.checkpoints checkpoint
    JOIN core.work_attempts attempt
      ON attempt.tenant_id = checkpoint.tenant_id
     AND attempt.attempt_id = checkpoint.attempt_id
   WHERE checkpoint.tenant_id = v_tenant
     AND attempt.work_item_id = v_prior_work.work_item_id
     AND attempt.lifecycle = 'parked'
     AND (
       (
         checkpoint.format_version = 2
         AND checkpoint.payload ->> 'format' = 'agentdb.checkpoint.v2'
       )
       OR (
         checkpoint.format_version = 1
         AND COALESCE(
           checkpoint.payload ->> 'format', 'agentdb.checkpoint.v1'
         ) = 'agentdb.checkpoint.v1'
       )
     )
   ORDER BY checkpoint.created_at DESC, checkpoint.checkpoint_id DESC
   LIMIT 1;
  IF v_checkpoint.checkpoint_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint missing');
  END IF;
  v_prior := v_checkpoint.execution_id;
  IF v_prior IS NULL THEN
    SELECT execution.execution_id INTO v_prior
      FROM core.executions execution
     WHERE execution.tenant_id = v_tenant
       AND execution.attempt_id = v_checkpoint.attempt_id
     ORDER BY execution.created_at DESC
     LIMIT 1;
  END IF;
  SELECT dispatch.dispatch_id INTO v_old_dispatch
    FROM core.queue_dispatches dispatch
   WHERE dispatch.tenant_id = v_tenant
     AND dispatch.work_item_id = v_prior_work.work_item_id
   ORDER BY dispatch.created_at DESC
   LIMIT 1;
  IF v_old_dispatch IS NOT NULL THEN
    UPDATE core.queue_dispatches
       SET lifecycle = 'obsolete'
     WHERE tenant_id = v_tenant
       AND dispatch_id = v_old_dispatch
       AND lifecycle IN ('pending', 'published');
  END IF;
  v_created := core.create_work_with_dispatch(
    v_tenant, p_work_item_id, p_dispatch_id, 'task',
    NULL, v_task.case_id, p_task_id, v_prior_work.pool_id,
    v_prior_work.generation + 1, v_prior_work.root_work_item_id,
    v_prior_work.work_item_id, v_old_dispatch, v_checkpoint.checkpoint_id,
    v_prior, jsonb_build_object('taskId', p_task_id), 'parked'
  );
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'work.resumed',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', p_work_item_id,
      'dispatchId', p_dispatch_id,
      'checkpointId', v_checkpoint.checkpoint_id,
      'manifestId', v_context ->> 'manifestId',
      'snapshotId', v_context ->> 'snapshotId',
      'rootWorkItemId', v_created ->> 'rootWorkItemId',
      'supersedesWorkItemId', v_prior_work.work_item_id,
      'priorExecutionId', v_prior
    )),
    'task', NULL, v_task.case_id, p_task_id,
    NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_build_object(
    'taskId', p_task_id,
    'workItemId', p_work_item_id,
    'dispatchId', p_dispatch_id,
    'checkpointId', v_checkpoint.checkpoint_id,
    'parentShape', 'task',
    'rootWorkItemId', v_created ->> 'rootWorkItemId',
    'supersedesWorkItemId', v_prior_work.work_item_id,
    'manifestId', v_context ->> 'manifestId',
    'snapshotId', v_context ->> 'snapshotId',
    'contextSha256', v_context ->> 'sha256'
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'tasks.resume', p_idempotency_key, 200,
    v_result, 'work', p_work_item_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_resume_task(uuid, uuid, uuid, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resume_task(uuid, uuid, uuid, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resume_task(uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

UPDATE core.component_versions
   SET version = '000107__park_checkpoint_settlement',
       recorded_at = now()
 WHERE component = 'schema';
