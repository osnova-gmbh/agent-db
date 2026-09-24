-- A pg-boss terminal failure is the sole authority for exhausting a managed
-- delivery. The core projection is idempotent and never creates a retry job.
CREATE FUNCTION core.queue_emit_dead_work(p_attempt uuid,p_expired boolean,p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_work core.work_items%ROWTYPE;
  v_dispatch core.queue_dispatches%ROWTYPE; v_job record; v_count integer;
  v_cause uuid; v_dead uuid:=gen_random_uuid(); v_hash text;
  v_execution_id uuid;
BEGIN
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id=p_attempt FOR UPDATE;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_attempt.tenant_id
    AND work_item_id=v_attempt.work_item_id FOR UPDATE;
  IF v_work.work_item_id IS NULL OR v_work.lifecycle<>'dead' THEN
    PERFORM core.fail_closed('invalid_transition','dead work projection'); END IF;
  IF EXISTS(SELECT 1 FROM core.events WHERE tenant_id=v_work.tenant_id
    AND type_key='work.dead' AND payload->>'workItemId'=v_work.work_item_id::text) THEN
    RETURN; END IF;
  SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE tenant_id=v_attempt.tenant_id
    AND dispatch_id=v_attempt.dispatch_id;
  SELECT retry_count INTO v_job FROM pgboss.job WHERE id=v_attempt.pgboss_job_id
    AND name=v_dispatch.queue_name;
  v_count:=v_dispatch.pgboss_attempt_base+v_job.retry_count+1;
  IF p_expired THEN
    v_cause:=gen_random_uuid();
    PERFORM core.append_work_shape_attributed_event(v_work.tenant_id,v_cause,'attempt.expired',
      jsonb_build_object('workItemId',v_work.work_item_id,
        'rootWorkItemId',v_work.root_work_item_id,'attemptId',p_attempt,
        'dispatchId',v_dispatch.dispatch_id,'generation',v_attempt.generation,
        'expirationCount',v_count,'retryPolicyVersion',1,'exhausted',true),
      v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,
      'worker:attempt.expired:'||p_attempt::text||':'||v_attempt.generation::text,NULL);
  END IF;
  PERFORM core.append_work_shape_attributed_event(v_work.tenant_id,v_dead,'work.dead',
    jsonb_build_object('workItemId',v_work.work_item_id,
      'rootWorkItemId',v_work.root_work_item_id,'attemptId',p_attempt,
      'dispatchId',v_dispatch.dispatch_id,'expirationCount',v_count,
      'retryPolicyVersion',1,'recoverability','requires_operator',
      'reasonCode',p_reason),
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,
    'work:dead:'||v_work.work_item_id::text,v_cause);
  IF v_work.run_id IS NOT NULL AND EXISTS(
    SELECT 1 FROM core.runs WHERE tenant_id=v_work.tenant_id AND run_id=v_work.run_id
      AND lifecycle='failed') THEN
    v_execution_id:=core.latest_attempt_execution_id(v_work.tenant_id,p_attempt);
    PERFORM core.append_work_shape_attributed_event(v_work.tenant_id,gen_random_uuid(),
      'run.failed',jsonb_strip_nulls(jsonb_build_object('runId',v_work.run_id,
        'workItemId',v_work.work_item_id,'attemptId',p_attempt,
        'executionId',v_execution_id)),v_work.parent_shape,v_work.run_id,
      v_work.case_id,v_work.task_id,v_execution_id,NULL,
      'run:failed:queue:'||v_work.work_item_id::text,v_dead);
  END IF;
  v_hash:=encode(sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object(
    'rootWorkItemId',v_work.root_work_item_id,'expirationCount',v_count,
    'retryPolicyVersion',1,'recoverability','requires_operator')),'UTF8')),'hex');
  PERFORM core.record_normalized_signal(v_work.tenant_id,gen_random_uuid(),
    'work:exhausted:'||v_work.root_work_item_id::text||':policy:1',
    'work.exhausted',1,'high','requires_operator',
    jsonb_build_array(jsonb_build_object('objectId',v_work.work_item_id,'roleName','affected')),
    jsonb_strip_nulls(jsonb_build_object('caseId',v_work.case_id,
      'taskId',v_work.task_id,'attemptId',p_attempt)),
    jsonb_build_object('eventId',v_dead),'WORK_RETRY_BUDGET_EXHAUSTED',
    jsonb_build_object('rootWorkItemId',v_work.root_work_item_id,
      'expirationCount',v_count,'retryPolicyVersion',1),
    jsonb_build_object('sourceInputHash',v_hash,
      'normalizerKey','agentdb.work.exhaustion','normalizerVersion',1,
      'normalizerDigest',repeat('0',64),'configurationDigest',repeat('0',64),
      'outputHash',v_hash),
    'internal',jsonb_build_object('registryVersion',1,'profileVersion',1),
    clock_timestamp());
  IF v_work.case_id IS NOT NULL THEN
    INSERT INTO core.attention_items(tenant_id,attention_id,case_id,reason,lifecycle)
      VALUES(v_work.tenant_id,v_work.work_item_id,v_work.case_id,
        'Dead work requires authorized redrive: '||v_work.work_item_id::text,'open')
      ON CONFLICT(tenant_id,attention_id) DO NOTHING;
    IF FOUND THEN
      PERFORM core.append_case_attributed_event(v_work.tenant_id,gen_random_uuid(),
        'attention.requested',jsonb_build_object('attentionId',v_work.work_item_id,
          'workItemId',v_work.work_item_id,'reasonCode','dead_work'),
        v_work.case_id,NULL,'work:dead:attention:'||v_work.work_item_id::text,v_dead);
    END IF;
  END IF;
  IF v_work.task_id IS NOT NULL THEN
    PERFORM core.evaluate_task_settlement_v1(v_work.tenant_id,v_work.task_id,
      v_work.work_item_id,v_dead);
  END IF;
END; $$;
ALTER FUNCTION core.queue_emit_dead_work(uuid,boolean,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_emit_dead_work(uuid,boolean,text)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;

-- The old freeze wrapper is private; the public name now also emits the
-- terminal business projection in the same transaction as pg-boss fail.
ALTER FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid)
  RENAME TO queue_fail_attempt_before_terminal_projection;
REVOKE ALL ON FUNCTION core.queue_fail_attempt_before_terminal_projection(uuid,integer,text,text,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_fail_attempt(p_attempt uuid,p_generation integer,p_token text,
  p_reason text,p_artifact uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb;
BEGIN
  v_result:=core.queue_fail_attempt_before_terminal_projection(
    p_attempt,p_generation,p_token,p_reason,p_artifact);
  IF v_result->>'outcome'='review_required' THEN
    PERFORM core.queue_emit_dead_work(p_attempt,false,p_reason);
  END IF;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid)
  TO agentdb_queue_api;

-- The coordinator invokes this only from a fetched maintenance delivery.
-- It checks pg-boss's terminal state under lock, not a core lease clock.
CREATE FUNCTION core.queue_project_failed_jobs(p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_row record; v_job record; v_work core.work_items%ROWTYPE;
  v_projected jsonb:='[]'::jsonb;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.queue_require_recovery_active();
  PERFORM core.adopt_system_context();
  FOR v_row IN SELECT d.tenant_id,d.dispatch_id,d.work_item_id,d.pgboss_job_id,
      d.queue_name,
      a.attempt_id,a.pgboss_retry_count,j.retry_count,j.state
    FROM core.queue_dispatches d JOIN pgboss.job j
      ON j.id=d.pgboss_job_id AND j.name=d.queue_name
    JOIN core.work_attempts a ON a.tenant_id=d.tenant_id
      AND a.dispatch_id=d.dispatch_id AND a.pgboss_job_id=j.id
    JOIN core.work_items w ON w.tenant_id=a.tenant_id
      AND w.work_item_id=a.work_item_id
    WHERE j.state='failed' AND a.lifecycle='active'
      AND a.pgboss_retry_count=j.retry_count
      AND w.current_attempt_id=a.attempt_id AND w.lifecycle='claimed'
    ORDER BY d.created_at,d.dispatch_id
    LIMIT LEAST(GREATEST(COALESCE(p_limit,20),1),100)
    FOR UPDATE OF a SKIP LOCKED
  LOOP
    -- Follow the worker's attempt -> pg-boss job lock order. The candidate
    -- read is rechecked after locking the actual queue row.
    SELECT state,retry_count INTO v_job FROM pgboss.job
      WHERE id=v_row.pgboss_job_id AND name=v_row.queue_name FOR UPDATE;
    IF v_job.state IS DISTINCT FROM 'failed' OR
      v_row.pgboss_retry_count IS DISTINCT FROM v_job.retry_count THEN
      CONTINUE; END IF;
    SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_row.tenant_id
      AND work_item_id=v_row.work_item_id FOR UPDATE;
    IF v_work.current_attempt_id IS DISTINCT FROM v_row.attempt_id
      OR v_work.lifecycle<>'claimed' THEN CONTINUE; END IF;
    UPDATE core.work_attempts SET lifecycle='expired',version=version+1,updated_at=core.now()
      WHERE tenant_id=v_row.tenant_id AND attempt_id=v_row.attempt_id AND lifecycle='active';
    UPDATE core.executions SET lifecycle='interrupted',version=version+1,updated_at=core.now()
      WHERE tenant_id=v_row.tenant_id AND attempt_id=v_row.attempt_id
        AND lifecycle='running';
    UPDATE core.work_items SET lifecycle='dead',current_attempt_id=NULL,
      version=version+1,updated_at=core.now()
      WHERE tenant_id=v_row.tenant_id AND work_item_id=v_row.work_item_id;
    UPDATE core.queue_dispatches SET lifecycle='settled'
      WHERE tenant_id=v_row.tenant_id AND dispatch_id=v_row.dispatch_id;
    UPDATE core.processing_items SET state='review_required',retry_at=NULL,
      reason_code='queue_retry_budget_exhausted',version=version+1
      WHERE tenant_id=v_row.tenant_id AND work_item_id=v_row.work_item_id
        AND state IN ('processing','retry','queued');
    UPDATE core.runs SET lifecycle='failed',version=version+1,updated_at=core.now()
      WHERE tenant_id=v_row.tenant_id AND run_id=v_work.run_id
        AND lifecycle NOT IN ('failed','succeeded','cancelled');
    PERFORM core.queue_emit_dead_work(v_row.attempt_id,true,'queue_retry_budget_exhausted');
    v_projected:=v_projected||jsonb_build_array(jsonb_build_object(
      'attemptId',v_row.attempt_id,'workItemId',v_row.work_item_id));
  END LOOP;
  RETURN v_projected;
END; $$;
ALTER FUNCTION core.queue_project_failed_jobs(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_project_failed_jobs(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_project_failed_jobs(integer) TO agentdb_coordinator;

-- Parking requires a live fetched delivery and a v2 checkpoint. If no wait
-- remains, create a new bound successor in this same queue transaction.
CREATE FUNCTION core.queue_park_attempt(p_attempt uuid,p_generation integer,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_dispatch core.queue_dispatches%ROWTYPE;
  v_result jsonb; v_new uuid; v_job text; v_delivery record;
  v_processing_exists boolean; v_updated integer;
BEGIN
  PERFORM core.queue_delivery_target(p_attempt,core.current_principal_id(),p_token);
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id=p_attempt FOR UPDATE;
  IF v_attempt.lifecycle<>'active' OR v_attempt.generation IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt','queue park'); END IF;
  v_result:=core.unmanaged_park_attempt(p_attempt,p_generation);
  SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE tenant_id=v_attempt.tenant_id
    AND dispatch_id=v_attempt.dispatch_id FOR UPDATE;
  SELECT retry_count,retry_limit INTO v_delivery FROM pgboss.job
    WHERE id=v_attempt.pgboss_job_id AND name=v_dispatch.queue_name FOR UPDATE;
  UPDATE core.queue_dispatches SET lifecycle='obsolete'
    WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=v_dispatch.dispatch_id;
  IF (v_result->>'waiting')::boolean THEN
    IF EXISTS(SELECT 1 FROM core.processing_items WHERE tenant_id=v_attempt.tenant_id
      AND work_item_id=v_attempt.work_item_id) THEN
      PERFORM core.fail_closed('invalid_transition','processing wait requires outcome');
    END IF;
    RETURN v_result;
  END IF;
  IF v_dispatch.pgboss_attempt_base+v_delivery.retry_count+1 >=
      v_dispatch.pgboss_attempt_base+v_delivery.retry_limit+1 THEN
    PERFORM core.fail_closed('invalid_transition','park attempt budget exhausted'); END IF;
  v_new:=gen_random_uuid(); v_job:=core.queue_job_id(v_new);
  INSERT INTO core.queue_dispatches(tenant_id,dispatch_id,work_item_id,queue_name,
    job_id,generation,lifecycle,supersedes_dispatch_id,eligible_at,
    cutover_attempts_consumed,cutover_max_attempts)
    VALUES(v_dispatch.tenant_id,v_new,v_dispatch.work_item_id,v_dispatch.queue_name,
      v_job,v_dispatch.generation+1,'pending',v_dispatch.dispatch_id,core.now(),
      v_dispatch.pgboss_attempt_base+v_delivery.retry_count+1,
      v_dispatch.pgboss_attempt_base+v_delivery.retry_limit+1);
  SELECT EXISTS(SELECT 1 FROM core.processing_items WHERE tenant_id=v_dispatch.tenant_id
    AND work_item_id=v_dispatch.work_item_id) INTO v_processing_exists;
  UPDATE core.processing_items SET dispatch_id=v_new,state='retry',retry_at=NULL,
    attempts=GREATEST(attempts,
      v_dispatch.pgboss_attempt_base+v_delivery.retry_count+1),version=version+1
    WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=v_dispatch.dispatch_id
      AND work_item_id=v_dispatch.work_item_id AND state='processing';
  GET DIAGNOSTICS v_updated=ROW_COUNT;
  IF v_processing_exists AND v_updated<>1 THEN
    PERFORM core.fail_closed('invalid_transition','processing park state'); END IF;
  PERFORM core.write_outbox_dest(v_dispatch.tenant_id,'queue.publication',
    jsonb_build_object('kind','queue.publication','dispatchId',v_new,'jobId',v_job,
      'queueName',v_dispatch.queue_name,'workItemId',v_dispatch.work_item_id));
  RETURN v_result||jsonb_build_object('successorDispatchId',v_new);
END; $$;
ALTER FUNCTION core.queue_park_attempt(uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_park_attempt(uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_park_attempt(uuid,integer,text) TO agentdb_queue_api;

UPDATE core.component_versions SET version='000144__queue_terminal_projection',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions
  SET version='49158216f616a6737aaa2d514987a2968000fa3500e4e942f15a79941cf4168c',
    recorded_at=clock_timestamp() WHERE component='openapi';
