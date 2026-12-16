-- Close superseded retained work whose old attempt has already lost queue authority.
-- The original closure remains strict. This separate host command also fences only
-- attempts backed by an existing, non-active pg-boss delivery. Every change rolls
-- back if the original closure refuses the twin, decisions, actions, or locks.
INSERT INTO core.event_types(type_key,display_name)
VALUES('processing.inactive_attempts_fenced','Inactive processing attempts fenced')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('processing.inactive_attempts_fenced',1,
  '{"version":1,"typeKey":"processing.inactive_attempts_fenced"}'::jsonb)
ON CONFLICT DO NOTHING;

CREATE FUNCTION core.cmd_close_superseded_inactive_processing(
  p_tenant uuid,p_processing uuid,p_superseding uuid,p_installation uuid,p_reason text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v core.processing_items; v_work core.work_items; v_attempt core.work_attempts;
  v_dispatch core.queue_dispatches; v_job record; v_fenced jsonb:='[]'::jsonb;
  v_result jsonb;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.adopt_system_context();
  SELECT * INTO v FROM core.processing_items
   WHERE tenant_id=p_tenant AND processing_id=p_processing FOR UPDATE;
  IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id FOR UPDATE;
  FOR v_attempt IN SELECT * FROM core.work_attempts
   WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id AND lifecycle='active'
   ORDER BY attempt_id FOR UPDATE
  LOOP
    SELECT * INTO v_dispatch FROM core.queue_dispatches
     WHERE tenant_id=v.tenant_id AND dispatch_id=v_attempt.dispatch_id FOR UPDATE;
    IF v_dispatch.work_item_id IS DISTINCT FROM v.work_item_id
      OR v_attempt.pgboss_job_id IS NULL
      OR v_attempt.pgboss_job_id IS DISTINCT FROM v_dispatch.pgboss_job_id
      OR v_attempt.pgboss_retry_count IS NULL THEN
      PERFORM core.fail_closed('invalid_transition','bound queue attempt required'); END IF;
    SELECT id,state,retry_count INTO v_job FROM pgboss.job
     WHERE name=v_dispatch.queue_name AND id=v_attempt.pgboss_job_id FOR UPDATE;
    IF v_job.id IS NULL OR v_job.state NOT IN ('retry','failed','cancelled','completed')
      OR v_job.retry_count IS DISTINCT FROM v_attempt.pgboss_retry_count THEN
      PERFORM core.fail_closed('invalid_transition','inactive exact queue delivery required'); END IF;
    v_fenced:=v_fenced||jsonb_build_array(jsonb_build_object(
      'attemptId',v_attempt.attempt_id,'generation',v_attempt.generation,
      'previousLifecycle',v_attempt.lifecycle,'previousVersion',v_attempt.version,
      'dispatchId',v_attempt.dispatch_id,'jobId',v_job.id,
      'queueState',v_job.state,'retryCount',v_job.retry_count));
    UPDATE core.work_attempts SET lifecycle='expired',version=version+1,updated_at=core.now()
     WHERE tenant_id=v.tenant_id AND attempt_id=v_attempt.attempt_id;
  END LOOP;
  -- This validates retention, exact completed content, decisions and all action locks.
  -- A refusal aborts this entire statement, including the attempt updates above.
  v_result:=core.cmd_close_superseded_processing(
    p_tenant,p_processing,p_superseding,p_installation,p_reason);
  IF jsonb_array_length(v_fenced)>0 THEN
    PERFORM core.append_work_shape_attributed_event(v.tenant_id,gen_random_uuid(),
      'processing.inactive_attempts_fenced',jsonb_build_object(
        'processingId',v.processing_id,'supersedingProcessingId',p_superseding,
        'installationId',p_installation,'attempts',v_fenced,'reason',p_reason),
      v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
  END IF;
  RETURN v_result||jsonb_build_object('fencedAttempts',v_fenced);
END; $$;
ALTER FUNCTION core.cmd_close_superseded_inactive_processing(uuid,uuid,uuid,uuid,text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_close_superseded_inactive_processing(uuid,uuid,uuid,uuid,text)
  FROM PUBLIC,agentdb_api,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.cmd_close_superseded_inactive_processing(uuid,uuid,uuid,uuid,text)
  TO agentdb_coordinator;
