CREATE OR REPLACE FUNCTION core.queue_claim_delivery(p_dispatch uuid, p_job uuid, p_retry integer, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  attempt uuid := gen_random_uuid();
  result jsonb;
  expired uuid;
BEGIN
  IF NOT EXISTS(SELECT FROM core.work_items WHERE tenant_id=t AND work_item_id=p_dispatch AND job_id=p_job) THEN
    PERFORM core.fail_closed('not_found','job');
  END IF;
  -- A broker redelivery can outlive a crashed worker. Only fence an expired
  -- lease for the same tenant, job, dispatch and generation. A failed claim
  -- rolls back the fence together with the broker fetch.
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  -- Older servers could commit completion without settling pg-boss. Drain
  -- only the exact job on this worker's active queue, without a new attempt.
  IF EXISTS (
    SELECT FROM core.work_items i JOIN core.agent_deployments d USING(tenant_id,definition_id,queue_name)
      JOIN core.pool_workers w USING(tenant_id,pool_id)
     WHERE i.tenant_id=t AND i.work_item_id=p_dispatch AND i.job_id=p_job
       AND i.lifecycle='settled' AND d.lifecycle='active'
       AND w.worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid
       AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
  ) THEN RETURN jsonb_build_object('settled',true); END IF;
  SELECT a.attempt_id INTO expired
    FROM core.work_items i JOIN core.work_attempts a USING (tenant_id,work_item_id,generation)
   WHERE i.tenant_id=t AND i.work_item_id=p_dispatch AND i.job_id=p_job
     AND i.lifecycle='claimed' AND i.attempt_count<i.max_attempts
     AND a.lifecycle='active' AND a.lease_expires_at<=clock_timestamp()
     AND a.delivery_generation < p_retry
   FOR UPDATE OF a,i;
  IF FOUND THEN
    UPDATE core.work_attempts SET lifecycle='expired',finished_at=clock_timestamp()
     WHERE tenant_id=t AND attempt_id=expired;
    UPDATE core.executions SET status='failed',finished_at=clock_timestamp()
     WHERE tenant_id=t AND attempt_id=expired AND status='running';
    UPDATE core.work_items SET lifecycle='queued',generation=generation+1,updated_at=clock_timestamp()
     WHERE tenant_id=t AND work_item_id=p_dispatch;
  END IF;
  result := core.cmd_claim_work(attempt,p_dispatch,p_key,p_hash);
  IF result IS NULL THEN PERFORM core.fail_closed('stale_attempt','delivery'); END IF;
  UPDATE core.work_attempts SET delivery_generation=p_retry WHERE tenant_id=t AND attempt_id=attempt;
  result := result||jsonb_build_object('delivery',jsonb_build_object('contractVersion','pgboss-1','jobId',p_job,
    'deliveryGeneration',p_retry,'businessKey','work:'||p_dispatch::text,'attemptId',attempt,'token',result->'token'));
  PERFORM core.finish_idempotency(t,core.current_principal_id(),'queue_claim',p_key,201,
    (result-'token')#-'{delivery,token}','attempt',attempt);
  RETURN result;
END;
$$;
