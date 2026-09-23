-- The queue row, not the old lease timestamp, is the operation-time authority.
CREATE TABLE core.queue_mutation_receipts (
  worker_principal_id uuid NOT NULL,
  action text NOT NULL,
  idempotency_key text NOT NULL,
  attempt_id uuid NOT NULL,
  request_hash bytea NOT NULL,
  response_body jsonb,
  reserved_xact_id xid8 NOT NULL,
  PRIMARY KEY (worker_principal_id,action,idempotency_key)
);
ALTER TABLE core.queue_mutation_receipts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.queue_mutation_receipts FROM PUBLIC;

CREATE FUNCTION core.queue_delivery_target(p_attempt uuid,p_worker uuid,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_dispatch core.queue_dispatches%ROWTYPE;
  v_work core.work_items%ROWTYPE; v_job record; v_verified uuid;
  v_expiration timestamptz; v_heartbeat timestamptz; v_pool uuid;
BEGIN
  PERFORM core.require_scope('worker');
  IF core.current_principal_id() IS DISTINCT FROM p_worker OR
    NOT EXISTS(SELECT 1 FROM core.request_contexts WHERE backend_pid=pg_backend_pid()
      AND xact_id=pg_current_xact_id() AND attempt_id=p_attempt) THEN
    PERFORM core.fail_closed('authentication_required','attempt context'); END IF;
  SELECT attempt_id INTO v_verified FROM core.verify_attempt_credential(p_worker,p_token,p_attempt,NULL);
  IF v_verified IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('authentication_required','attempt credential'); END IF;
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id=p_attempt FOR UPDATE;
  IF v_attempt.lifecycle<>'active' OR v_attempt.pgboss_job_id IS NULL OR
    v_attempt.pgboss_retry_count IS NULL THEN
    PERFORM core.fail_closed('stale_attempt','unbound attempt'); END IF;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_attempt.tenant_id
    AND work_item_id=v_attempt.work_item_id;
  IF v_work.current_attempt_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('stale_attempt','replaced attempt'); END IF;
  SELECT COALESCE(r.pool_id,v_work.pool_id) INTO v_pool FROM core.work_items w
    LEFT JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
    WHERE w.tenant_id=v_work.tenant_id AND w.work_item_id=v_work.work_item_id;
  PERFORM 1 FROM core.tenants WHERE tenant_id=v_attempt.tenant_id
    AND lifecycle='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','tenant inactive'); END IF;
  PERFORM 1 FROM core.pool_workers WHERE pool_id=v_pool AND principal_id=p_worker
    AND status='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','pool worker'); END IF;
  SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE tenant_id=v_attempt.tenant_id
    AND dispatch_id=v_attempt.dispatch_id;
  IF v_dispatch.pgboss_job_id IS DISTINCT FROM v_attempt.pgboss_job_id OR
    v_dispatch.queue_name<>core.queue_name_for_pool(v_pool) THEN
    PERFORM core.fail_closed('stale_attempt','dispatch binding'); END IF;
  SELECT * INTO v_job FROM pgboss.job WHERE name=v_dispatch.queue_name
    AND id=v_attempt.pgboss_job_id FOR UPDATE;
  v_expiration:=v_job.started_on+v_job.expire_seconds*interval '1 second';
  IF v_job.heartbeat_seconds IS NOT NULL THEN
    v_heartbeat:=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second'; END IF;
  IF v_job.id IS NULL OR v_job.state<>'active' OR
    v_job.retry_count IS DISTINCT FROM v_attempt.pgboss_retry_count OR
    clock_timestamp()>=v_expiration OR
    (v_job.heartbeat_seconds IS NOT NULL AND
      (v_heartbeat IS NULL OR clock_timestamp()>=v_heartbeat)) THEN
    PERFORM core.fail_closed('stale_attempt','queue delivery'); END IF;
  -- Keep the legacy lease clock non-authoritative for this bound attempt.
  UPDATE core.work_attempts SET lease_expires_at='infinity'::timestamptz
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt
      AND lease_expires_at<>'infinity'::timestamptz;
  RETURN jsonb_build_object('queueName',v_dispatch.queue_name,'jobId',v_job.id,
    'retryCount',v_job.retry_count,'attemptGeneration',v_attempt.generation,
    'expirationDeadline',v_expiration,
    'heartbeatDeadline',v_heartbeat);
END; $$;
ALTER FUNCTION core.queue_delivery_target(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_delivery_target(uuid,uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_delivery_target(uuid,uuid,text)
  TO agentdb_api,agentdb_queue_api;

CREATE FUNCTION core.queue_mutation_replay(p_attempt uuid,p_worker uuid,p_token text,
  p_action text,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_receipt core.queue_mutation_receipts%ROWTYPE; v_verified uuid;
  v_attempt core.work_attempts%ROWTYPE; v_work core.work_items%ROWTYPE; v_pool uuid;
BEGIN
  PERFORM core.require_scope('worker');
  IF core.current_principal_id() IS DISTINCT FROM p_worker THEN
    PERFORM core.fail_closed('authentication_required','worker'); END IF;
  SELECT attempt_id INTO v_verified FROM core.verify_attempt_credential(
    p_worker,p_token,p_attempt,NULL);
  IF v_verified IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('authentication_required','attempt credential'); END IF;
  SELECT * INTO v_receipt FROM core.queue_mutation_receipts
    WHERE worker_principal_id=p_worker AND action=p_action AND idempotency_key=p_key;
  IF v_receipt.idempotency_key IS NULL THEN RETURN NULL; END IF;
  IF v_receipt.attempt_id IS DISTINCT FROM p_attempt OR
    v_receipt.request_hash IS DISTINCT FROM p_hash THEN
    PERFORM core.fail_closed('idempotency_conflict','queue mutation key'); END IF;
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id=p_attempt;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_attempt.tenant_id
    AND work_item_id=v_attempt.work_item_id;
  SELECT COALESCE(r.pool_id,v_work.pool_id) INTO v_pool FROM core.work_items w
    LEFT JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
    WHERE w.tenant_id=v_work.tenant_id AND w.work_item_id=v_work.work_item_id;
  PERFORM 1 FROM core.tenants WHERE tenant_id=v_attempt.tenant_id
    AND lifecycle='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','tenant inactive'); END IF;
  PERFORM 1 FROM core.pool_workers WHERE pool_id=v_pool AND principal_id=p_worker
    AND status='active' FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','pool worker'); END IF;
  IF v_receipt.response_body IS NULL THEN
    PERFORM core.fail_closed('invalid_transition','unfinished queue mutation'); END IF;
  RETURN jsonb_build_object('result',v_receipt.response_body);
END; $$;
ALTER FUNCTION core.queue_mutation_replay(uuid,uuid,text,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_mutation_replay(uuid,uuid,text,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_mutation_replay(uuid,uuid,text,text,text,bytea)
  TO agentdb_queue_api;

CREATE FUNCTION core.queue_reserve_mutation(p_attempt uuid,p_worker uuid,p_token text,
  p_action text,p_key text,p_hash bytea) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_delivery_target(p_attempt,p_worker,p_token);
  INSERT INTO core.queue_mutation_receipts(worker_principal_id,action,idempotency_key,
    attempt_id,request_hash,reserved_xact_id)
    VALUES(p_worker,p_action,p_key,p_attempt,p_hash,pg_current_xact_id());
END; $$;
ALTER FUNCTION core.queue_reserve_mutation(uuid,uuid,text,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_reserve_mutation(uuid,uuid,text,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_reserve_mutation(uuid,uuid,text,text,text,bytea)
  TO agentdb_queue_api;

CREATE FUNCTION core.queue_finish_mutation(p_attempt uuid,p_worker uuid,p_action text,
  p_key text,p_hash bytea,p_result jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('worker');
  IF core.current_principal_id() IS DISTINCT FROM p_worker THEN
    PERFORM core.fail_closed('authentication_required','worker'); END IF;
  UPDATE core.queue_mutation_receipts SET response_body=p_result
    WHERE worker_principal_id=p_worker AND action=p_action AND idempotency_key=p_key
      AND attempt_id=p_attempt AND request_hash=p_hash
      AND reserved_xact_id=pg_current_xact_id() AND response_body IS NULL;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','mutation reservation'); END IF;
END; $$;
ALTER FUNCTION core.queue_finish_mutation(uuid,uuid,text,text,bytea,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_finish_mutation(uuid,uuid,text,text,bytea,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_finish_mutation(uuid,uuid,text,text,bytea,jsonb)
  TO agentdb_queue_api;

CREATE FUNCTION core.queue_fail_attempt(p_attempt uuid,p_generation integer,
  p_token text,p_reason text,p_artifact uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_work core.work_items%ROWTYPE;
  v_dispatch core.queue_dispatches%ROWTYPE; v_job record;
  v_processing core.processing_items%ROWTYPE; v_final boolean; v_target jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  v_target:=core.queue_delivery_target(p_attempt,core.current_principal_id(),p_token);
  IF length(p_reason) NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed','queue failure reason'); END IF;
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id=p_attempt FOR UPDATE;
  IF v_attempt.attempt_id IS NULL OR v_attempt.lifecycle<>'active' OR
    v_attempt.generation IS DISTINCT FROM p_generation OR
    v_attempt.worker_principal_id IS DISTINCT FROM core.current_principal_id() OR
    v_attempt.pgboss_job_id IS NULL THEN
    PERFORM core.fail_closed('stale_attempt','queue failure'); END IF;
  SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE tenant_id=v_attempt.tenant_id
    AND dispatch_id=v_attempt.dispatch_id;
  SELECT * INTO v_job FROM pgboss.job WHERE name=v_dispatch.queue_name
    AND id=v_attempt.pgboss_job_id FOR UPDATE;
  IF v_job.state<>'active' OR v_job.retry_count<>v_attempt.pgboss_retry_count THEN
    PERFORM core.fail_closed('stale_attempt','queue failure'); END IF;
  v_final:=v_job.retry_count>=v_job.retry_limit;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_attempt.tenant_id
    AND work_item_id=v_attempt.work_item_id FOR UPDATE;
  IF v_work.current_attempt_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('stale_attempt','queue failure'); END IF;
  UPDATE core.work_attempts SET lifecycle='failed',version=version+1,updated_at=core.now()
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt;
  UPDATE core.executions SET lifecycle='interrupted',version=version+1,updated_at=core.now()
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt AND lifecycle='running';
  UPDATE core.work_items SET lifecycle=CASE WHEN v_final THEN 'dead' ELSE 'queued' END,
    current_attempt_id=NULL,generation=generation+1,version=version+1,updated_at=core.now()
    WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id;
  IF v_final THEN
    UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=v_attempt.tenant_id
      AND dispatch_id=v_attempt.dispatch_id;
  END IF;
  SELECT * INTO v_processing FROM core.processing_items WHERE tenant_id=v_attempt.tenant_id
    AND work_item_id=v_attempt.work_item_id FOR UPDATE;
  IF v_processing.processing_id IS NOT NULL THEN
    IF p_artifact IS NOT NULL THEN
      IF NOT EXISTS(SELECT 1 FROM core.events e
        WHERE e.tenant_id=v_attempt.tenant_id AND e.type_key='execution.evidence'
          AND e.payload->>'attemptId'=p_attempt::text
          AND e.payload->>'artifactId'=p_artifact::text) THEN
        PERFORM core.fail_closed('not_found','attempt result evidence'); END IF;
      PERFORM core.lock_finalized_artifact(v_attempt.tenant_id,p_artifact);
    END IF;
    UPDATE core.processing_items SET state=CASE WHEN v_final THEN 'review_required' ELSE 'retry' END,
      retry_at=NULL,reason_code=p_reason,result_artifact_id=p_artifact,version=version+1
      WHERE tenant_id=v_attempt.tenant_id AND processing_id=v_processing.processing_id;
  END IF;
  IF v_final AND v_work.run_id IS NOT NULL THEN
    UPDATE core.runs SET lifecycle='failed',version=version+1,updated_at=core.now()
      WHERE tenant_id=v_attempt.tenant_id AND run_id=v_work.run_id;
  END IF;
  IF clock_timestamp()>=(v_target->>'expirationDeadline')::timestamptz OR
    (v_target->>'heartbeatDeadline' IS NOT NULL AND
      clock_timestamp()>=(v_target->>'heartbeatDeadline')::timestamptz) THEN
    PERFORM core.fail_closed('stale_attempt','queue deadline crossed'); END IF;
  RETURN jsonb_build_object('attemptId',p_attempt,'outcome',
    CASE WHEN v_final THEN 'review_required' ELSE 'retryable_failure' END);
END; $$;
ALTER FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid) TO agentdb_queue_api;

GRANT EXECUTE ON FUNCTION core.cmd_heartbeat_attempt(uuid,integer),
  core.cmd_park_attempt(uuid,integer),
  core.cmd_complete_attempt(uuid,integer,text,text,bytea),
  core.cmd_settle_processing_attempt(jsonb,text,bytea)
  TO agentdb_queue_api;
