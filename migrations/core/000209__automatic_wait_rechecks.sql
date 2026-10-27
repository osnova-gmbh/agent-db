-- All entry points converge on the existing exact-review wake and one durable
-- successor. Cross-order locks fail the transaction, so no timer is acked early.
ALTER FUNCTION core.wake_human_decision(uuid) RENAME TO wake_human_decision_before_requirements;
REVOKE ALL ON FUNCTION core.wake_human_decision_before_requirements(uuid) FROM PUBLIC;
CREATE FUNCTION core.wake_human_decision(p_request uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_request core.human_decision_requests; v_result jsonb;
BEGIN
  SELECT * INTO v_request FROM core.human_decision_requests WHERE request_id=p_request;
  PERFORM 1 FROM core.work_items WHERE tenant_id=v_request.tenant_id
    AND work_item_id=v_request.work_item_id FOR UPDATE NOWAIT;
  SELECT * INTO v_request FROM core.human_decision_requests WHERE request_id=p_request FOR UPDATE;
  IF v_request.state='approved' AND NOT core.accepted_human_decision_receipt(
    v_request.tenant_id,p_request,v_request.payload_sha256,v_request.operation_id,v_request.authorized_decider_id) THEN
    PERFORM core.fail_closed('permission_denied','human decision receipt authority');
  END IF;
  v_result:=core.wake_human_decision_before_requirements(p_request);
  IF v_result->>'state'='continued' THEN
    PERFORM core.cancel_human_decision_recheck(v_request.tenant_id,p_request);
    UPDATE core.work_items SET lifecycle='settled',settlement_kind='continued',current_attempt_id=NULL,
      version=version+1,updated_at=core.now() WHERE tenant_id=v_request.tenant_id
      AND work_item_id=v_request.work_item_id AND lifecycle='parked';
    UPDATE core.wait_requirements requirement SET continuation='continued',settlement=wait.lifecycle,
      successor_work_item_id=v_request.successor_work_item_id,successor_dispatch_id=v_request.successor_dispatch_id
      FROM core.waits wait WHERE requirement.tenant_id=v_request.tenant_id
        AND requirement.predecessor_work_item_id=v_request.work_item_id
        AND wait.tenant_id=requirement.tenant_id AND wait.wait_id=requirement.wait_id;
  END IF;
  RETURN v_result;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','human decision changing');
END $$;
ALTER FUNCTION core.wake_human_decision(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.wake_human_decision(uuid) FROM PUBLIC;

-- Review expiry receives an ordinary persisted timer. It is optional as a wait:
-- early valid approval may continue, but elapsed time never creates approval.
CREATE FUNCTION core.schedule_human_decision_recheck() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_wait uuid:=gen_random_uuid();
BEGIN
  IF NEW.authorized_decider_id=(SELECT agent_principal_id FROM core.agent_installations
    WHERE tenant_id=NEW.tenant_id AND installation_id=NEW.installation_id) THEN
    PERFORM core.fail_closed('permission_denied','self review'); END IF;
  INSERT INTO core.waits(tenant_id,wait_id,case_id,task_id,run_id,kind,due_at,mandatory,lifecycle)
    VALUES(NEW.tenant_id,v_wait,NEW.case_id,NEW.task_id,NEW.run_id,'time',NEW.expires_at,false,'pending');
  INSERT INTO core.timers(tenant_id,timer_id,wait_id,due_at,lifecycle)
    VALUES(NEW.tenant_id,gen_random_uuid(),v_wait,NEW.expires_at,'scheduled');
  UPDATE core.human_decision_requests SET recheck_wait_id=v_wait
    WHERE tenant_id=NEW.tenant_id AND request_id=NEW.request_id;
  RETURN NEW;
END $$;
ALTER FUNCTION core.schedule_human_decision_recheck() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.schedule_human_decision_recheck() FROM PUBLIC;
CREATE TRIGGER schedule_human_decision_recheck AFTER INSERT ON core.human_decision_requests
  FOR EACH ROW EXECUTE FUNCTION core.schedule_human_decision_recheck();

CREATE FUNCTION core.recheck_wait_continuations(p_tenant uuid,p_wait uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_work record;
BEGIN
  FOR v_work IN SELECT predecessor_work_item_id AS work_item_id FROM core.wait_requirements
    WHERE tenant_id=p_tenant AND wait_id=p_wait
    UNION SELECT request.work_item_id FROM core.human_decision_requests request
      JOIN core.waits wait ON wait.tenant_id=request.tenant_id AND wait.wait_id=p_wait
      WHERE request.tenant_id=p_tenant AND request.state IN ('pending','approved','rejected','expired')
        AND ((wait.case_id IS NOT NULL AND wait.case_id=request.case_id
          AND (wait.task_id IS NULL OR wait.task_id=request.task_id))
          OR (wait.case_id IS NULL AND wait.run_id=request.run_id))
    ORDER BY work_item_id LOOP
    PERFORM core.continue_wait_work(p_tenant,v_work.work_item_id);
  END LOOP;
END $$;
ALTER FUNCTION core.recheck_wait_continuations(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.recheck_wait_continuations(uuid,uuid) FROM PUBLIC;

ALTER FUNCTION core.cmd_finish_wait(uuid,text,text,bytea) RENAME TO cmd_finish_wait_before_continuation;
REVOKE ALL ON FUNCTION core.cmd_finish_wait_before_continuation(uuid,text,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_finish_wait(p_wait uuid,p_lifecycle text,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb;
BEGIN
  v_result:=core.cmd_finish_wait_before_continuation(p_wait,p_lifecycle,p_key,p_hash);
  PERFORM core.recheck_wait_continuations(core.current_tenant_id(),p_wait);
  RETURN v_result;
END $$;
ALTER FUNCTION core.cmd_finish_wait(uuid,text,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_finish_wait(uuid,text,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_finish_wait(uuid,text,text,bytea) TO agentdb_api,agentdb_coordinator;

ALTER FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) RENAME TO queue_release_timer_before_continuation;
REVOKE ALL ON FUNCTION core.queue_release_timer_before_continuation(uuid,uuid,uuid,uuid,integer) FROM PUBLIC,agentdb_queue_coordinator;
CREATE FUNCTION core.queue_release_timer(p_tenant uuid,p_timer uuid,p_wait uuid,p_job uuid,p_retry integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb;
BEGIN
  v_result:=core.queue_release_timer_before_continuation(p_tenant,p_timer,p_wait,p_job,p_retry);
  PERFORM core.recheck_wait_continuations(p_tenant,p_wait);
  RETURN v_result;
END $$;
ALTER FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_release_timer(uuid,uuid,uuid,uuid,integer) TO agentdb_queue_coordinator;

-- A terminal wait may have fired before park. Its durable binding still parks
-- this predecessor, then catch-up creates a new lineage instead of retrying it.
CREATE OR REPLACE FUNCTION core.unmanaged_park_attempt(p_attempt_id uuid,p_generation integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.work_attempts; v_work core.work_items; v_checkpoint core.checkpoints;
  v_waiting boolean; v_execution uuid;
BEGIN
  v_attempt:=core.require_current_attempt(p_attempt_id,p_generation);
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id FOR UPDATE;
  SELECT * INTO v_checkpoint FROM core.checkpoints WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt_id
    AND format_version=2 AND payload->>'format'='agentdb.checkpoint.v2' ORDER BY created_at DESC,checkpoint_id DESC LIMIT 1;
  v_execution:=core.latest_attempt_execution_id(v_attempt.tenant_id,p_attempt_id);
  IF v_checkpoint.checkpoint_id IS NULL OR v_execution IS NULL OR v_checkpoint.execution_id IS DISTINCT FROM v_execution THEN
    PERFORM core.fail_closed('completion_requirements_unmet','current checkpoint v2 required'); END IF;
  SELECT EXISTS(SELECT 1 FROM core.waits wait WHERE wait.tenant_id=v_work.tenant_id AND wait.lifecycle='pending'
    AND ((v_work.case_id IS NOT NULL AND (wait.case_id=v_work.case_id OR wait.task_id=v_work.task_id))
      OR (v_work.case_id IS NULL AND wait.run_id=v_work.run_id)))
    OR EXISTS(SELECT 1 FROM core.wait_requirements WHERE tenant_id=v_work.tenant_id
      AND predecessor_work_item_id=v_work.work_item_id AND continuation='pending') INTO v_waiting;
  UPDATE core.work_attempts SET lifecycle='parked',version=version+1,updated_at=core.now()
    WHERE tenant_id=v_attempt.tenant_id AND attempt_id=p_attempt_id;
  IF v_waiting THEN
    UPDATE core.work_items SET lifecycle='parked',current_attempt_id=NULL,version=version+1,updated_at=core.now()
      WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id;
    UPDATE core.queue_dispatches SET lifecycle='obsolete' WHERE tenant_id=v_work.tenant_id AND dispatch_id=v_attempt.dispatch_id;
  ELSE
    UPDATE core.work_items SET lifecycle='queued',current_attempt_id=NULL,generation=generation+1,version=version+1,updated_at=core.now()
      WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id;
  END IF;
  PERFORM core.append_work_shape_attributed_event(v_work.tenant_id,gen_random_uuid(),'work.parked',
    jsonb_build_object('workItemId',v_work.work_item_id,'dispatchId',v_attempt.dispatch_id,
      'attemptId',p_attempt_id,'checkpointId',v_checkpoint.checkpoint_id,'waiting',v_waiting,'executionId',v_execution),
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,v_execution,NULL,NULL,NULL);
  RETURN jsonb_build_object('attemptId',p_attempt_id,'lifecycle','parked','checkpointId',v_checkpoint.checkpoint_id,'waiting',v_waiting);
END $$;

CREATE OR REPLACE FUNCTION core.cmd_park_attempt(p_attempt uuid,p_generation integer,p_checkpoint uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb; v_request uuid; v_tenant uuid; v_work uuid;
BEGIN
  v_result:=core.cmd_park_attempt_before_human_decision(p_attempt,p_generation,p_checkpoint);
  v_request:=core.human_decision_for_park(p_attempt);
  IF v_request IS NOT NULL THEN v_result:=v_result||jsonb_build_object('humanDecision',core.wake_human_decision(v_request)); END IF;
  SELECT tenant_id,work_item_id INTO v_tenant,v_work FROM core.work_attempts WHERE attempt_id=p_attempt;
  PERFORM core.continue_wait_work(v_tenant,v_work);
  RETURN v_result;
END $$;

CREATE OR REPLACE FUNCTION core.queue_park_attempt(p_attempt uuid,p_generation integer,p_token text,p_checkpoint uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb; v_request uuid; v_tenant uuid; v_work uuid;
BEGIN
  v_result:=core.queue_park_attempt_before_human_decision(p_attempt,p_generation,p_token,p_checkpoint);
  v_request:=core.human_decision_for_park(p_attempt);
  IF v_request IS NOT NULL THEN v_result:=v_result||jsonb_build_object('humanDecision',core.wake_human_decision(v_request)); END IF;
  SELECT tenant_id,work_item_id INTO v_tenant,v_work FROM core.work_attempts WHERE attempt_id=p_attempt;
  PERFORM core.continue_wait_work(v_tenant,v_work);
  RETURN v_result;
END $$;

-- An explicit resume racing automatic delivery observes its existing successor.
-- Existing ACL, idempotency and case participation are still mandatory.
ALTER FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea) RENAME TO cmd_resume_task_before_continuation;
REVOKE ALL ON FUNCTION core.cmd_resume_task_before_continuation(uuid,uuid,uuid,text,bytea) FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE FUNCTION core.cmd_resume_task(p_work uuid,p_dispatch uuid,p_task uuid,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_work core.work_items; v_count integer; v_result jsonb; v_case uuid;
BEGIN
  PERFORM core.require_scope('tenant');
  v_result:=core.claim_idempotency(core.current_tenant_id(),core.current_principal_id(),'tasks.resume',p_key,p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  SELECT case_id INTO v_case FROM core.tasks WHERE tenant_id=core.current_tenant_id() AND task_id=p_task;
  PERFORM core.require_case_participant(v_case);
  SELECT count(*) INTO v_count FROM core.work_items work WHERE work.tenant_id=core.current_tenant_id()
    AND work.task_id=p_task AND work.lifecycle IN ('queued','claimed')
    AND EXISTS(SELECT 1 FROM core.wait_requirements r WHERE r.tenant_id=work.tenant_id AND r.successor_work_item_id=work.work_item_id);
  IF v_count=1 THEN
    SELECT work.* INTO v_work FROM core.work_items work WHERE work.tenant_id=core.current_tenant_id()
      AND work.task_id=p_task AND work.lifecycle IN ('queued','claimed')
      AND EXISTS(SELECT 1 FROM core.wait_requirements r WHERE r.tenant_id=work.tenant_id AND r.successor_work_item_id=work.work_item_id) FOR SHARE NOWAIT;
    v_result:=jsonb_strip_nulls(jsonb_build_object('workItemId',v_work.work_item_id,'parentShape',v_work.parent_shape,
      'runId',v_work.run_id,'caseId',v_work.case_id,'taskId',v_work.task_id,'rootWorkItemId',v_work.root_work_item_id,
      'supersedesWorkItemId',v_work.supersedes_work_item_id,'checkpointId',v_work.resume_checkpoint_id,
      'priorExecutionId',v_work.prior_execution_id,'dispatchId',(SELECT dispatch_id FROM core.queue_dispatches
        WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id ORDER BY generation LIMIT 1)));
    PERFORM core.finish_idempotency(core.current_tenant_id(),core.current_principal_id(),'tasks.resume',p_key,200,v_result,'work',v_work.work_item_id);
    RETURN v_result;
  END IF;
  RETURN core.cmd_resume_task_before_continuation(p_work,p_dispatch,p_task,p_key,p_hash);
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','resume changing');
END $$;
ALTER FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_resume_task(uuid,uuid,uuid,text,bytea) TO agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.recheck_reconciled_wait_work() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_work record;
BEGIN
  IF OLD.lifecycle IN ('dispatching','unknown','reconciliation_required')
    AND NEW.lifecycle IN ('succeeded','failed','cancelled','rejected') THEN
    FOR v_work IN SELECT DISTINCT work.work_item_id FROM core.work_items work
      JOIN core.wait_requirements requirement ON requirement.tenant_id=work.tenant_id
        AND requirement.predecessor_work_item_id=work.work_item_id
      WHERE work.tenant_id=NEW.tenant_id AND work.lifecycle='parked'
        AND requirement.continuation='pending'
        AND (work.case_id=NEW.case_id OR work.prior_execution_id=NEW.execution_id)
      ORDER BY work.work_item_id LOOP
      PERFORM core.continue_wait_work(NEW.tenant_id,v_work.work_item_id);
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.recheck_reconciled_wait_work() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.recheck_reconciled_wait_work() FROM PUBLIC;
CREATE TRIGGER recheck_reconciled_wait_work AFTER UPDATE OF lifecycle ON core.actions
  FOR EACH ROW EXECUTE FUNCTION core.recheck_reconciled_wait_work();

-- A protected service, not its caller, materializes review from canonical work.
-- An earlier exact receipt remains reusable; different cumulative reviews wait
-- for the next claimed successor, preserving the one-request-per-work contract.
CREATE FUNCTION core.ensure_universal_policy_review(p_action core.actions,p_operation text,
  p_payload bytea,p_reviewer uuid,p_expires timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_work core.work_items; v_attempt core.work_attempts; v_execution uuid;
  v_origin uuid; v_existing core.human_decision_requests; v_installation uuid;
  v_version uuid; v_manifest bytea; v_packages jsonb; v_wait uuid:=gen_random_uuid();
  v_attention uuid:=gen_random_uuid(); v_request uuid:=gen_random_uuid(); v_processing uuid; v_routes integer;
BEGIN
  SELECT * INTO v_existing FROM core.human_decision_requests WHERE tenant_id=p_action.tenant_id
    AND operation_id=p_operation AND payload_sha256=p_payload AND authorized_decider_id=p_reviewer
    ORDER BY created_at DESC LIMIT 1;
  IF v_existing.request_id IS NOT NULL THEN RETURN v_existing.request_id; END IF;
  IF p_operation IS NULL OR p_operation!~'^[a-z][a-z0-9._-]{1,127}$' OR octet_length(p_payload) IS DISTINCT FROM 32
    OR p_expires IS NULL OR p_expires<=core.now() OR p_expires>core.now()+interval '30 days'
    OR NOT core.human_decider_authorized(p_action.tenant_id,p_reviewer) THEN
    PERFORM core.fail_closed('validation_failed','universal review definition'); END IF;
  SELECT attempt.work_item_id INTO v_origin FROM core.executions execution
    JOIN core.work_attempts attempt USING(tenant_id,attempt_id)
    WHERE execution.tenant_id=p_action.tenant_id AND execution.execution_id=p_action.execution_id;
  IF v_origin IS NULL THEN PERFORM core.fail_closed('validation_failed','review execution required'); END IF;
  WITH RECURSIVE lineage AS (
    SELECT work_item_id,0 AS depth FROM core.work_items WHERE tenant_id=p_action.tenant_id AND work_item_id=v_origin
    UNION ALL SELECT child.work_item_id,parent.depth+1 FROM core.work_items child JOIN lineage parent
      ON child.supersedes_work_item_id=parent.work_item_id WHERE child.tenant_id=p_action.tenant_id AND parent.depth<64)
    SELECT work.* INTO v_work FROM core.work_items work JOIN lineage USING(work_item_id)
    WHERE work.tenant_id=p_action.tenant_id AND work.lifecycle='claimed'
      AND NOT EXISTS(SELECT 1 FROM core.work_items child WHERE child.tenant_id=work.tenant_id AND child.supersedes_work_item_id=work.work_item_id)
    FOR UPDATE OF work NOWAIT;
  IF v_work.work_item_id IS NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_existing FROM core.human_decision_requests WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id;
  IF v_existing.request_id IS NOT NULL THEN RETURN NULL; END IF;
  SELECT * INTO v_attempt FROM core.work_attempts WHERE tenant_id=v_work.tenant_id
    AND attempt_id=v_work.current_attempt_id AND lifecycle='active' AND generation=v_work.generation;
  v_execution:=core.latest_attempt_execution_id(v_work.tenant_id,v_attempt.attempt_id);
  IF v_attempt.attempt_id IS NULL OR v_execution IS NULL OR v_attempt.worker_principal_id=p_reviewer THEN
    PERFORM core.fail_closed('permission_denied','universal review proposer'); END IF;
  IF v_work.run_id IS NOT NULL THEN
    SELECT installation_id,version_id INTO v_installation,v_version FROM core.runs
      WHERE tenant_id=v_work.tenant_id AND run_id=v_work.run_id AND lifecycle IN ('accepted','queued','running','waiting') FOR SHARE NOWAIT;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.run_module_dependencies WHERE tenant_id=v_work.tenant_id AND run_id=v_work.run_id;
  ELSE
    SELECT count(*),min(installation.installation_id::text)::uuid,min(installation.version_id::text)::uuid
      INTO v_routes,v_installation,v_version FROM core.agent_deployments deployment
      JOIN core.agent_installations installation USING(tenant_id,installation_id)
      WHERE deployment.tenant_id=v_work.tenant_id AND deployment.pool_id=v_work.pool_id
        AND deployment.status='active' AND installation.status='active' AND deployment.version_id=installation.version_id;
    IF v_routes<>1 THEN PERFORM core.fail_closed('ambiguous_route','universal review cohort'); END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.agent_installation_modules WHERE tenant_id=v_work.tenant_id AND installation_id=v_installation;
  END IF;
  SELECT manifest_sha256 INTO v_manifest FROM core.agent_versions WHERE version_id=v_version AND status='published';
  IF v_manifest IS NULL THEN PERFORM core.fail_closed('version_conflict','universal review cohort'); END IF;
  SELECT processing_id INTO v_processing FROM core.processing_items WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id AND state='processing';
  INSERT INTO core.waits(tenant_id,wait_id,case_id,task_id,run_id,kind,due_at,mandatory,lifecycle)
    VALUES(v_work.tenant_id,v_wait,v_work.case_id,v_work.task_id,v_work.run_id,'human',p_expires,true,'pending');
  INSERT INTO core.attention_items(tenant_id,attention_id,case_id,run_id,reason,lifecycle)
    VALUES(v_work.tenant_id,v_attention,v_work.case_id,v_work.run_id,'universal policy review: '||p_operation,'open');
  INSERT INTO core.human_decision_requests(tenant_id,request_id,work_item_id,attempt_id,generation,
    continuation_attempt_id,continuation_generation,run_id,case_id,task_id,operation_id,stable_key,request_sha256,
    payload_sha256,authorized_decider_id,expires_at,installation_id,agent_version_id,agent_manifest_sha256,
    package_pins,package_pins_sha256,wait_id,attention_id,successor_work_item_id,successor_dispatch_id,processing_id)
    VALUES(v_work.tenant_id,v_request,v_work.work_item_id,v_attempt.attempt_id,v_work.generation,
      v_attempt.attempt_id,v_work.generation,v_work.run_id,v_work.case_id,v_work.task_id,p_operation,
      'universal-review:'||p_operation,sha256(convert_to(p_operation||encode(p_payload,'hex')||p_reviewer::text,'UTF8')),
      p_payload,p_reviewer,p_expires,v_installation,v_version,v_manifest,v_packages,sha256(convert_to(v_packages::text,'UTF8')),
      v_wait,v_attention,gen_random_uuid(),gen_random_uuid(),v_processing);
  RETURN v_request;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','universal review changing');
END $$;
ALTER FUNCTION core.ensure_universal_policy_review(core.actions,text,bytea,uuid,timestamptz) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.ensure_universal_policy_review(core.actions,text,bytea,uuid,timestamptz) FROM PUBLIC;

UPDATE core.component_versions SET version='000209__automatic_wait_rechecks',recorded_at=clock_timestamp() WHERE component='schema';
