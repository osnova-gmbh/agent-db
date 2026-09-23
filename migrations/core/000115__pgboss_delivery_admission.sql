-- Queue identity is distinct from the historical deterministic dispatch job key.
-- The admission transaction must inspect freeze state without table grants.
ALTER FUNCTION core.recovery_mode() SECURITY DEFINER;
ALTER TABLE core.queue_dispatches ADD COLUMN pgboss_job_id uuid;
ALTER TABLE core.queue_dispatches ADD COLUMN pgboss_attempt_base integer NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX queue_dispatches_pgboss_job_uidx
  ON core.queue_dispatches(pgboss_job_id) WHERE pgboss_job_id IS NOT NULL;
ALTER TABLE core.work_attempts ADD COLUMN pgboss_job_id uuid;
ALTER TABLE core.work_attempts ADD COLUMN pgboss_retry_count integer;
ALTER TABLE core.work_attempts ADD CONSTRAINT work_attempts_pgboss_retry_check
  CHECK (pgboss_retry_count IS NULL OR pgboss_retry_count >= 0);
CREATE UNIQUE INDEX work_attempts_pgboss_delivery_uidx
  ON core.work_attempts(pgboss_job_id, pgboss_retry_count)
  WHERE pgboss_job_id IS NOT NULL;

CREATE TABLE core.queue_claim_receipts (
  worker_principal_id uuid NOT NULL,
  claim_key text NOT NULL,
  dispatch_id uuid NOT NULL,
  pgboss_job_id uuid NOT NULL,
  pgboss_retry_count integer NOT NULL,
  attempt_id uuid NOT NULL,
  PRIMARY KEY (worker_principal_id, claim_key)
);
ALTER TABLE core.queue_claim_receipts OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.queue_claim_receipts FROM PUBLIC;

CREATE FUNCTION core.queue_name_for_pool(p_pool uuid) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
  SELECT 'agentdb.work.' || p_pool::text;
$$;
ALTER FUNCTION core.queue_name_for_pool(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_name_for_pool(uuid) FROM PUBLIC;

CREATE FUNCTION core.queue_admission_target(p_dispatch uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_dispatch core.queue_dispatches%ROWTYPE; v_pool uuid; v_name text;
  v_max integer := 3; v_delay integer := 60; v_base integer := 0;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_dispatch FROM core.queue_dispatches
    WHERE tenant_id=core.current_tenant_id() AND dispatch_id=p_dispatch FOR UPDATE;
  IF v_dispatch.dispatch_id IS NULL THEN PERFORM core.fail_closed('not_found','dispatch'); END IF;
  SELECT COALESCE(r.pool_id,w.pool_id) INTO v_pool FROM core.work_items w
    LEFT JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
    WHERE w.tenant_id=v_dispatch.tenant_id AND w.work_item_id=v_dispatch.work_item_id;
  IF v_pool IS NULL THEN PERFORM core.fail_closed('route_not_found','pool'); END IF;
  v_name := core.queue_name_for_pool(v_pool);
  SELECT p.max_attempts,p.retry_delay_seconds,p.attempts INTO v_max,v_delay,v_base
    FROM core.processing_items p WHERE p.tenant_id=v_dispatch.tenant_id
      AND p.dispatch_id=p_dispatch;
  v_max:=COALESCE(v_max,3); v_delay:=COALESCE(v_delay,60);
  v_base:=COALESCE(v_base,0);
  IF v_base>=v_max THEN PERFORM core.fail_closed('invalid_transition','attempt budget'); END IF;
  IF v_dispatch.pgboss_job_id IS NULL THEN
    UPDATE core.queue_dispatches SET queue_name=v_name,pgboss_attempt_base=v_base
      WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=p_dispatch;
  ELSIF v_dispatch.queue_name<>v_name THEN
    PERFORM core.fail_closed('invalid_transition','queue changed');
  END IF;
  RETURN jsonb_build_object('queueName',v_name,'dispatchId',p_dispatch,
    'businessKey',v_dispatch.job_id,'jobId',v_dispatch.pgboss_job_id,
    'retryLimit',v_max-v_base-1,'retryDelay',v_delay);
END; $$;
ALTER FUNCTION core.queue_admission_target(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_admission_target(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_admission_target(uuid) TO agentdb_queue_api;

CREATE FUNCTION core.queue_bind_job(p_dispatch uuid,p_job uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_dispatch core.queue_dispatches%ROWTYPE;
BEGIN
  PERFORM core.require_scope('tenant');
  SELECT * INTO v_dispatch FROM core.queue_dispatches
    WHERE tenant_id=core.current_tenant_id() AND dispatch_id=p_dispatch FOR UPDATE;
  IF v_dispatch.dispatch_id IS NULL THEN PERFORM core.fail_closed('not_found','dispatch'); END IF;
  IF v_dispatch.pgboss_job_id IS NOT NULL THEN
    IF v_dispatch.pgboss_job_id<>p_job THEN PERFORM core.fail_closed('idempotency_conflict','queue job'); END IF;
    RETURN;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM pgboss.job j WHERE j.id=p_job AND j.name=v_dispatch.queue_name
    AND j.data->>'dispatchId'=p_dispatch::text AND j.state IN ('created','retry')) THEN
    PERFORM core.fail_closed('not_found','queue job');
  END IF;
  UPDATE core.queue_dispatches SET pgboss_job_id=p_job,lifecycle='published'
    WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=p_dispatch;
  -- Admission and binding commit together, so the legacy publisher must never
  -- observe or publish this dispatch after commit.
  WITH retired AS (
    UPDATE core.outbox_messages SET lifecycle='published',updated_at=clock_timestamp(),
      claimed_by=NULL,claim_token_hash=NULL,lease_expires_at=NULL
      WHERE tenant_id=v_dispatch.tenant_id AND destination='queue.publication'
        AND payload->>'dispatchId'=p_dispatch::text AND lifecycle IN ('pending','publishing')
      RETURNING outbox_id
  )
  INSERT INTO core.outbox_delivery_evidence(outbox_id,job_id)
    SELECT outbox_id,p_job::text FROM retired ON CONFLICT (outbox_id) DO NOTHING;
END; $$;
ALTER FUNCTION core.queue_bind_job(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_job(uuid,uuid) TO agentdb_queue_api;

CREATE FUNCTION core.worker_queue_names() RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_names text[];
BEGIN
  PERFORM core.require_scope('worker');
  SELECT COALESCE(array_agg(core.queue_name_for_pool(pool_id) ORDER BY pool_id),'{}'::text[])
    INTO v_names FROM (SELECT DISTINCT pool_id FROM core.pool_workers
      WHERE principal_id=core.current_principal_id() AND status='active') p;
  RETURN v_names;
END; $$;
ALTER FUNCTION core.worker_queue_names() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_queue_names() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.worker_queue_names() TO agentdb_queue_api;

CREATE FUNCTION core.queue_claim_delivery(p_dispatch uuid,p_job uuid,p_retry integer,
  p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_dispatch core.queue_dispatches%ROWTYPE; v_work core.work_items%ROWTYPE;
  v_previous core.work_attempts%ROWTYPE; v_pool uuid; v_job record;
  v_result jsonb; v_attempt uuid:=gen_random_uuid();
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE dispatch_id=p_dispatch FOR UPDATE;
  IF v_dispatch.dispatch_id IS NULL OR v_dispatch.pgboss_job_id IS DISTINCT FROM p_job THEN
    PERFORM core.fail_closed('not_found','bound dispatch'); END IF;
  SELECT * INTO v_job FROM pgboss.job WHERE name=v_dispatch.queue_name AND id=p_job FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active' OR v_job.retry_count<>p_retry
    OR v_job.data->>'dispatchId'<>p_dispatch::text
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','queue delivery'); END IF;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_dispatch.tenant_id
    AND work_item_id=v_dispatch.work_item_id FOR UPDATE;
  SELECT COALESCE(r.pool_id,v_work.pool_id) INTO v_pool FROM core.work_items w
    LEFT JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
    WHERE w.tenant_id=v_work.tenant_id AND w.work_item_id=v_work.work_item_id;
  IF v_dispatch.queue_name<>core.queue_name_for_pool(v_pool) OR NOT EXISTS
    (SELECT 1 FROM core.pool_workers WHERE pool_id=v_pool
      AND principal_id=core.current_principal_id() AND status='active') THEN
    PERFORM core.fail_closed('permission_denied','worker queue'); END IF;
  IF v_work.current_attempt_id IS NOT NULL THEN
    SELECT * INTO v_previous FROM core.work_attempts WHERE tenant_id=v_work.tenant_id
      AND attempt_id=v_work.current_attempt_id FOR UPDATE;
    IF v_previous.lifecycle='active' THEN
      IF v_previous.pgboss_job_id IS DISTINCT FROM p_job OR
        v_previous.pgboss_retry_count IS NULL OR v_previous.pgboss_retry_count>=p_retry THEN
        PERFORM core.fail_closed('stale_attempt','delivery already claimed'); END IF;
      UPDATE core.work_attempts SET lifecycle='expired',version=version+1,
        updated_at=core.now() WHERE tenant_id=v_previous.tenant_id AND attempt_id=v_previous.attempt_id;
      UPDATE core.executions SET lifecycle='interrupted',version=version+1,updated_at=core.now()
        WHERE tenant_id=v_previous.tenant_id AND attempt_id=v_previous.attempt_id AND lifecycle='running';
      UPDATE core.work_items SET lifecycle='queued',current_attempt_id=NULL,
        generation=generation+1,version=version+1,updated_at=core.now()
        WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id;
      UPDATE core.processing_items SET state='retry',retry_at=NULL,version=version+1
        WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id AND state='processing';
    END IF;
  END IF;
  -- Legacy eligibility fields become a projection of the fetched delivery.
  UPDATE core.queue_dispatches SET eligible_at=core.now()
    WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=p_dispatch;
  UPDATE core.processing_items SET state='retry',retry_at=NULL,
    attempts=v_dispatch.pgboss_attempt_base+p_retry,version=version+1
    WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=p_dispatch;
  v_result:=core.cmd_claim_work(v_attempt,p_dispatch,p_key,p_hash);
  UPDATE core.work_attempts SET pgboss_job_id=p_job,pgboss_retry_count=p_retry
    WHERE tenant_id=v_dispatch.tenant_id AND attempt_id=(v_result->>'attemptId')::uuid;
  INSERT INTO core.queue_claim_receipts(worker_principal_id,claim_key,dispatch_id,
    pgboss_job_id,pgboss_retry_count,attempt_id)
    VALUES(core.current_principal_id(),p_key,p_dispatch,p_job,p_retry,
      (v_result->>'attemptId')::uuid);
  RETURN v_result || jsonb_build_object('delivery',jsonb_build_object(
    'contractVersion','pgboss-1','jobId',p_job,'deliveryGeneration',p_retry,
    'businessKey',v_dispatch.job_id,'attemptId',v_result->>'attemptId',
    'token',v_result->>'token'));
END; $$;
ALTER FUNCTION core.queue_claim_delivery(uuid,uuid,integer,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_delivery(uuid,uuid,integer,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_delivery(uuid,uuid,integer,text,bytea) TO agentdb_queue_api;

CREATE FUNCTION core.queue_replay_claim(p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_receipt core.queue_claim_receipts%ROWTYPE; v_attempt core.work_attempts%ROWTYPE;
  v_dispatch core.queue_dispatches%ROWTYPE; v_work core.work_items%ROWTYPE;
  v_job record; v_pool uuid; v_result jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO v_receipt FROM core.queue_claim_receipts
    WHERE worker_principal_id=core.current_principal_id() AND claim_key=p_key FOR UPDATE;
  IF v_receipt.claim_key IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_attempt FROM core.work_attempts
    WHERE attempt_id=v_receipt.attempt_id FOR UPDATE;
  SELECT * INTO v_dispatch FROM core.queue_dispatches
    WHERE dispatch_id=v_receipt.dispatch_id FOR UPDATE;
  SELECT * INTO v_work FROM core.work_items
    WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id FOR UPDATE;
  SELECT * INTO v_job FROM pgboss.job WHERE name=v_dispatch.queue_name
    AND id=v_receipt.pgboss_job_id FOR UPDATE;
  SELECT COALESCE(r.pool_id,v_work.pool_id) INTO v_pool FROM core.work_items w
    LEFT JOIN core.runs r ON r.tenant_id=w.tenant_id AND r.run_id=w.run_id
    WHERE w.tenant_id=v_work.tenant_id AND w.work_item_id=v_work.work_item_id;
  IF v_attempt.lifecycle<>'active' OR v_attempt.worker_principal_id<>core.current_principal_id()
    OR v_attempt.pgboss_job_id IS DISTINCT FROM v_receipt.pgboss_job_id
    OR v_attempt.pgboss_retry_count IS DISTINCT FROM v_receipt.pgboss_retry_count
    OR v_work.current_attempt_id IS DISTINCT FROM v_receipt.attempt_id
    OR v_dispatch.pgboss_job_id IS DISTINCT FROM v_receipt.pgboss_job_id
    OR v_dispatch.queue_name<>core.queue_name_for_pool(v_pool)
    OR NOT EXISTS(SELECT 1 FROM core.pool_workers WHERE pool_id=v_pool
      AND principal_id=core.current_principal_id() AND status='active')
    OR NOT EXISTS(SELECT 1 FROM core.tenants WHERE tenant_id=v_attempt.tenant_id
      AND lifecycle='active')
    OR v_job.id IS NULL OR v_job.state<>'active'
    OR v_job.retry_count IS DISTINCT FROM v_receipt.pgboss_retry_count
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','claim replay'); END IF;
  v_result:=core.cmd_claim_work(gen_random_uuid(),v_receipt.dispatch_id,p_key,p_hash);
  RETURN v_result || jsonb_build_object('delivery',jsonb_build_object(
    'contractVersion','pgboss-1','jobId',v_receipt.pgboss_job_id,
    'deliveryGeneration',v_receipt.pgboss_retry_count,
    'businessKey',v_dispatch.job_id,'attemptId',v_result->>'attemptId',
    'token',v_result->>'token'));
END; $$;
ALTER FUNCTION core.queue_replay_claim(text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_claim(text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_claim(text,bytea) TO agentdb_queue_api;

-- A direct core claim can select a dispatch without a queue delivery.
REVOKE EXECUTE ON FUNCTION core.cmd_claim_work(uuid,uuid,text,bytea)
  FROM agentdb_api,agentdb_coordinator;

GRANT USAGE ON SCHEMA core TO agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.begin_request(text,uuid,uuid,uuid,uuid,uuid),
  core.recovery_mode(),
  core.cmd_accept_query(uuid,uuid,uuid,uuid,text,text,uuid,text,bytea,uuid,uuid,jsonb),
  core.cmd_admit_processing_intake(jsonb,text,bytea)
  TO agentdb_queue_api;
