-- A separate tenant approver principal claims only its tenant's review queue.
-- The durable claim key recovers a lost HTTP response without fetching again.
CREATE TABLE core.action_review_claims (
  tenant_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  request_key text NOT NULL,
  action_id uuid NOT NULL,
  transition_version bigint NOT NULL,
  job_id uuid NOT NULL,
  retry_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,principal_id,request_key),
  UNIQUE (job_id,retry_count),
  FOREIGN KEY (tenant_id,action_id)
    REFERENCES core.actions(tenant_id,action_id)
);
ALTER TABLE core.action_review_claims OWNER TO agentdb_owner;
REVOKE ALL ON core.action_review_claims FROM PUBLIC;

CREATE TABLE core.action_review_decisions (
  tenant_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  request_key text NOT NULL,
  request_hash bytea NOT NULL CHECK (octet_length(request_hash)=32),
  job_id uuid NOT NULL,
  result jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,principal_id,request_key)
);
ALTER TABLE core.action_review_decisions OWNER TO agentdb_owner;
REVOKE ALL ON core.action_review_decisions FROM PUBLIC;

CREATE FUNCTION core.require_action_approver() RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid:=core.current_tenant_id();
  v_actor uuid:=core.current_principal_id();
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(v_tenant);
  IF NOT EXISTS(SELECT 1 FROM core.principals p
      JOIN core.memberships m ON m.principal_id=p.principal_id
        AND m.tenant_id=v_tenant
      JOIN core.capability_grants g ON g.principal_id=p.principal_id
        AND g.tenant_id=v_tenant
      WHERE p.principal_id=v_actor AND p.status='active'
        AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
        AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp())
        AND g.revoked_at IS NULL AND g.capability='action.approve') THEN
    PERFORM core.fail_closed('permission_denied','action approver');
  END IF;
  RETURN v_tenant;
END; $$;
ALTER FUNCTION core.require_action_approver() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_action_approver() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.require_action_approver() TO agentdb_queue_api;

CREATE FUNCTION core.action_review_queue_name() RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT 'agentdb.action.review.'||core.require_action_approver()::text;
$$;
ALTER FUNCTION core.action_review_queue_name() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.action_review_queue_name() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.action_review_queue_name() TO agentdb_queue_api;

CREATE FUNCTION core.review_claim_json(p_claim core.action_review_claims)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
  SELECT jsonb_build_object('tenantId',p_claim.tenant_id,
    'actionId',p_claim.action_id,'transitionVersion',p_claim.transition_version,
    'jobId',p_claim.job_id,'deliveryGeneration',p_claim.retry_count);
$$;
ALTER FUNCTION core.review_claim_json(core.action_review_claims) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.review_claim_json(core.action_review_claims) FROM PUBLIC;

CREATE FUNCTION core.queue_replay_action_review_claim(p_key text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_claim core.action_review_claims%ROWTYPE;
  v_job record;
BEGIN
  v_tenant:=core.require_action_approver();
  SELECT * INTO v_claim FROM core.action_review_claims
    WHERE tenant_id=v_tenant AND principal_id=core.current_principal_id()
      AND request_key=p_key FOR UPDATE;
  IF v_claim.job_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_job FROM pgboss.job
    WHERE id=v_claim.job_id AND name='agentdb.action.review.'||v_tenant::text FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active'
    OR v_job.retry_count IS DISTINCT FROM v_claim.retry_count
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','review claim replay');
  END IF;
  RETURN core.review_claim_json(v_claim);
END; $$;
ALTER FUNCTION core.queue_replay_action_review_claim(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_claim(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_action_review_claim(text)
  TO agentdb_queue_api;

CREATE FUNCTION core.queue_claim_action_review(
  p_job uuid,p_retry integer,p_key text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_target core.action_queue_jobs%ROWTYPE;
  v_action core.actions%ROWTYPE; v_job record;
  v_claim core.action_review_claims%ROWTYPE;
BEGIN
  v_tenant:=core.require_action_approver();
  SELECT * INTO v_target FROM core.action_queue_jobs
    WHERE tenant_id=v_tenant AND kind='review' AND pgboss_job_id=p_job FOR UPDATE;
  IF v_target.action_id IS NULL OR
    v_target.queue_name IS DISTINCT FROM 'agentdb.action.review.'||v_tenant::text THEN
    PERFORM core.fail_closed('not_found','review queue target'); END IF;
  SELECT * INTO v_job FROM pgboss.job
    WHERE id=p_job AND name=v_target.queue_name FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active'
    OR v_job.retry_count IS DISTINCT FROM p_retry
    OR v_job.data->>'tenantId' IS DISTINCT FROM v_tenant::text
    OR v_job.data->>'actionId' IS DISTINCT FROM v_target.action_id::text
    OR v_job.data->>'kind' IS DISTINCT FROM 'review'
    OR v_job.data->>'transitionVersion' IS DISTINCT FROM v_target.transition_version::text
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','review queue delivery'); END IF;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_tenant
    AND action_id=v_target.action_id FOR UPDATE;
  IF v_action.lifecycle<>'awaiting_approval'
    OR v_action.version IS DISTINCT FROM v_target.transition_version THEN
    RETURN jsonb_build_object('disposition','settled');
  END IF;
  IF p_retry>=v_job.retry_limit AND EXISTS(SELECT 1
    FROM core.action_review_claims WHERE job_id=p_job) THEN
    PERFORM core.queue_project_action_review(v_tenant,v_action.action_id,
      'approval_delivery_exhausted');
    RETURN jsonb_build_object('disposition','settled');
  END IF;
  INSERT INTO core.action_review_claims(tenant_id,principal_id,request_key,
    action_id,transition_version,job_id,retry_count)
  VALUES(v_tenant,core.current_principal_id(),p_key,v_action.action_id,
    v_target.transition_version,p_job,p_retry) RETURNING * INTO v_claim;
  RETURN core.review_claim_json(v_claim)||jsonb_build_object('disposition','claimed');
END; $$;
ALTER FUNCTION core.queue_claim_action_review(uuid,integer,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_claim_action_review(uuid,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_claim_action_review(uuid,integer,text)
  TO agentdb_queue_api;

CREATE FUNCTION core.queue_replay_action_review_decision(
  p_key text,p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_receipt core.action_review_decisions%ROWTYPE;
BEGIN
  v_tenant:=core.require_action_approver();
  SELECT * INTO v_receipt FROM core.action_review_decisions
    WHERE tenant_id=v_tenant AND principal_id=core.current_principal_id()
      AND request_key=p_key;
  IF v_receipt.job_id IS NULL THEN RETURN NULL; END IF;
  IF v_receipt.request_hash IS DISTINCT FROM p_hash THEN
    PERFORM core.fail_closed('idempotency_conflict','review decision'); END IF;
  RETURN v_receipt.result;
END; $$;
ALTER FUNCTION core.queue_replay_action_review_decision(text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_action_review_decision(text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_action_review_decision(text,bytea)
  TO agentdb_queue_api;

CREATE FUNCTION core.queue_decide_action_review(
  p_job uuid,p_retry integer,p_decision text,p_key text,p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_tenant uuid; v_target core.action_queue_jobs%ROWTYPE;
  v_action core.actions%ROWTYPE; v_job record;
  v_result jsonb;
BEGIN
  v_tenant:=core.require_action_approver();
  IF p_decision NOT IN ('approve','reject','ignore') THEN
    PERFORM core.fail_closed('validation_failed','review decision'); END IF;
  SELECT * INTO v_target FROM core.action_queue_jobs
    WHERE tenant_id=v_tenant AND kind='review' AND pgboss_job_id=p_job FOR UPDATE;
  IF v_target.action_id IS NULL OR
    v_target.queue_name IS DISTINCT FROM 'agentdb.action.review.'||v_tenant::text THEN
    PERFORM core.fail_closed('not_found','review queue target'); END IF;
  SELECT * INTO v_job FROM pgboss.job
    WHERE id=p_job AND name=v_target.queue_name FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active'
    OR v_job.retry_count IS DISTINCT FROM p_retry
    OR v_job.data->>'tenantId' IS DISTINCT FROM v_tenant::text
    OR v_job.data->>'actionId' IS DISTINCT FROM v_target.action_id::text
    OR v_job.data->>'kind' IS DISTINCT FROM 'review'
    OR v_job.data->>'transitionVersion' IS DISTINCT FROM v_target.transition_version::text
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','review decision'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.action_review_claims c
    WHERE c.tenant_id=v_tenant AND c.principal_id=core.current_principal_id()
      AND c.job_id=p_job AND c.retry_count=p_retry) THEN
    PERFORM core.fail_closed('permission_denied','review claim owner'); END IF;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_tenant
    AND action_id=v_target.action_id FOR UPDATE;
  IF v_action.lifecycle<>'awaiting_approval'
    OR v_action.version IS DISTINCT FROM v_target.transition_version THEN
    PERFORM core.fail_closed('stale_attempt','review action version'); END IF;
  IF p_decision='ignore' THEN
    PERFORM set_config('agentdb.review_settlement_job_id',p_job::text,true);
    PERFORM core.queue_project_action_review(v_tenant,v_action.action_id,
      'approval_ignored');
  ELSE
    PERFORM set_config('agentdb.review_settlement_job_id',p_job::text,true);
    UPDATE core.actions SET lifecycle=CASE p_decision
      WHEN 'approve' THEN 'approved' ELSE 'rejected' END,
      version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=v_tenant AND action_id=v_action.action_id
      RETURNING * INTO v_action;
    PERFORM core.append_event(v_tenant,gen_random_uuid(),
      CASE p_decision WHEN 'approve' THEN 'action.approved'
        ELSE 'action.rejected' END,
      jsonb_build_object('actionId',v_action.action_id,'reviewJobId',p_job),
      v_action.action_id,'subject',NULL,p_key,NULL,NULL);
    IF p_decision='approve' THEN
      PERFORM core.write_outbox_dest(v_tenant,'action.dispatch',
        jsonb_build_object('kind','action.dispatch','actionId',v_action.action_id));
    END IF;
  END IF;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_tenant
    AND action_id=v_target.action_id;
  v_result:=core.action_json(v_action);
  INSERT INTO core.action_review_decisions(tenant_id,principal_id,request_key,
    request_hash,job_id,result)
  VALUES(v_tenant,core.current_principal_id(),p_key,p_hash,p_job,v_result);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_decide_action_review(uuid,integer,text,text,bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_decide_action_review(uuid,integer,text,text,bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_decide_action_review(uuid,integer,text,text,bytea)
  TO agentdb_queue_api;
