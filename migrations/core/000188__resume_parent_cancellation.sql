-- SR-07, second change: resume the parked work's exact checkpoint and lineage.
-- A cancellation must also consume a successor before its queue job is bound.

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
  v_case core.cases%ROWTYPE;
  v_run core.runs%ROWTYPE;
  v_prior_work core.work_items%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
  v_checkpoint core.checkpoints%ROWTYPE;
  v_dispatch core.queue_dispatches%ROWTYPE;
  v_latest_checkpoint uuid;
  v_created jsonb;
  v_context jsonb;
  v_result jsonb;
  v_leaf_count integer;
  v_attempt_count integer;
BEGIN
  PERFORM core.require_scope('tenant');
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'tasks.resume', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_task FROM core.tasks
   WHERE tenant_id = v_tenant AND task_id = p_task_id;
  IF v_task.task_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'task');
  END IF;
  PERFORM core.require_case_participant(v_task.case_id);
  v_case := core.lock_case(v_task.case_id);
  -- Task transition locks task then case. Fail fast if it holds the task lock.
  BEGIN
    SELECT * INTO v_task FROM core.tasks
     WHERE tenant_id = v_tenant AND task_id = p_task_id
     FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    PERFORM core.fail_closed('version_conflict', 'task changing');
  END;
  IF v_case.lifecycle NOT IN ('open', 'waiting')
     OR v_task.lifecycle NOT IN ('ready', 'in_progress', 'waiting') THEN
    PERFORM core.fail_closed('invalid_transition', 'terminal task parent');
  END IF;
  PERFORM core.expire_due_waits(v_task.case_id);
  IF EXISTS (
    SELECT 1 FROM core.waits wait_row
     WHERE wait_row.tenant_id = v_tenant
       AND wait_row.case_id = v_task.case_id
       AND wait_row.lifecycle = 'pending'
       AND wait_row.mandatory
       AND (wait_row.task_id IS NULL OR wait_row.task_id = p_task_id)
  ) THEN
    PERFORM core.fail_closed('completion_requirements_unmet', 'mandatory wait pending');
  END IF;
  v_context := core.build_resume_context(v_task.case_id);
  SELECT count(*) INTO v_leaf_count FROM core.work_items work
   WHERE work.tenant_id = v_tenant AND work.task_id = p_task_id
     AND work.lifecycle = 'parked' AND work.pool_id IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM core.work_attempts attempt
        WHERE attempt.tenant_id = work.tenant_id
          AND attempt.work_item_id = work.work_item_id
          AND attempt.lifecycle = 'parked'
     )
     AND NOT EXISTS (
       SELECT 1 FROM core.work_items successor
        WHERE successor.tenant_id = work.tenant_id
          AND successor.supersedes_work_item_id = work.work_item_id
     );
  IF v_leaf_count = 0 THEN
    PERFORM core.fail_closed('validation_failed', 'resumable leaf');
  ELSIF v_leaf_count > 1 THEN
    PERFORM core.fail_closed('ambiguous_route', 'resumable leaf');
  END IF;
  BEGIN
    SELECT work.* INTO v_prior_work FROM core.work_items work
     WHERE work.tenant_id = v_tenant AND work.task_id = p_task_id
       AND work.lifecycle = 'parked' AND work.pool_id IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM core.work_attempts attempt
          WHERE attempt.tenant_id = work.tenant_id
            AND attempt.work_item_id = work.work_item_id
            AND attempt.lifecycle = 'parked'
       )
       AND NOT EXISTS (
         SELECT 1 FROM core.work_items successor
          WHERE successor.tenant_id = work.tenant_id
            AND successor.supersedes_work_item_id = work.work_item_id
       )
     FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    PERFORM core.fail_closed('version_conflict', 'work changing');
  END;
  IF v_prior_work.work_item_id IS NULL
     OR v_prior_work.parent_shape NOT IN ('task', 'run_plus_task')
     OR v_prior_work.case_id IS DISTINCT FROM v_task.case_id
     OR v_prior_work.task_id IS DISTINCT FROM p_task_id THEN
    PERFORM core.fail_closed('validation_failed', 'parked parent shape');
  END IF;
  IF v_prior_work.run_id IS NOT NULL THEN
    -- Run cancellation locks queue dispatches before the run. Never wait on it.
    BEGIN
      SELECT * INTO v_run FROM core.runs
       WHERE tenant_id = v_tenant AND run_id = v_prior_work.run_id
       FOR SHARE NOWAIT;
    EXCEPTION WHEN lock_not_available THEN
      PERFORM core.fail_closed('version_conflict', 'run changing');
    END;
    IF v_run.run_id IS NULL
       OR v_run.lifecycle NOT IN ('accepted', 'queued', 'running', 'waiting') THEN
      PERFORM core.fail_closed('invalid_transition', 'terminal run parent');
    END IF;
  END IF;
  IF v_prior_work.resume_checkpoint_id IS NOT NULL THEN
    SELECT * INTO v_checkpoint FROM core.checkpoints
     WHERE tenant_id = v_tenant
       AND checkpoint_id = v_prior_work.resume_checkpoint_id;
    SELECT * INTO v_attempt FROM core.work_attempts
     WHERE tenant_id = v_tenant
       AND attempt_id = v_checkpoint.attempt_id
       AND work_item_id = v_prior_work.work_item_id
       AND lifecycle = 'parked';
    IF v_prior_work.prior_execution_id IS NULL
       OR v_attempt.attempt_id IS NULL
       OR v_checkpoint.execution_id IS DISTINCT FROM v_prior_work.prior_execution_id THEN
      PERFORM core.fail_closed('validation_failed', 'park checkpoint binding');
    END IF;
  ELSE
    -- Pre-187 rows have no pin. Accept only one parked attempt's latest v2 row.
    SELECT count(*) INTO v_attempt_count FROM core.work_attempts attempt
     WHERE attempt.tenant_id = v_tenant
       AND attempt.work_item_id = v_prior_work.work_item_id
       AND attempt.lifecycle = 'parked';
    IF v_attempt_count IS DISTINCT FROM 1 THEN
      PERFORM core.fail_closed('ambiguous_route', 'legacy parked attempt');
    END IF;
    SELECT * INTO v_attempt FROM core.work_attempts attempt
     WHERE attempt.tenant_id = v_tenant
       AND attempt.work_item_id = v_prior_work.work_item_id
       AND attempt.lifecycle = 'parked';
    SELECT * INTO v_checkpoint FROM core.checkpoints checkpoint
     WHERE checkpoint.tenant_id = v_tenant
       AND checkpoint.attempt_id = v_attempt.attempt_id
     ORDER BY checkpoint.created_at DESC, checkpoint.checkpoint_id DESC
     LIMIT 1;
  END IF;
  IF v_checkpoint.checkpoint_id IS NULL
     OR v_checkpoint.format_version IS DISTINCT FROM 2
     OR v_checkpoint.payload ->> 'format' IS DISTINCT FROM 'agentdb.checkpoint.v2'
     OR v_checkpoint.execution_id IS NULL
     OR v_checkpoint.execution_id IS DISTINCT FROM
        core.latest_attempt_execution_id(v_tenant, v_attempt.attempt_id) THEN
    PERFORM core.fail_closed('validation_failed', 'current checkpoint v2 required');
  END IF;
  SELECT checkpoint_id INTO v_latest_checkpoint FROM core.checkpoints
   WHERE tenant_id = v_tenant AND attempt_id = v_attempt.attempt_id
   ORDER BY created_at DESC, checkpoint_id DESC LIMIT 1;
  IF v_latest_checkpoint IS DISTINCT FROM v_checkpoint.checkpoint_id THEN
    PERFORM core.fail_closed('validation_failed', 'latest checkpoint v2 required');
  END IF;
  PERFORM core.validate_checkpoint_v2_payload(v_checkpoint.payload);
  BEGIN
    SELECT * INTO v_dispatch FROM core.queue_dispatches
     WHERE tenant_id = v_tenant AND dispatch_id = v_attempt.dispatch_id
       AND work_item_id = v_prior_work.work_item_id
     FOR UPDATE NOWAIT;
  EXCEPTION WHEN lock_not_available THEN
    PERFORM core.fail_closed('version_conflict', 'dispatch changing');
  END;
  IF v_dispatch.dispatch_id IS NULL OR v_dispatch.lifecycle <> 'obsolete' THEN
    PERFORM core.fail_closed('validation_failed', 'parked dispatch');
  END IF;
  v_created := core.create_work_with_dispatch(
    v_tenant, p_work_item_id, p_dispatch_id, v_prior_work.parent_shape,
    v_prior_work.run_id, v_prior_work.case_id, v_prior_work.task_id,
    v_prior_work.pool_id, v_prior_work.generation + 1,
    v_prior_work.root_work_item_id, v_prior_work.work_item_id,
    v_dispatch.dispatch_id, v_checkpoint.checkpoint_id,
    v_checkpoint.execution_id,
    jsonb_strip_nulls(jsonb_build_object(
      'taskId', p_task_id, 'runId', v_prior_work.run_id
    )), 'parked'
  );
  PERFORM core.append_work_shape_attributed_event(
    v_tenant, gen_random_uuid(), 'work.resumed',
    jsonb_strip_nulls(jsonb_build_object(
      'workItemId', p_work_item_id, 'dispatchId', p_dispatch_id,
      'checkpointId', v_checkpoint.checkpoint_id,
      'manifestId', v_context ->> 'manifestId',
      'snapshotId', v_context ->> 'snapshotId',
      'rootWorkItemId', v_created ->> 'rootWorkItemId',
      'supersedesWorkItemId', v_prior_work.work_item_id,
      'priorExecutionId', v_checkpoint.execution_id
    )),
    v_prior_work.parent_shape, v_prior_work.run_id,
    v_prior_work.case_id, v_prior_work.task_id,
    NULL, p_idempotency_key, NULL, NULL
  );
  v_result := jsonb_strip_nulls(jsonb_build_object(
    'taskId', p_task_id, 'caseId', v_prior_work.case_id,
    'runId', v_prior_work.run_id, 'workItemId', p_work_item_id,
    'dispatchId', p_dispatch_id, 'checkpointId', v_checkpoint.checkpoint_id,
    'priorExecutionId', v_checkpoint.execution_id,
    'parentShape', v_prior_work.parent_shape,
    'rootWorkItemId', v_created ->> 'rootWorkItemId',
    'supersedesWorkItemId', v_prior_work.work_item_id,
    'manifestId', v_context ->> 'manifestId',
    'snapshotId', v_context ->> 'snapshotId',
    'contextSha256', v_context ->> 'sha256'
  ));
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

CREATE OR REPLACE FUNCTION core.queue_run_cancel_jobs(p_run uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_dispatch core.queue_dispatches%ROWTYPE;
  v_job record; v_jobs jsonb := '[]'::jsonb; v_run_lifecycle text;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run, 'run.cancel');
  -- Serialize before collecting jobs, including a successor committed by resume.
  -- Dispatch and job locks below are nonblocking to avoid the worker's
  -- dispatch -> work -> run lock order.
  SELECT lifecycle INTO v_run_lifecycle FROM core.runs
   WHERE tenant_id=v_tenant AND run_id=p_run FOR UPDATE;
  FOR v_dispatch IN SELECT d.* FROM core.queue_dispatches d
    JOIN core.work_items w ON w.tenant_id=d.tenant_id AND w.work_item_id=d.work_item_id
    WHERE d.tenant_id=v_tenant AND w.run_id=p_run
      AND d.lifecycle IN ('pending','published')
    ORDER BY d.dispatch_id FOR UPDATE OF d NOWAIT
  LOOP
    IF v_dispatch.pgboss_job_id IS NULL THEN CONTINUE; END IF;
    SELECT * INTO v_job FROM pgboss.job WHERE name=v_dispatch.queue_name
      AND id=v_dispatch.pgboss_job_id FOR UPDATE NOWAIT;
    IF v_job.id IS NULL OR v_job.state NOT IN ('created','active','retry') THEN
      PERFORM core.fail_closed('invalid_transition','queue cancellation target');
    END IF;
    v_jobs := v_jobs || jsonb_build_array(jsonb_build_object(
      'queueName',v_dispatch.queue_name,'jobId',v_dispatch.pgboss_job_id));
  END LOOP;
  RETURN v_jobs;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','queue changing');
END; $$;
ALTER FUNCTION core.queue_run_cancel_jobs(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_run_cancel_jobs(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_run_cancel_jobs(uuid) TO agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.queue_finalize_run_cancel(p_run uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_dispatch core.queue_dispatches%ROWTYPE;
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant');
  v_tenant := core.require_run_permission(p_run,'run.cancel');
  IF NOT EXISTS (SELECT 1 FROM core.runs WHERE tenant_id=v_tenant
    AND run_id=p_run AND lifecycle='cancelled') THEN
    PERFORM core.fail_closed('invalid_transition','run not cancelled');
  END IF;
  FOR v_dispatch IN SELECT d.* FROM core.queue_dispatches d
    JOIN core.work_items w ON w.tenant_id=d.tenant_id AND w.work_item_id=d.work_item_id
    WHERE d.tenant_id=v_tenant AND w.run_id=p_run
      AND d.lifecycle IN ('pending','published')
    ORDER BY d.dispatch_id FOR UPDATE OF d
  LOOP
    IF v_dispatch.pgboss_job_id IS NOT NULL AND NOT EXISTS(
      SELECT 1 FROM pgboss.job WHERE name=v_dispatch.queue_name
        AND id=v_dispatch.pgboss_job_id AND state='cancelled'
    ) THEN
      PERFORM core.fail_closed('stale_attempt','queue not cancelled');
    END IF;
    UPDATE core.queue_dispatches SET lifecycle='settled'
     WHERE tenant_id=v_tenant AND dispatch_id=v_dispatch.dispatch_id;
  END LOOP;
  UPDATE core.work_attempts attempt
     SET lifecycle='superseded',version=attempt.version+1,updated_at=core.now()
    FROM core.work_items work
   WHERE attempt.tenant_id=v_tenant AND work.tenant_id=v_tenant
     AND work.run_id=p_run AND work.work_item_id=attempt.work_item_id
     AND attempt.lifecycle='active';
  UPDATE core.executions execution
     SET lifecycle='interrupted',version=execution.version+1,updated_at=core.now()
    FROM core.work_items work
   WHERE execution.tenant_id=v_tenant AND work.tenant_id=v_tenant
     AND work.run_id=p_run AND work.work_item_id=execution.work_item_id
     AND execution.lifecycle='running';
  UPDATE core.work_items work
     SET lifecycle='settled',settlement_kind='cancelled',
         current_attempt_id=NULL,version=work.version+1,updated_at=core.now()
   WHERE work.tenant_id=v_tenant AND work.run_id=p_run
     AND work.lifecycle IN ('ready','queued','claimed','parked');
END; $$;
ALTER FUNCTION core.queue_finalize_run_cancel(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finalize_run_cancel(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finalize_run_cancel(uuid) TO agentdb_queue_api;

-- The claim mutation calls this before inserting an attempt. A terminal parent
-- cannot be revived by a queued dispatch left from another command path.
ALTER FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) RENAME TO claim_assemble_before_parent_guard;
REVOKE ALL ON FUNCTION core.claim_assemble_before_parent_guard(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.claim_assemble_resource(
  p_tenant uuid,p_work core.work_items,p_dispatch core.queue_dispatches,
  p_attempt_id uuid,p_generation integer,p_token_hex text,p_lease timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF p_work.run_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM core.runs WHERE tenant_id=p_tenant AND run_id=p_work.run_id
      AND lifecycle IN ('accepted','queued','running','waiting')
  ) THEN
    PERFORM core.fail_closed('invalid_transition','terminal run parent');
  END IF;
  IF p_work.case_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM core.cases WHERE tenant_id=p_tenant AND case_id=p_work.case_id
      AND lifecycle IN ('open','waiting')
  ) THEN
    PERFORM core.fail_closed('invalid_transition','terminal case parent');
  END IF;
  IF p_work.task_id IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM core.tasks WHERE tenant_id=p_tenant AND task_id=p_work.task_id
      AND lifecycle IN ('ready','in_progress','waiting')
  ) THEN
    PERFORM core.fail_closed('invalid_transition','terminal task parent');
  END IF;
  RETURN core.claim_assemble_before_parent_guard(
    p_tenant,p_work,p_dispatch,p_attempt_id,p_generation,p_token_hex,p_lease
  );
END; $$;
ALTER FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_assemble_resource(
  uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) FROM PUBLIC;

-- A paused processing outcome may pin the same current v2 checkpoint as park.
-- Keep the pin through an action wake-up, while retries and review requeues
-- continue with a fresh execution as before.
CREATE OR REPLACE FUNCTION core.cmd_settle_processing_attempt(
  p jsonb, p_key text, p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_checkpoint core.checkpoints%ROWTYPE;
  v_result jsonb;
  v_actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('worker');
  v_result := core.claim_idempotency(NULL,v_actor,'processing.outcome',p_key,p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  v_attempt := core.require_current_attempt(
    (p->>'attemptId')::uuid,(p->>'generation')::integer
  );
  IF p->>'resultArtifactId' IS NULL THEN
    PERFORM core.fail_closed('validation_failed','processing evidence required');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.events event
     WHERE event.tenant_id=v_attempt.tenant_id
       AND event.type_key='execution.evidence'
       AND event.payload->>'attemptId'=v_attempt.attempt_id::text
       AND event.payload->>'artifactId'=p->>'resultArtifactId'
  ) THEN
    PERFORM core.fail_closed('not_found','attempt result evidence');
  END IF;
  IF p->>'checkpointId' IS NOT NULL THEN
    IF p->>'outcome' IS DISTINCT FROM 'paused' THEN
      PERFORM core.fail_closed('validation_failed','checkpoint requires paused outcome');
    END IF;
    v_checkpoint := core.require_park_checkpoint(
      v_attempt.attempt_id,(p->>'generation')::integer,(p->>'checkpointId')::uuid
    );
    UPDATE core.work_items work
       SET resume_checkpoint_id=v_checkpoint.checkpoint_id,
           prior_execution_id=v_checkpoint.execution_id,
           version=work.version+1,updated_at=core.now()
     WHERE work.tenant_id=v_attempt.tenant_id
       AND work.work_item_id=v_attempt.work_item_id
       AND work.current_attempt_id=v_attempt.attempt_id
       AND work.lifecycle='claimed';
    IF NOT FOUND THEN
      PERFORM core.fail_closed('stale_attempt','processing checkpoint binding');
    END IF;
  ELSIF p->>'outcome'='paused' THEN
    -- A resumed worker may pause again using the legacy request shape. Never
    -- carry its previous attempt's checkpoint into another replacement claim.
    UPDATE core.work_items work
       SET resume_checkpoint_id=NULL,prior_execution_id=NULL,
           version=work.version+1,updated_at=core.now()
     WHERE work.tenant_id=v_attempt.tenant_id
       AND work.work_item_id=v_attempt.work_item_id
       AND work.current_attempt_id=v_attempt.attempt_id
       AND (work.resume_checkpoint_id IS NOT NULL OR work.prior_execution_id IS NOT NULL);
  END IF;
  v_result := core.processing_apply_outcome(
    v_attempt,p->>'outcome',p->>'reasonCode',
    (p->>'resultArtifactId')::uuid,false,(p->>'awaitedActionId')::uuid
  );
  PERFORM core.finish_idempotency(
    NULL,v_actor,'processing.outcome',p_key,200,v_result,'attempt',v_attempt.attempt_id
  );
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_settle_processing_attempt(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_settle_processing_attempt(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_settle_processing_attempt(jsonb,text,bytea) TO agentdb_api;

CREATE OR REPLACE FUNCTION core.processing_schedule(
  p core.processing_items,p_due timestamptz
) RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_new uuid := gen_random_uuid(); v_old core.queue_dispatches%ROWTYPE;
BEGIN
  SELECT * INTO v_old FROM core.queue_dispatches
   WHERE tenant_id=p.tenant_id AND dispatch_id=p.dispatch_id FOR UPDATE;
  UPDATE core.queue_dispatches SET lifecycle='obsolete'
   WHERE tenant_id=p.tenant_id AND dispatch_id=p.dispatch_id;
  UPDATE core.work_items work
     SET lifecycle='queued',settlement_kind=NULL,current_attempt_id=NULL,
         generation=work.generation+1,
         resume_checkpoint_id=CASE WHEN p.state='paused'
           THEN work.resume_checkpoint_id ELSE NULL END,
         prior_execution_id=CASE WHEN p.state='paused'
           THEN work.prior_execution_id ELSE NULL END,
         version=work.version+1,updated_at=core.now()
   WHERE work.tenant_id=p.tenant_id AND work.work_item_id=p.work_item_id;
  UPDATE core.runs SET lifecycle='queued',version=version+1,updated_at=core.now()
   WHERE tenant_id=p.tenant_id AND run_id=p.run_id;
  INSERT INTO core.queue_dispatches(
    tenant_id,dispatch_id,work_item_id,queue_name,job_id,generation,lifecycle,
    supersedes_dispatch_id,eligible_at
  ) VALUES (
    p.tenant_id,v_new,p.work_item_id,v_old.queue_name,core.queue_job_id(v_new),
    v_old.generation+1,'pending',p.dispatch_id,p_due
  );
  PERFORM core.write_outbox_dest(
    p.tenant_id,'queue.publication',jsonb_build_object(
      'kind','queue.publication','dispatchId',v_new,'jobId',core.queue_job_id(v_new),
      'queueName',v_old.queue_name,'workItemId',p.work_item_id
    )
  );
  RETURN v_new;
END; $$;
ALTER FUNCTION core.processing_schedule(core.processing_items,timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_schedule(core.processing_items,timestamptz)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;

UPDATE core.component_versions
   SET version='000188__resume_parent_cancellation',recorded_at=clock_timestamp()
 WHERE component='schema';
UPDATE core.component_versions
   SET version='d78c2e0c47549abc15a95265e3d525ee69a5aa29e3a6fdb86d9072b3938ae506',
       recorded_at=clock_timestamp()
 WHERE component='openapi';
UPDATE core.component_versions
   SET version='1/0.1.7',recorded_at=clock_timestamp()
 WHERE component='sdk';
CREATE OR REPLACE FUNCTION core.claim_release_compatibility()
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_build_object(
    'productVersion','0.1.0','apiVersion','0.1.0',
    'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
    'queueSurface','12.27.0/37','sdkSurface','1/0.1.7',
    'claimPayloadVersion',1
  );
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
