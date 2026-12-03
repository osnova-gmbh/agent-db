-- An operator may explicitly resume a failed managed invoice from its already
-- committed model result. Ordinary review requeues still start afresh.
CREATE OR REPLACE FUNCTION core.cmd_requeue_processing_item(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  v core.processing_items;
  v_previous core.processing_items;
  v_work core.work_items;
  v_checkpoint core.checkpoints;
  v_result jsonb;
  v_new uuid;
  v_response uuid;
  v_resume boolean;
  v_tenant uuid := core.current_tenant_id();
  v_actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  v_result := core.claim_idempotency(v_tenant,v_actor,'processing.requeue',p_key,p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  SELECT * INTO v FROM core.processing_items
   WHERE tenant_id=v_tenant AND processing_id=(p->>'processingId')::uuid FOR UPDATE;
  IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
  PERFORM core.require_run_permission(v.run_id,'run.cancel');
  v_previous := v;
  IF v.version IS DISTINCT FROM (p->>'expectedVersion')::integer THEN
    PERFORM core.fail_closed('version_conflict','processing version');
  END IF;
  IF v.state NOT IN ('review_required','paused') THEN
    PERFORM core.fail_closed('invalid_transition','processing requeue');
  END IF;
  IF EXISTS(SELECT 1 FROM core.human_decision_requests request
    WHERE request.tenant_id=v_tenant AND request.processing_id=v.processing_id
      AND request.state<>'continued') THEN
    PERFORM core.fail_closed('invalid_transition','managed decision requeue');
  END IF;
  IF p->>'reasonCode' IS NULL OR length(p->>'reasonCode') NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed','reason code');
  END IF;
  v_resume := p->>'reasonCode'='resume_committed_model';
  IF v_resume THEN
    IF v.state IS DISTINCT FROM 'review_required'
       OR v.reason_code IS DISTINCT FROM 'execution_failed' THEN
      PERFORM core.fail_closed('invalid_transition','committed model recovery state');
    END IF;
    SELECT * INTO v_work FROM core.work_items
     WHERE tenant_id=v_tenant AND work_item_id=v.work_item_id FOR UPDATE;
    IF v_work.resume_checkpoint_id IS NULL OR v_work.prior_execution_id IS NULL THEN
      PERFORM core.fail_closed('validation_failed','committed model checkpoint required');
    END IF;
    SELECT * INTO v_checkpoint FROM core.checkpoints
     WHERE tenant_id=v_tenant AND checkpoint_id=v_work.resume_checkpoint_id
       AND execution_id=v_work.prior_execution_id AND format_version=2;
    IF v_checkpoint.checkpoint_id IS NULL
       OR v_checkpoint.payload->>'format' IS DISTINCT FROM 'agentdb.checkpoint.v2'
       OR v_checkpoint.payload #>> '{runtime,execution_id}' IS DISTINCT FROM v_work.prior_execution_id::text
       OR v_checkpoint.payload #>> '{runtime,original_work_id}' IS DISTINCT FROM v_work.root_work_item_id::text
       OR NOT EXISTS (
         SELECT 1 FROM core.work_attempts attempt
          JOIN core.executions execution
            ON execution.tenant_id=attempt.tenant_id
           AND execution.attempt_id=attempt.attempt_id
          WHERE attempt.tenant_id=v_tenant
            AND attempt.work_item_id=v_work.work_item_id
            AND attempt.attempt_id=v_checkpoint.attempt_id
            AND execution.execution_id=v_checkpoint.execution_id
       ) THEN
      PERFORM core.fail_closed('validation_failed','committed model checkpoint binding');
    END IF;
    PERFORM core.validate_checkpoint_v2_payload(v_checkpoint.payload);
    IF v_checkpoint.payload #>> '{runtime,model_slots,invoice/interpret/v1/turn/0,phase}' IS DISTINCT FROM 'completed'
       OR COALESCE(v_checkpoint.payload #>> '{runtime,model_slots,invoice/interpret/v1/turn/0,response,id}','')
          !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
      PERFORM core.fail_closed('validation_failed','committed model response required');
    END IF;
    v_response := (v_checkpoint.payload #>> '{runtime,model_slots,invoice/interpret/v1/turn/0,response,id}')::uuid;
    IF core.worker_recovery_artifact_allowed(v_tenant,v_work,v_response) IS DISTINCT FROM TRUE THEN
      PERFORM core.fail_closed('validation_failed','committed model artifact binding');
    END IF;
    IF EXISTS (
      SELECT 1 FROM core.actions action
       JOIN core.executions execution
         ON execution.tenant_id=action.tenant_id
        AND execution.execution_id=action.execution_id
       WHERE execution.tenant_id=v_tenant
         AND execution.work_item_id=v_work.work_item_id
    ) THEN
      PERFORM core.fail_closed('invalid_transition','financial action requires reconciliation');
    END IF;
  END IF;
  v_new := core.processing_schedule(v,core.now());
  IF v_resume THEN
    -- processing_schedule intentionally clears review pins. Restore only the
    -- checkpoint that passed the same artifact-lineage guard as worker reads.
    UPDATE core.work_items
       SET resume_checkpoint_id=v_checkpoint.checkpoint_id,
           prior_execution_id=v_checkpoint.execution_id,
           version=version+1,updated_at=core.now()
     WHERE tenant_id=v_tenant AND work_item_id=v.work_item_id;
  END IF;
  UPDATE core.processing_items
     SET state='queued',attempts=CASE WHEN v.state='paused' THEN attempts ELSE 0 END,
         retry_at=NULL,dispatch_id=v_new,awaited_action_id=NULL,
         reason_code=p->>'reasonCode',version=version+1
   WHERE tenant_id=v_tenant AND processing_id=v.processing_id RETURNING * INTO v;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v_tenant AND work_item_id=v.work_item_id;
  PERFORM core.append_work_shape_attributed_event(v_tenant,gen_random_uuid(),'processing.requeued',
    jsonb_build_object('actorPrincipalId',v_actor,
      'previous',core.processing_item_json(v_previous),
      'current',core.processing_item_json(v)) ||
      CASE WHEN v_resume THEN jsonb_build_object('resumeCheckpointId',v_checkpoint.checkpoint_id)
        ELSE '{}'::jsonb END,
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
  v_result := core.processing_item_json(v);
  PERFORM core.finish_idempotency(v_tenant,v_actor,'processing.requeue',p_key,202,v_result,'processing',v.processing_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) TO agentdb_api;

-- This SQL-only change does not alter the published worker wire schema or API contract.
