-- Only a fetched, locked job may choose the exact action and mint a provider
-- attempt. SQL-only coordinator polling has no target and returns no work.
CREATE FUNCTION core.queue_claim_action_delivery(
  p_tenant uuid,p_action uuid,p_kind text,p_version bigint,p_job uuid,p_retry integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target core.action_queue_jobs%ROWTYPE; v_action core.actions%ROWTYPE;
  v_prior core.action_attempts%ROWTYPE; v_job record; v_claimed jsonb; v_item jsonb;
BEGIN
  IF p_kind NOT IN ('dispatch','reconcile') OR p_retry IS NULL OR p_retry<0 THEN
    PERFORM core.fail_closed('validation_failed','action delivery'); END IF;
  SELECT * INTO v_target FROM core.action_queue_jobs
    WHERE tenant_id=p_tenant AND action_id=p_action AND kind=p_kind
      AND transition_version=p_version FOR UPDATE;
  IF v_target.action_id IS NULL OR v_target.pgboss_job_id IS DISTINCT FROM p_job
    OR v_target.queue_name IS DISTINCT FROM 'agentdb.action.'||p_kind THEN
    PERFORM core.fail_closed('not_found','bound action job'); END IF;
  SELECT * INTO v_job FROM pgboss.job WHERE name=v_target.queue_name AND id=p_job FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active' OR v_job.retry_count IS DISTINCT FROM p_retry
    OR v_job.data->>'tenantId' IS DISTINCT FROM p_tenant::text
    OR v_job.data->>'actionId' IS DISTINCT FROM p_action::text
    OR v_job.data->>'kind' IS DISTINCT FROM p_kind
    OR v_job.data->>'transitionVersion' IS DISTINCT FROM p_version::text
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','action queue delivery'); END IF;
  PERFORM core.require_active_tenant(p_tenant);
  PERFORM core.adopt_system_context();
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=p_tenant AND action_id=p_action FOR UPDATE;
  IF v_action.action_id IS NULL THEN PERFORM core.fail_closed('not_found','action'); END IF;
  IF v_action.lifecycle IN ('succeeded','failed','rejected','cancelled') THEN
    RETURN jsonb_build_object('disposition','settled'); END IF;
  SELECT * INTO v_prior FROM core.action_attempts WHERE tenant_id=p_tenant
    AND action_id=p_action AND pgboss_job_id=p_job ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF p_kind='dispatch' AND (v_action.lifecycle IN ('dispatching','unknown')
      OR v_prior.attempt_id IS NOT NULL) THEN
    UPDATE core.action_attempts SET lifecycle='failed',outcome='unknown',
      completed_at=clock_timestamp() WHERE tenant_id=p_tenant AND action_id=p_action
      AND lifecycle='active' AND kind='dispatch';
    UPDATE core.provider_resource_ownership SET quarantined=true
      WHERE tenant_id=p_tenant AND action_id=p_action;
    UPDATE core.actions SET lifecycle='reconciliation_required',current_attempt_id=NULL,
      version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=p_tenant AND action_id=p_action;
    PERFORM core.write_outbox_dest(p_tenant,'action.reconcile',
      jsonb_build_object('kind','action.reconcile','actionId',p_action));
    PERFORM core.append_event(p_tenant,gen_random_uuid(),'action.reconciliation_required',
      jsonb_build_object('actionId',p_action,'reason','queue_redelivery'),
      p_action,'subject',NULL,NULL,NULL,NULL);
    RETURN jsonb_build_object('disposition','reconcile');
  END IF;
  IF (p_kind='dispatch' AND v_action.lifecycle NOT IN ('prepared','approved','retry_authorized'))
    OR (p_kind='reconcile' AND v_action.lifecycle<>'reconciliation_required') THEN
    RETURN jsonb_build_object('disposition','settled');
  END IF;
  IF p_kind='reconcile' AND v_prior.attempt_id IS NOT NULL THEN
    UPDATE core.action_attempts SET lifecycle='failed',outcome='unknown',
      completed_at=clock_timestamp() WHERE tenant_id=p_tenant AND attempt_id=v_prior.attempt_id
      AND lifecycle='active';
    UPDATE core.actions SET current_attempt_id=NULL WHERE tenant_id=p_tenant AND action_id=p_action;
  END IF;
  PERFORM set_config('agentdb.action_target_tenant',p_tenant::text,true);
  PERFORM set_config('agentdb.action_target_id',p_action::text,true);
  v_claimed:=CASE WHEN p_kind='dispatch' THEN core.cmd_claim_action_dispatch(1)
    ELSE core.cmd_claim_action_reconcile(1) END;
  IF jsonb_array_length(v_claimed)=0 THEN
    IF v_job.retry_count>=v_job.retry_limit THEN
      PERFORM core.queue_project_action_review(p_tenant,p_action,
        'queue_defer_exhausted');
      RETURN jsonb_build_object('disposition','settled');
    END IF;
    RETURN jsonb_build_object('disposition','defer'); END IF;
  IF jsonb_array_length(v_claimed)<>1 THEN
    PERFORM core.fail_closed('invalid_transition','action claim cardinality'); END IF;
  v_item:=v_claimed->0;
  IF v_item->>'actionId' IS DISTINCT FROM p_action::text
    OR v_item->>'tenantId' IS DISTINCT FROM p_tenant::text THEN
    PERFORM core.fail_closed('invalid_transition','action claim target'); END IF;
  UPDATE core.action_attempts SET pgboss_job_id=p_job,pgboss_retry_count=p_retry
    WHERE tenant_id=p_tenant AND attempt_id=(v_item->>'attemptId')::uuid;
  RETURN v_item || jsonb_build_object('disposition','claimed','jobId',p_job,
    'deliveryGeneration',p_retry,'queueName',v_target.queue_name);
END; $$;
ALTER FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_action_delivery(uuid,uuid,text,bigint,uuid,integer)
  TO agentdb_queue_coordinator;
