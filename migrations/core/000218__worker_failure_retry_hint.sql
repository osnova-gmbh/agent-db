-- A worker's false retryability hint caps retries; it does not bypass fencing
-- or the existing terminal projections. Keep the five-argument ABI for callers
-- that predate this optional hint.
CREATE FUNCTION core.queue_fail_attempt(p_attempt uuid,p_generation integer,
  p_token text,p_reason text,p_artifact uuid,p_retryable boolean) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_target jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  v_target:=core.queue_delivery_target(p_attempt,core.current_principal_id(),p_token);
  IF p_retryable IS NULL THEN
    PERFORM core.fail_closed('validation_failed','retryable');
  END IF;
  IF NOT p_retryable THEN
    UPDATE pgboss.job SET retry_limit=LEAST(retry_limit,2)
      WHERE name=v_target->>'queueName' AND id=(v_target->>'jobId')::uuid;
  END IF;
  -- The original function validates generation/state and projects terminal
  -- business state using this same locked job. Any error rolls back the cap.
  RETURN core.queue_fail_attempt(p_attempt,p_generation,p_token,p_reason,p_artifact);
END; $$;
ALTER FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_fail_attempt(uuid,integer,text,text,uuid,boolean) TO agentdb_queue_api;

-- Retain worker wire schema 217; publish the additive failure-request contract.
UPDATE core.component_versions
 SET version='fa372bbf1a0c00170ebbafe041f5c1c4779d6dd404a7ca4ab98d407ef2724b68',
 recorded_at=clock_timestamp() WHERE component='openapi';
