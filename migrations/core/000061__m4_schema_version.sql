-- Resume builds a bounded context snapshot; advertise the M4 schema identity.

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
  v_pool uuid;
  v_old_dispatch uuid;
  v_job text;
  v_context jsonb;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(v_tenant, v_actor, 'tasks.resume', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_task FROM core.tasks WHERE tenant_id = v_tenant AND task_id = p_task_id;
  IF v_task.task_id IS NULL THEN PERFORM core.fail_closed('not_found', 'task'); END IF;
  PERFORM core.require_case_participant(v_task.case_id);
  PERFORM core.lock_case(v_task.case_id);
  PERFORM core.expire_due_waits(v_task.case_id);
  v_context := core.build_resume_context(v_task.case_id);
  SELECT c.* INTO v_checkpoint
    FROM core.checkpoints c
    JOIN core.work_attempts a ON a.tenant_id = c.tenant_id AND a.attempt_id = c.attempt_id
    JOIN core.work_items w ON w.tenant_id = a.tenant_id AND w.work_item_id = a.work_item_id
   WHERE c.tenant_id = v_tenant AND w.task_id = p_task_id AND c.format_version = 1
   ORDER BY c.created_at DESC
   LIMIT 1;
  IF v_checkpoint.checkpoint_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint missing');
  END IF;
  IF COALESCE(v_checkpoint.payload ->> 'format', 'agentdb.checkpoint.v1')
       IS DISTINCT FROM 'agentdb.checkpoint.v1' THEN
    PERFORM core.fail_closed('validation_failed', 'checkpoint compatibility');
  END IF;
  SELECT e.execution_id INTO v_prior
    FROM core.executions e
   WHERE e.tenant_id = v_tenant AND e.checkpoint_id = v_checkpoint.checkpoint_id
   ORDER BY e.created_at DESC LIMIT 1;
  IF v_prior IS NULL THEN
    SELECT e.execution_id INTO v_prior
      FROM core.executions e
      JOIN core.work_attempts a ON a.tenant_id = e.tenant_id AND a.attempt_id = e.attempt_id
      JOIN core.work_items w ON w.tenant_id = a.tenant_id AND w.work_item_id = a.work_item_id
     WHERE e.tenant_id = v_tenant AND w.task_id = p_task_id
     ORDER BY e.created_at DESC LIMIT 1;
  END IF;
  SELECT w.pool_id, d.dispatch_id INTO v_pool, v_old_dispatch
    FROM core.work_items w
    LEFT JOIN core.queue_dispatches d
      ON d.tenant_id = w.tenant_id AND d.work_item_id = w.work_item_id
   WHERE w.tenant_id = v_tenant AND w.task_id = p_task_id AND w.pool_id IS NOT NULL
   ORDER BY w.created_at DESC
   LIMIT 1;
  IF v_pool IS NULL THEN
    PERFORM core.fail_closed('route_not_found', 'task route');
  END IF;
  INSERT INTO core.work_items (
    tenant_id, work_item_id, parent_shape, run_id, case_id, task_id, pool_id,
    lifecycle, generation, resume_checkpoint_id, prior_execution_id
  ) VALUES (
    v_tenant, p_work_item_id, 'task', NULL, v_task.case_id, p_task_id, v_pool,
    'queued', 1, v_checkpoint.checkpoint_id, v_prior
  );
  v_job := core.queue_job_id(p_dispatch_id);
  INSERT INTO core.queue_dispatches (
    tenant_id, dispatch_id, work_item_id, queue_name, job_id, generation, lifecycle,
    supersedes_dispatch_id
  ) VALUES (
    v_tenant, p_dispatch_id, p_work_item_id, 'agentdb.work', v_job, 1, 'pending', v_old_dispatch
  );
  PERFORM core.append_event(
    v_tenant, gen_random_uuid(), 'work.resumed',
    jsonb_build_object(
      'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
      'checkpointId', v_checkpoint.checkpoint_id,
      'manifestId', v_context ->> 'manifestId',
      'snapshotId', v_context ->> 'snapshotId'
    ),
    v_task.case_id, 'subject', v_task.case_id, p_idempotency_key, NULL, NULL
  );
  PERFORM core.write_outbox_dest(
    v_tenant, 'queue.publication',
    jsonb_build_object(
      'kind', 'queue.publication', 'dispatchId', p_dispatch_id, 'jobId', v_job,
      'queueName', 'agentdb.work', 'workItemId', p_work_item_id, 'taskId', p_task_id
    )
  );
  v_result := jsonb_build_object(
    'taskId', p_task_id, 'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
    'checkpointId', v_checkpoint.checkpoint_id, 'parentShape', 'task',
    'manifestId', v_context ->> 'manifestId', 'snapshotId', v_context ->> 'snapshotId',
    'contextSha256', v_context ->> 'sha256'
  );
  PERFORM core.finish_idempotency(v_tenant, v_actor, 'tasks.resume', p_idempotency_key, 200, v_result, 'work', p_work_item_id);
  RETURN v_result;
END;
$$;

UPDATE core.component_versions
   SET version = '000061__m4_schema_version',
       recorded_at = now()
 WHERE component = 'schema';
