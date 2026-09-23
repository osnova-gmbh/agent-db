-- Every provider token is tied to a live fetched delivery, including reads,
-- validation, consume, and evidence upload. A copied five-minute token alone
-- cannot authorize work after pg-boss expiry or redelivery.
CREATE FUNCTION core.queue_action_delivery_target(p_attempt uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
  v_target core.action_queue_jobs%ROWTYPE; v_job record;
BEGIN
  -- Inspect without locking to discover the binding. Claim locks target/job/action
  -- before attempt; use the same order to avoid a redelivery deadlock.
  SELECT * INTO v_attempt FROM core.action_attempts WHERE attempt_id=p_attempt;
  IF v_attempt.attempt_id IS NULL OR v_attempt.pgboss_job_id IS NULL
    OR v_attempt.pgboss_retry_count IS NULL OR v_attempt.lifecycle<>'active' THEN
    PERFORM core.fail_closed('stale_attempt','action queue attempt'); END IF;
  SELECT * INTO v_target FROM core.action_queue_jobs
    WHERE tenant_id=v_attempt.tenant_id AND action_id=v_attempt.action_id
      AND kind=CASE WHEN v_attempt.kind='reconciliation' THEN 'reconcile' ELSE 'dispatch' END
      AND pgboss_job_id=v_attempt.pgboss_job_id FOR UPDATE;
  IF v_target.action_id IS NULL THEN
    PERFORM core.fail_closed('stale_attempt','action queue binding'); END IF;
  SELECT * INTO v_job FROM pgboss.job WHERE name=v_target.queue_name
    AND id=v_attempt.pgboss_job_id FOR UPDATE;
  IF v_job.id IS NULL OR v_job.state<>'active'
    OR v_job.retry_count IS DISTINCT FROM v_attempt.pgboss_retry_count
    OR v_job.data->>'tenantId' IS DISTINCT FROM v_attempt.tenant_id::text
    OR v_job.data->>'actionId' IS DISTINCT FROM v_attempt.action_id::text
    OR v_job.data->>'kind' IS DISTINCT FROM v_target.kind
    OR v_job.data->>'transitionVersion' IS DISTINCT FROM v_target.transition_version::text
    OR clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
    OR (v_job.heartbeat_seconds IS NOT NULL AND
      clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second') THEN
    PERFORM core.fail_closed('stale_attempt','action queue delivery'); END IF;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id
    AND action_id=v_attempt.action_id FOR UPDATE;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE tenant_id=v_attempt.tenant_id
    AND attempt_id=p_attempt FOR UPDATE;
  IF v_attempt.lifecycle<>'active' OR v_attempt.pgboss_job_id IS DISTINCT FROM v_job.id
    OR v_attempt.pgboss_retry_count IS DISTINCT FROM v_job.retry_count THEN
    PERFORM core.fail_closed('stale_attempt','action queue attempt'); END IF;
  IF v_action.current_attempt_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('stale_attempt','action current attempt'); END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  RETURN jsonb_build_object('queueName',v_target.queue_name,
    'jobId',v_attempt.pgboss_job_id,'retryCount',v_attempt.pgboss_retry_count,
    'expirationDeadline',v_job.started_on+v_job.expire_seconds*interval '1 second',
    'heartbeatDeadline',CASE WHEN v_job.heartbeat_seconds IS NULL THEN NULL
      ELSE v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second' END);
END; $$;
ALTER FUNCTION core.queue_action_delivery_target(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_action_delivery_target(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_action_delivery_target(uuid)
  TO agentdb_queue_coordinator;

-- Every provider entry point calls this shared authority check. The token's
-- five-minute TTL is only a ceiling; the fetched queue delivery is the fence.
CREATE OR REPLACE FUNCTION core.require_provider_authority(p_attempt uuid,p_token text)
RETURNS core.action_attempts LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_auth core.provider_dispatch_authorities%ROWTYPE;
  v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
BEGIN
  IF p_token IS NULL OR p_token !~ '^[0-9a-f]{64}$' THEN
    PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE attempt_id=p_attempt;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id
    AND action_id=v_attempt.action_id;
  SELECT * INTO v_auth FROM core.provider_dispatch_authorities
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt FOR UPDATE;
  IF v_auth.attempt_id IS NULL
    OR v_auth.token_hash<>sha256(convert_to(p_token,'UTF8')) THEN
    PERFORM core.fail_closed('authentication_required','provider authority'); END IF;
  IF v_attempt.lifecycle<>'active' OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
    OR v_auth.expires_at<=clock_timestamp()
    OR v_action.lifecycle NOT IN ('dispatching','reconciliation_required') THEN
    PERFORM core.fail_closed('stale_attempt','provider authority'); END IF;
  PERFORM core.require_active_tenant(v_attempt.tenant_id);
  IF NOT EXISTS(SELECT 1 FROM core.principals WHERE principal_id=v_action.principal_id
    AND status='active') THEN
    PERFORM core.fail_closed('permission_denied','provider principal'); END IF;
  IF NOT EXISTS(SELECT 1 FROM core.capability_grants
    WHERE tenant_id=v_action.tenant_id AND principal_id=v_action.principal_id
      AND capability='action.execute' AND revoked_at IS NULL) THEN
    PERFORM core.fail_closed('permission_denied','provider capability'); END IF;
  PERFORM core.queue_action_delivery_target(p_attempt);
  RETURN v_attempt;
END; $$;
ALTER FUNCTION core.require_provider_authority(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_provider_authority(uuid,text) FROM PUBLIC;
