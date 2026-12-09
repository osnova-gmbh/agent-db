-- A provider-resource lock never outlives the pg-boss delivery of the attempt
-- that holds it.
--
-- A dispatch or reconciliation attempt is bound to one fetched pg-boss job
-- (000125/000126). Until now only a live settlement or a redelivery of that same
-- job closed the attempt. When the job's last delivery timed out, pg-boss marked
-- it failed in its own transaction and nothing closed the attempt: the action's
-- non-quarantined core.provider_resource_ownership row stayed, every other action
-- on that resource was deferred as busy until its budget ran out, and
-- cmd_claim_action_reconcile refused a new attempt while the old one was active.
--
-- pg-boss expires jobs with its own SQL on a table core does not own, so the
-- release runs in the transaction that locks the terminal job row: from the
-- coordinator when its delivery fails, and from the once-a-minute failed-work
-- maintenance job for every remaining active attempt whose job is failed,
-- completed, cancelled, missing, or active past its deadline at its last retry.
-- The attempt closes the way an operator closes one: outcome unknown, never
-- not_applied, so nothing is sent again. A quarantined lock stays held, a live
-- delivery is never touched and recovery freeze stops both entry points.

INSERT INTO core.event_types(type_key,display_name)
VALUES('action.attempt_abandoned','Action attempt closed after its queue delivery died')
ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('action.attempt_abandoned',1,
  '{"version":1,"typeKey":"action.attempt_abandoned"}'::jsonb)
ON CONFLICT DO NOTHING;

-- The maintenance sweep reads only active, queue-bound attempts.
CREATE INDEX action_attempts_active_delivery_idx ON core.action_attempts(created_at)
  WHERE lifecycle='active' AND pgboss_job_id IS NOT NULL;

-- Internal: lock order follows queue_action_delivery_target (binding, pg-boss job,
-- action, attempt) so a concurrent claim, heartbeat or settlement cannot deadlock.
-- Returns NULL when the attempt is already closed or its delivery is still live.
CREATE FUNCTION core.release_dead_action_attempt(p_attempt uuid,p_source text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
  v_kind text; v_queue text; v_job record; v_death text; v_resource text;
  v_owner core.provider_resource_ownership%ROWTYPE; v_current boolean;
  v_released boolean:=false; v_woken integer:=0; v_payload jsonb;
BEGIN
  IF p_source NOT IN ('coordinator','maintenance') THEN
    PERFORM core.fail_closed('validation_failed','dead attempt source'); END IF;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE attempt_id=p_attempt;
  IF v_attempt.attempt_id IS NULL OR v_attempt.lifecycle<>'active'
    OR v_attempt.pgboss_job_id IS NULL THEN RETURN NULL; END IF;
  v_kind:=CASE WHEN v_attempt.kind='reconciliation' THEN 'reconcile' ELSE 'dispatch' END;
  v_queue:='agentdb.action.'||v_kind;
  PERFORM 1 FROM core.action_queue_jobs WHERE tenant_id=v_attempt.tenant_id
    AND action_id=v_attempt.action_id AND kind=v_kind
    AND pgboss_job_id=v_attempt.pgboss_job_id FOR UPDATE;
  SELECT id,state::text AS state,retry_count,retry_limit,started_on,expire_seconds,
      heartbeat_on,heartbeat_seconds INTO v_job
    FROM pgboss.job WHERE name=v_queue AND id=v_attempt.pgboss_job_id FOR UPDATE;
  IF v_job.id IS NULL THEN
    -- pg-boss fails a job by deleting and re-inserting its row. A lock that
    -- waited on the deleted version finds nothing; read the committed row again.
    SELECT id,state::text AS state,retry_count,retry_limit,started_on,expire_seconds,
        heartbeat_on,heartbeat_seconds INTO v_job
      FROM pgboss.job WHERE name=v_queue AND id=v_attempt.pgboss_job_id FOR UPDATE;
  END IF;
  SELECT * INTO v_action FROM core.actions WHERE tenant_id=v_attempt.tenant_id
    AND action_id=v_attempt.action_id FOR UPDATE;
  SELECT * INTO v_attempt FROM core.action_attempts WHERE tenant_id=v_attempt.tenant_id
    AND attempt_id=p_attempt FOR UPDATE;
  IF v_attempt.lifecycle<>'active' THEN RETURN NULL; END IF;
  v_death:=CASE
    WHEN v_job.id IS NULL THEN 'missing'
    WHEN v_job.state IN ('failed','completed','cancelled') THEN v_job.state
    -- At its last retry an expired delivery can only become failed; a delivery
    -- with retries left is redelivered and closed by its own next claim.
    WHEN v_job.state='active' AND v_job.retry_count>=v_job.retry_limit AND (
      clock_timestamp()>=v_job.started_on+v_job.expire_seconds*interval '1 second'
      OR (v_job.heartbeat_seconds IS NOT NULL AND
        clock_timestamp()>=v_job.heartbeat_on+v_job.heartbeat_seconds*interval '1 second'))
      THEN 'expired'
    ELSE NULL END;
  IF v_death IS NULL THEN RETURN NULL; END IF;
  PERFORM core.adopt_system_context();
  UPDATE core.action_attempts SET lifecycle='failed',outcome='unknown',
    completed_at=clock_timestamp()
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt;
  v_current:=v_action.current_attempt_id IS NOT DISTINCT FROM p_attempt
    AND v_action.lifecycle IN ('dispatching','reconciliation_required');
  IF v_action.input_artifact_id IS NOT NULL THEN
    SELECT resource_key INTO v_resource FROM core.provider_account_resources
      WHERE tenant_id=v_action.tenant_id AND provider=v_action.provider
        AND credential_account=v_action.credential_account;
  END IF;
  IF v_current THEN
    -- Unknown, as an operator would record it: neither applied nor not applied,
    -- so no retry is authorized and nothing is sent again.
    UPDATE core.actions SET lifecycle='unknown',current_attempt_id=NULL,
      version=version+1,updated_at=clock_timestamp()
      WHERE tenant_id=v_action.tenant_id AND action_id=v_action.action_id
      RETURNING * INTO v_action;
    -- The action now holds no active attempt. A consumed dispatch authority
    -- quarantined the row and keeps it held until an operator attests the
    -- executor stopped.
    SELECT * INTO v_owner FROM core.provider_resource_ownership
      WHERE tenant_id=v_action.tenant_id AND action_id=v_action.action_id FOR UPDATE;
    IF v_owner.resource_key IS NOT NULL AND NOT v_owner.quarantined THEN
      DELETE FROM core.provider_resource_ownership
        WHERE resource_key=v_owner.resource_key AND tenant_id=v_action.tenant_id
          AND action_id=v_action.action_id AND NOT quarantined;
      v_released:=true;
      v_resource:=v_owner.resource_key;
    END IF;
  END IF;
  v_payload:=jsonb_build_object('actionId',v_action.action_id,'attemptId',p_attempt,
    'kind',v_attempt.kind,'generation',v_attempt.generation,
    'jobId',v_attempt.pgboss_job_id,'deliveryGeneration',v_attempt.pgboss_retry_count,
    'jobState',v_death,'retryCount',v_job.retry_count,'retryLimit',v_job.retry_limit,
    'outcome','unknown','actionLifecycle',v_action.lifecycle,
    'resourceKey',v_resource,'released',v_released,
    'quarantinedHeld',COALESCE(v_owner.quarantined,false),'source',p_source);
  IF v_current THEN
    PERFORM core.append_action_attributed_event(v_action.tenant_id,gen_random_uuid(),
      'action.unknown',jsonb_build_object('actionId',v_action.action_id,
        'attemptId',p_attempt,'outcome','unknown','generation',v_attempt.generation,
        'reason','queue_delivery_dead'),
      v_action.action_id,'[]'::jsonb,'internal',1,NULL,NULL,
      'action:abandoned:unknown:'||p_attempt::text,NULL);
  END IF;
  PERFORM core.append_action_attributed_event(v_action.tenant_id,gen_random_uuid(),
    'action.attempt_abandoned',v_payload,v_action.action_id,'[]'::jsonb,'internal',1,
    NULL,NULL,'action:abandoned:'||p_attempt::text,NULL);
  PERFORM core.wake_processing_for_action(v_action.tenant_id,v_action.action_id);
  IF v_released THEN
    -- Wake actions deferred on this resource now instead of after their retry delay.
    UPDATE pgboss.job j SET start_after=clock_timestamp()
      WHERE j.id IN (
        SELECT q.pgboss_job_id FROM core.action_queue_jobs q
          JOIN core.actions a ON a.tenant_id=q.tenant_id AND a.action_id=q.action_id
          JOIN core.provider_account_resources c ON c.tenant_id=a.tenant_id
            AND c.provider=a.provider AND c.credential_account=a.credential_account
          WHERE c.resource_key=v_resource AND q.pgboss_job_id IS NOT NULL
            AND a.action_id<>v_action.action_id
            AND ((q.kind='dispatch' AND a.lifecycle IN ('prepared','approved','retry_authorized'))
              OR (q.kind='reconcile' AND a.lifecycle='reconciliation_required'))
          LIMIT 100)
        AND j.name IN ('agentdb.action.dispatch','agentdb.action.reconcile')
        AND j.state::text IN ('created','retry') AND j.start_after>clock_timestamp();
    GET DIAGNOSTICS v_woken=ROW_COUNT;
  END IF;
  RETURN v_payload||jsonb_build_object('wokenJobs',v_woken);
END; $$;
ALTER FUNCTION core.release_dead_action_attempt(uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.release_dead_action_attempt(uuid,text) FROM PUBLIC;

-- The coordinator calls this when its own delivery failed (lease lost, provider
-- call or settlement raised). It may name only the delivery it fetched; a live
-- delivery is left to expire or be settled.
CREATE FUNCTION core.queue_release_dead_action_delivery(
  p_attempt uuid,p_job uuid,p_retry integer
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_released jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  SELECT * INTO v_attempt FROM core.action_attempts WHERE attempt_id=p_attempt;
  IF v_attempt.attempt_id IS NULL OR v_attempt.pgboss_job_id IS DISTINCT FROM p_job
    OR v_attempt.pgboss_retry_count IS DISTINCT FROM p_retry THEN
    PERFORM core.fail_closed('stale_attempt','action queue release'); END IF;
  v_released:=core.release_dead_action_attempt(p_attempt,'coordinator');
  RETURN COALESCE(v_released,jsonb_build_object('attemptId',p_attempt))
    ||jsonb_build_object('disposition',CASE WHEN v_released IS NULL
      THEN 'not_dead' ELSE 'released' END);
END; $$;
ALTER FUNCTION core.queue_release_dead_action_delivery(uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_dead_action_delivery(uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_release_dead_action_delivery(uuid,uuid,integer)
  TO agentdb_queue_coordinator;

-- Bounded sweep for the failed-work maintenance job: covers a coordinator that
-- died with the delivery, and pg-boss expiry that no coordinator observed.
CREATE FUNCTION core.queue_release_dead_action_attempts(p_limit integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_row record; v_released jsonb; v_result jsonb:='[]'::jsonb;
BEGIN
  PERFORM core.require_coordinator_role();
  PERFORM core.queue_require_recovery_active();
  FOR v_row IN SELECT t.attempt_id FROM core.action_attempts t
    LEFT JOIN pgboss.job j ON j.id=t.pgboss_job_id
      AND j.name='agentdb.action.'||CASE WHEN t.kind='reconciliation'
        THEN 'reconcile' ELSE 'dispatch' END
    WHERE t.lifecycle='active' AND t.pgboss_job_id IS NOT NULL
      AND (j.id IS NULL OR j.state::text IN ('failed','completed','cancelled')
        OR (j.state::text='active' AND j.retry_count>=j.retry_limit AND (
          clock_timestamp()>=j.started_on+j.expire_seconds*interval '1 second'
          OR (j.heartbeat_seconds IS NOT NULL AND
            clock_timestamp()>=j.heartbeat_on+j.heartbeat_seconds*interval '1 second'))))
    ORDER BY t.created_at,t.attempt_id
    LIMIT LEAST(GREATEST(COALESCE(p_limit,20),1),100)
  LOOP
    v_released:=core.release_dead_action_attempt(v_row.attempt_id,'maintenance');
    IF v_released IS NOT NULL THEN v_result:=v_result||jsonb_build_array(v_released); END IF;
  END LOOP;
  RETURN v_result;
END; $$;
ALTER FUNCTION core.queue_release_dead_action_attempts(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_dead_action_attempts(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_release_dead_action_attempts(integer) TO agentdb_coordinator;
