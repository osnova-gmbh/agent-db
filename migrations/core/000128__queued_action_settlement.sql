-- Queue settlement calls this bridge while holding the fetched pg-boss row.
-- The tenant is part of every lookup because action UUIDs are tenant-scoped.
CREATE FUNCTION core.wake_processing_for_action(p_tenant uuid,p_action_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; v_previous core.processing_items;
  v_work core.work_items; v_dispatch uuid;
BEGIN
  FOR v IN SELECT p.* FROM core.processing_items p
    JOIN core.action_work_bindings b USING(tenant_id,work_item_id)
    JOIN core.actions a ON a.tenant_id=b.tenant_id AND a.action_id=b.action_id
    WHERE a.tenant_id=p_tenant AND a.action_id=p_action_id
      AND a.lifecycle IN ('succeeded','failed','rejected','cancelled')
      AND p.awaited_action_id=a.action_id
      AND ((p.state='paused' AND p.reason_code='awaiting_action')
        OR (p.state='review_required'
          AND p.reason_code IN ('action_reconciliation_required',
            'action_queue_defer_exhausted',
            'action_reconciliation_retry_exhausted')
          AND a.lifecycle='succeeded'))
    FOR UPDATE OF p
  LOOP
    v_previous:=v;
    SELECT * INTO v_work FROM core.work_items
      WHERE tenant_id=v.tenant_id AND work_item_id=v.work_item_id;
    v_dispatch:=core.processing_schedule(v,core.now());
    UPDATE core.processing_items SET state='queued',reason_code='action_settled',
      dispatch_id=v_dispatch,awaited_action_id=NULL,retry_at=NULL,version=version+1
      WHERE tenant_id=v.tenant_id AND processing_id=v.processing_id RETURNING * INTO v;
    PERFORM core.append_work_shape_attributed_event(v.tenant_id,gen_random_uuid(),
      'processing.action_resumed',
      jsonb_build_object('actionId',p_action_id,
        'actorPrincipalId',core.current_principal_id(),
        'previous',core.processing_item_json(v_previous),
        'current',core.processing_item_json(v)),
      v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,
      NULL,NULL,NULL,NULL);
  END LOOP;
END; $$;
ALTER FUNCTION core.wake_processing_for_action(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.wake_processing_for_action(uuid,uuid) FROM PUBLIC;

CREATE FUNCTION core.queue_record_action_delivery(
  p_tenant uuid,p_action uuid,p_attempt uuid,p_generation integer,
  p_kind text,p_result text
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.action_attempts%ROWTYPE; v_action core.actions%ROWTYPE;
  v_auth core.provider_dispatch_authorities%ROWTYPE;
  v_result text:=p_result; v_lifecycle text; v_event text;
  v_dispatch_count integer;
BEGIN
  PERFORM core.queue_action_delivery_target(p_attempt);
  PERFORM core.adopt_system_context();
  SELECT * INTO v_attempt FROM core.action_attempts
    WHERE tenant_id=p_tenant AND attempt_id=p_attempt FOR UPDATE;
  SELECT * INTO v_action FROM core.actions
    WHERE tenant_id=p_tenant AND action_id=p_action FOR UPDATE;
  IF v_attempt.action_id IS DISTINCT FROM p_action
    OR v_attempt.generation IS DISTINCT FROM p_generation
    OR v_action.current_attempt_id IS DISTINCT FROM p_attempt
    OR (p_kind='dispatch' AND v_attempt.kind<>'dispatch')
    OR (p_kind='reconcile' AND v_attempt.kind<>'reconciliation')
    OR p_kind NOT IN ('dispatch','reconcile') THEN
    PERFORM core.fail_closed('stale_attempt','action settlement'); END IF;
  IF p_kind='dispatch' THEN
    IF v_result NOT IN ('succeeded','failed','unknown')
      OR v_action.lifecycle<>'dispatching' THEN
      PERFORM core.fail_closed('validation_failed','dispatch result'); END IF;
    IF v_action.input_artifact_id IS NOT NULL THEN
      SELECT * INTO v_auth FROM core.provider_dispatch_authorities
        WHERE tenant_id=p_tenant AND attempt_id=p_attempt FOR UPDATE;
      IF v_auth.attempt_id IS NULL THEN
        PERFORM core.fail_closed('stale_attempt','provider dispatch'); END IF;
      IF v_result='succeeded' AND v_auth.consumed_at IS NULL THEN
        v_result:='unknown'; END IF;
      IF v_result IN ('succeeded','failed') AND NOT EXISTS(
        SELECT 1 FROM core.action_evidence_artifacts
          WHERE tenant_id=p_tenant AND action_id=p_action AND attempt_id=p_attempt
      ) THEN v_result:='unknown'; END IF;
    END IF;
    UPDATE core.action_attempts
      SET lifecycle=CASE WHEN v_result='unknown' THEN 'failed' ELSE 'succeeded' END,
        outcome=CASE WHEN v_result='succeeded' THEN 'applied'
          WHEN v_result='failed' THEN 'not_applied' ELSE 'unknown' END,
        completed_at=core.now()
      WHERE tenant_id=p_tenant AND attempt_id=p_attempt;
    UPDATE core.actions SET lifecycle=v_result,version=version+1,updated_at=core.now()
      WHERE tenant_id=p_tenant AND action_id=p_action RETURNING * INTO v_action;
    PERFORM core.append_action_attributed_event(p_tenant,gen_random_uuid(),
      'action.'||v_result,
      jsonb_build_object('actionId',p_action,'attemptId',p_attempt,
        'generation',p_generation),p_action,'[]'::jsonb,'internal',1,NULL,NULL,
      'action:result:'||p_action::text||':'||p_attempt::text||':'||p_generation::text,NULL);
    IF v_result='unknown' THEN
      UPDATE core.actions SET lifecycle='reconciliation_required',
        current_attempt_id=NULL,version=version+1,updated_at=core.now()
        WHERE tenant_id=p_tenant AND action_id=p_action RETURNING * INTO v_action;
      PERFORM core.write_outbox_dest(p_tenant,'action.reconcile',
        jsonb_build_object('kind','action.reconcile','actionId',p_action));
      PERFORM core.append_event(p_tenant,gen_random_uuid(),
        'action.reconciliation_required',
        jsonb_build_object('actionId',p_action,'reason','unknown_dispatch'),
        p_action,'subject',NULL,NULL,NULL,NULL);
    ELSIF v_action.input_artifact_id IS NOT NULL THEN
      DELETE FROM core.provider_resource_ownership WHERE tenant_id=p_tenant
        AND action_id=p_action AND attempt_id=p_attempt;
    END IF;
  ELSE
    IF v_result NOT IN ('applied','not_applied','unknown')
      OR v_action.lifecycle<>'reconciliation_required' THEN
      PERFORM core.fail_closed('validation_failed','reconciliation result'); END IF;
    IF v_action.input_artifact_id IS NOT NULL THEN
      IF v_result IN ('applied','not_applied') AND NOT EXISTS(
        SELECT 1 FROM core.action_evidence_artifacts WHERE tenant_id=p_tenant
          AND action_id=p_action AND attempt_id=p_attempt
      ) THEN v_result:='unknown'; END IF;
      IF v_result='not_applied' AND EXISTS(
        SELECT 1 FROM core.provider_resource_ownership WHERE tenant_id=p_tenant
          AND action_id=p_action AND quarantined
      ) THEN v_result:='unknown'; END IF;
    END IF;
    SELECT count(*) INTO v_dispatch_count FROM core.action_attempts
      WHERE tenant_id=p_tenant AND action_id=p_action AND kind='dispatch';
    v_lifecycle:=CASE v_result WHEN 'applied' THEN 'succeeded'
      WHEN 'not_applied' THEN CASE WHEN v_dispatch_count>=3
        THEN 'failed' ELSE 'retry_authorized' END
      ELSE 'reconciliation_required' END;
    v_event:=CASE v_lifecycle WHEN 'succeeded' THEN 'action.succeeded'
      WHEN 'retry_authorized' THEN 'action.retry_authorized'
      WHEN 'failed' THEN 'action.failed' ELSE 'action.unknown' END;
    UPDATE core.action_attempts SET lifecycle='succeeded',outcome=v_result,
      completed_at=core.now() WHERE tenant_id=p_tenant AND attempt_id=p_attempt;
    UPDATE core.actions SET lifecycle=v_lifecycle,current_attempt_id=NULL,
      version=version+1,updated_at=core.now()
      WHERE tenant_id=p_tenant AND action_id=p_action RETURNING * INTO v_action;
    PERFORM core.append_action_attributed_event(p_tenant,gen_random_uuid(),
      v_event,jsonb_build_object('actionId',p_action,'attemptId',p_attempt,
        'outcome',v_result,'generation',p_generation),p_action,'[]'::jsonb,
      'internal',1,NULL,NULL,
      'action:reconcile:'||p_action::text||':'||p_attempt::text||':'||p_generation::text,NULL);
    IF v_lifecycle='retry_authorized' THEN
      PERFORM core.write_outbox_dest(p_tenant,'action.dispatch',
        jsonb_build_object('kind','action.dispatch','actionId',p_action));
    END IF;
    INSERT INTO core.action_reconciliation_dispositions
      (tenant_id,action_id,disposition) VALUES(p_tenant,p_action,v_result)
      ON CONFLICT (tenant_id,action_id) DO UPDATE SET disposition=EXCLUDED.disposition,
        recorded_at=clock_timestamp();
    IF v_result='unknown' AND EXISTS(
      SELECT 1 FROM pgboss.job j WHERE j.id=v_attempt.pgboss_job_id
        AND j.retry_count>=j.retry_limit
    ) THEN
      PERFORM core.queue_project_action_review(p_tenant,p_action,
        'reconciliation_retry_exhausted');
      SELECT * INTO v_action FROM core.actions
        WHERE tenant_id=p_tenant AND action_id=p_action;
    END IF;
    DELETE FROM core.provider_resource_ownership WHERE tenant_id=p_tenant
      AND action_id=p_action AND NOT quarantined;
  END IF;
  PERFORM core.wake_processing_for_action(p_tenant,p_action);
  RETURN core.action_json(v_action)||jsonb_build_object('queueOutcome',v_result);
END; $$;
ALTER FUNCTION core.queue_record_action_delivery(uuid,uuid,uuid,integer,text,text)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_record_action_delivery(uuid,uuid,uuid,integer,text,text)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_record_action_delivery(uuid,uuid,uuid,integer,text,text)
  TO agentdb_queue_coordinator;

-- These old SQL-only settlement surfaces cannot acknowledge a queue delivery.
REVOKE EXECUTE ON FUNCTION core.cmd_record_action_result(uuid,uuid,integer,text,text),
  core.cmd_record_action_reconciliation(uuid,uuid,integer,text),
  core.cmd_record_action_disposition(uuid,text)
  FROM agentdb_coordinator;
