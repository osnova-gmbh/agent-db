-- A requirement and the work it wakes are durable, separate facts. A wake is
-- a request to recheck authority, never a financial authorization or approval.
CREATE TABLE core.wait_requirements (
  tenant_id uuid NOT NULL,
  requirement_id uuid NOT NULL,
  wait_id uuid NOT NULL,
  predecessor_work_item_id uuid NOT NULL,
  purpose text NOT NULL CHECK (purpose ~ '^[a-z][a-z0-9._-]{0,127}$'),
  commitment bytea NOT NULL CHECK (octet_length(commitment)=32),
  response jsonb NOT NULL CHECK (jsonb_typeof(response)='object'
    AND response->>'action' IS NOT NULL AND response->>'action' IN ('recheck','escalate') AND octet_length(response::text)<=8192),
  settlement text NOT NULL DEFAULT 'pending'
    CHECK (settlement IN ('pending','satisfied','expired','cancelled')),
  continuation text NOT NULL DEFAULT 'pending'
    CHECK (continuation IN ('pending','continued','cancelled','escalated')),
  successor_work_item_id uuid,
  successor_dispatch_id uuid,
  attention_id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id,requirement_id),
  UNIQUE (tenant_id,wait_id,purpose),
  FOREIGN KEY (tenant_id,wait_id) REFERENCES core.waits(tenant_id,wait_id),
  FOREIGN KEY (tenant_id,predecessor_work_item_id) REFERENCES core.work_items(tenant_id,work_item_id),
  FOREIGN KEY (tenant_id,successor_work_item_id) REFERENCES core.work_items(tenant_id,work_item_id),
  FOREIGN KEY (tenant_id,successor_dispatch_id) REFERENCES core.queue_dispatches(tenant_id,dispatch_id)
);
ALTER TABLE core.wait_requirements OWNER TO agentdb_owner;
REVOKE ALL ON core.wait_requirements FROM PUBLIC;
GRANT SELECT ON core.wait_requirements TO agentdb_api,agentdb_coordinator;
SELECT core.apply_forced_rls('core.wait_requirements');
CREATE POLICY wait_requirements_isolation ON core.wait_requirements
  USING (current_user='agentdb_owner' OR core.tenant_visible(tenant_id))
  WITH CHECK (current_user='agentdb_owner' OR core.tenant_visible(tenant_id));
CREATE INDEX wait_requirements_predecessor ON core.wait_requirements(tenant_id,predecessor_work_item_id);

ALTER TABLE core.human_decision_requests ADD COLUMN recheck_wait_id uuid;
ALTER TABLE core.human_decision_requests ADD CONSTRAINT human_decision_recheck_wait_fk
  FOREIGN KEY (tenant_id,recheck_wait_id) REFERENCES core.waits(tenant_id,wait_id);
CREATE FUNCTION core.cancel_human_decision_recheck(p_tenant uuid,p_request uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_request core.human_decision_requests;
BEGIN
  SELECT * INTO v_request FROM core.human_decision_requests WHERE tenant_id=p_tenant AND request_id=p_request;
  UPDATE core.waits SET lifecycle='cancelled',version=version+1,updated_at=core.now()
    WHERE tenant_id=p_tenant AND wait_id=v_request.recheck_wait_id AND lifecycle='pending';
  UPDATE core.timers SET lifecycle='cancelled' WHERE tenant_id=p_tenant
    AND wait_id=v_request.recheck_wait_id AND lifecycle='scheduled';
  IF v_request.case_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM core.waits WHERE tenant_id=p_tenant
    AND case_id=v_request.case_id AND lifecycle='pending') THEN
    PERFORM 1 FROM core.cases WHERE tenant_id=p_tenant AND case_id=v_request.case_id FOR UPDATE NOWAIT;
    UPDATE core.cases SET lifecycle='open',version=version+1,updated_at=core.now()
      WHERE tenant_id=p_tenant AND case_id=v_request.case_id AND lifecycle='waiting';
  END IF;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','review recheck parent changing');
END $$;
ALTER FUNCTION core.cancel_human_decision_recheck(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cancel_human_decision_recheck(uuid,uuid) FROM PUBLIC;
ALTER FUNCTION core.close_human_decision(uuid,uuid,text) RENAME TO close_human_decision_before_recheck;
REVOKE ALL ON FUNCTION core.close_human_decision_before_recheck(uuid,uuid,text) FROM PUBLIC;
CREATE FUNCTION core.close_human_decision(p_tenant uuid,p_request uuid,p_state text)
RETURNS core.human_decision_requests LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_request core.human_decision_requests;
BEGIN
  v_request:=core.close_human_decision_before_recheck(p_tenant,p_request,p_state);
  PERFORM core.cancel_human_decision_recheck(p_tenant,p_request);
  RETURN v_request;
END $$;
ALTER FUNCTION core.close_human_decision(uuid,uuid,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.close_human_decision(uuid,uuid,text) FROM PUBLIC;

-- Only server-owned commands call this helper; clients cannot bind arbitrary
-- work or manufacture evidence. Retries must preserve the exact requirement.
CREATE FUNCTION core.register_wait_requirement(p_tenant uuid,p_requirement uuid,
  p_wait uuid,p_work uuid,p_purpose text,p_commitment bytea,p_response jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_wait core.waits; v_work core.work_items; v_prior core.wait_requirements;
BEGIN
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=p_tenant
    AND work_item_id=p_work FOR UPDATE NOWAIT;
  SELECT * INTO v_wait FROM core.waits WHERE tenant_id=p_tenant AND wait_id=p_wait;
  IF v_work.work_item_id IS NULL OR v_wait.wait_id IS NULL
    OR v_work.lifecycle NOT IN ('queued','claimed','parked')
    OR (v_wait.run_id IS NOT NULL AND v_wait.run_id IS DISTINCT FROM v_work.run_id)
    OR (v_wait.case_id IS NOT NULL AND v_wait.case_id IS DISTINCT FROM v_work.case_id)
    OR (v_wait.task_id IS NOT NULL AND v_wait.task_id IS DISTINCT FROM v_work.task_id) THEN
    PERFORM core.fail_closed('validation_failed','requirement lineage'); END IF;
  INSERT INTO core.wait_requirements(tenant_id,requirement_id,wait_id,
    predecessor_work_item_id,purpose,commitment,response,settlement)
    VALUES(p_tenant,p_requirement,p_wait,p_work,p_purpose,p_commitment,p_response,v_wait.lifecycle)
    ON CONFLICT DO NOTHING;
  SELECT * INTO v_prior FROM core.wait_requirements WHERE tenant_id=p_tenant
    AND requirement_id=p_requirement;
  IF v_prior.wait_id IS DISTINCT FROM p_wait OR v_prior.predecessor_work_item_id IS DISTINCT FROM p_work
    OR v_prior.purpose IS DISTINCT FROM p_purpose OR v_prior.commitment IS DISTINCT FROM p_commitment
    OR v_prior.response IS DISTINCT FROM p_response THEN
    PERFORM core.fail_closed('idempotency_conflict','requirement identity'); END IF;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','requirement work changing');
END $$;
ALTER FUNCTION core.register_wait_requirement(uuid,uuid,uuid,uuid,text,bytea,jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.register_wait_requirement(uuid,uuid,uuid,uuid,text,bytea,jsonb) FROM PUBLIC;

-- Capture the exact queued/live leaf before a wait can expire. Historical resolved
-- waits are never guessed from a later park, avoiding unrelated resurrection.
CREATE FUNCTION core.capture_wait_requirement() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_work uuid; v_count integer;
BEGIN
  SELECT count(*),min(work.work_item_id::text)::uuid INTO v_count,v_work
    FROM core.work_items work WHERE work.tenant_id=NEW.tenant_id
      AND work.lifecycle IN ('queued','claimed','parked')
      AND (NEW.run_id IS NULL OR work.run_id=NEW.run_id)
      AND (NEW.case_id IS NULL OR work.case_id=NEW.case_id)
      AND (NEW.task_id IS NULL OR work.task_id=NEW.task_id)
      AND NOT EXISTS(SELECT 1 FROM core.work_items child
        WHERE child.tenant_id=work.tenant_id AND child.supersedes_work_item_id=work.work_item_id);
  IF v_count>1 THEN PERFORM core.fail_closed('ambiguous_route','wait continuation leaf'); END IF;
  IF v_count=1 THEN
    PERFORM core.register_wait_requirement(NEW.tenant_id,NEW.wait_id,NEW.wait_id,v_work,
      'wait.resume',sha256(convert_to(NEW.wait_id::text,'UTF8')),'{"action":"recheck"}'::jsonb);
  END IF;
  RETURN NEW;
END $$;
ALTER FUNCTION core.capture_wait_requirement() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.capture_wait_requirement() FROM PUBLIC;
CREATE TRIGGER capture_wait_requirement AFTER INSERT ON core.waits
  FOR EACH ROW EXECUTE FUNCTION core.capture_wait_requirement();

CREATE FUNCTION core.accepted_human_decision_receipt(p_tenant uuid,p_request uuid,
  p_payload bytea,p_operation text,p_decider uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM core.human_decision_requests request
   JOIN core.human_decision_receipts receipt USING(tenant_id,request_id)
   JOIN core.work_attempts origin ON origin.tenant_id=request.tenant_id AND origin.attempt_id=request.attempt_id
   JOIN core.agent_installations installation ON installation.tenant_id=request.tenant_id
     AND installation.installation_id=request.installation_id
   WHERE request.tenant_id=p_tenant AND request.request_id=p_request
     AND request.operation_id=p_operation AND request.payload_sha256=p_payload
     AND request.authorized_decider_id=p_decider AND receipt.decider_id=p_decider
     AND request.state IN ('approved','continued') AND receipt.decided_at<=request.expires_at
     AND receipt.decision='approve' AND receipt.payload_sha256=request.payload_sha256
     AND receipt.agent_version_id=request.agent_version_id
     AND receipt.package_pins_sha256=request.package_pins_sha256
     AND receipt.decider_id<>origin.worker_principal_id
     AND receipt.decider_id<>installation.agent_principal_id
     AND core.human_decider_authorized(p_tenant,p_decider));
$$;
ALTER FUNCTION core.accepted_human_decision_receipt(uuid,uuid,bytea,text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.accepted_human_decision_receipt(uuid,uuid,bytea,text,uuid) FROM PUBLIC;

CREATE FUNCTION core.validate_wait_continuation(p_work core.work_items)
RETURNS core.checkpoints LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_checkpoint core.checkpoints; v_attempt core.work_attempts;
BEGIN
  PERFORM core.require_active_tenant(p_work.tenant_id);
  IF p_work.run_id IS NOT NULL THEN
    PERFORM 1 FROM core.runs WHERE tenant_id=p_work.tenant_id AND run_id=p_work.run_id
      AND lifecycle IN ('accepted','queued','running','waiting') FOR SHARE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal run'); END IF;
  END IF;
  IF p_work.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.cases WHERE tenant_id=p_work.tenant_id AND case_id=p_work.case_id
      AND lifecycle IN ('open','waiting') FOR UPDATE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal case'); END IF;
    PERFORM 1 FROM core.tasks WHERE tenant_id=p_work.tenant_id AND task_id=p_work.task_id
      AND lifecycle IN ('ready','in_progress','waiting') FOR UPDATE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal task'); END IF;
  END IF;
  IF EXISTS(SELECT 1 FROM core.waits wait WHERE wait.tenant_id=p_work.tenant_id AND wait.lifecycle='pending' AND wait.mandatory
    AND ((p_work.case_id IS NOT NULL AND wait.case_id=p_work.case_id AND (wait.task_id IS NULL OR wait.task_id=p_work.task_id))
      OR (p_work.case_id IS NULL AND wait.run_id=p_work.run_id))) THEN
    PERFORM core.fail_closed('completion_requirements_unmet','mandatory wait changed'); END IF;
  SELECT * INTO v_checkpoint FROM core.checkpoints WHERE tenant_id=p_work.tenant_id
    AND checkpoint_id=p_work.resume_checkpoint_id AND format_version=2;
  SELECT * INTO v_attempt FROM core.work_attempts WHERE tenant_id=p_work.tenant_id
    AND attempt_id=v_checkpoint.attempt_id AND work_item_id=p_work.work_item_id AND lifecycle='parked';
  IF v_attempt.attempt_id IS NULL OR v_checkpoint.execution_id IS DISTINCT FROM p_work.prior_execution_id
    OR v_checkpoint.execution_id IS DISTINCT FROM core.latest_attempt_execution_id(p_work.tenant_id,v_attempt.attempt_id)
    OR v_checkpoint.checkpoint_id IS DISTINCT FROM (SELECT checkpoint_id FROM core.checkpoints
      WHERE tenant_id=p_work.tenant_id AND attempt_id=v_attempt.attempt_id
      ORDER BY created_at DESC,checkpoint_id DESC LIMIT 1) THEN
    PERFORM core.fail_closed('completion_requirements_unmet','continuation checkpoint'); END IF;
  PERFORM core.validate_checkpoint_v2_payload(v_checkpoint.payload);
  PERFORM 1 FROM core.queue_dispatches WHERE tenant_id=p_work.tenant_id
    AND dispatch_id=v_attempt.dispatch_id AND lifecycle='obsolete' FOR UPDATE NOWAIT;
  IF NOT FOUND THEN PERFORM core.fail_closed('completion_requirements_unmet','continuation dispatch'); END IF;
  RETURN v_checkpoint;
END $$;
ALTER FUNCTION core.validate_wait_continuation(core.work_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_wait_continuation(core.work_items) FROM PUBLIC;

CREATE FUNCTION core.materialize_wait_continuation(p_work core.work_items)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_checkpoint core.checkpoints; v_dispatch uuid; v_successor uuid:=gen_random_uuid();
  v_new_dispatch uuid:=gen_random_uuid(); v_requirements jsonb;
BEGIN
  v_checkpoint:=core.validate_wait_continuation(p_work);
  SELECT dispatch_id INTO v_dispatch FROM core.work_attempts WHERE tenant_id=p_work.tenant_id
    AND attempt_id=v_checkpoint.attempt_id;
  SELECT jsonb_agg(jsonb_build_object('requirementId',requirement_id,
    'commitment',encode(commitment,'hex'),'settlement',settlement) ORDER BY requirement_id)
    INTO v_requirements FROM core.wait_requirements WHERE tenant_id=p_work.tenant_id
      AND predecessor_work_item_id=p_work.work_item_id;
  PERFORM core.create_work_with_dispatch(p_work.tenant_id,v_successor,v_new_dispatch,
    p_work.parent_shape,p_work.run_id,p_work.case_id,p_work.task_id,p_work.pool_id,p_work.generation+1,
    p_work.root_work_item_id,p_work.work_item_id,v_dispatch,v_checkpoint.checkpoint_id,
    v_checkpoint.execution_id,jsonb_build_object('requirements',v_requirements,'requiresFreshAuthority',true),'parked');
  UPDATE core.work_items SET lifecycle='settled',settlement_kind='continued',current_attempt_id=NULL,
    version=version+1,updated_at=core.now() WHERE tenant_id=p_work.tenant_id AND work_item_id=p_work.work_item_id;
  PERFORM core.append_work_shape_attributed_event(p_work.tenant_id,gen_random_uuid(),'work.resumed',
    jsonb_build_object('workItemId',v_successor,'dispatchId',v_new_dispatch,
      'rootWorkItemId',p_work.root_work_item_id,'supersedesWorkItemId',p_work.work_item_id,
      'checkpointId',v_checkpoint.checkpoint_id,'priorExecutionId',v_checkpoint.execution_id,
      'requiresFreshAuthority',true),p_work.parent_shape,p_work.run_id,p_work.case_id,p_work.task_id,
    NULL,'wait-continuation:'||p_work.work_item_id::text,NULL,NULL);
  RETURN v_successor;
END $$;
ALTER FUNCTION core.materialize_wait_continuation(core.work_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.materialize_wait_continuation(core.work_items) FROM PUBLIC;

CREATE FUNCTION core.continue_wait_work(p_tenant uuid,p_work uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_work core.work_items; v_request uuid; v_successor uuid; v_requirement core.wait_requirements;
BEGIN
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=p_tenant AND work_item_id=p_work FOR UPDATE NOWAIT;
  UPDATE core.wait_requirements requirement SET settlement=wait.lifecycle FROM core.waits wait
    WHERE requirement.tenant_id=p_tenant AND requirement.predecessor_work_item_id=p_work
      AND wait.tenant_id=requirement.tenant_id AND wait.wait_id=requirement.wait_id;
  IF v_work.lifecycle='dead' OR (v_work.lifecycle='settled' AND v_work.settlement_kind<>'continued') THEN
    UPDATE core.wait_requirements SET continuation='cancelled' WHERE tenant_id=p_tenant
      AND predecessor_work_item_id=p_work AND continuation='pending'; RETURN; END IF;
  IF EXISTS(SELECT 1 FROM core.runs WHERE tenant_id=p_tenant AND run_id=v_work.run_id
      AND lifecycle NOT IN ('accepted','queued','running','waiting'))
    OR EXISTS(SELECT 1 FROM core.cases WHERE tenant_id=p_tenant AND case_id=v_work.case_id AND lifecycle NOT IN ('open','waiting'))
    OR EXISTS(SELECT 1 FROM core.tasks WHERE tenant_id=p_tenant AND task_id=v_work.task_id AND lifecycle NOT IN ('ready','in_progress','waiting')) THEN
    UPDATE core.wait_requirements SET continuation='cancelled' WHERE tenant_id=p_tenant
      AND predecessor_work_item_id=p_work AND continuation='pending'; RETURN; END IF;
  -- Retain eligibility after timer acknowledgement while reconciliation owns
  -- the next wake. A durable wait never licenses another uncertain operation.
  IF v_work.lifecycle='parked' AND EXISTS(SELECT 1 FROM core.actions action WHERE action.tenant_id=p_tenant
    AND (action.case_id=v_work.case_id OR action.execution_id=v_work.prior_execution_id)
    AND action.lifecycle IN ('dispatching','unknown','reconciliation_required')) THEN RETURN; END IF;
  SELECT request_id INTO v_request FROM core.human_decision_requests WHERE tenant_id=p_tenant AND work_item_id=p_work;
  IF v_request IS NOT NULL THEN PERFORM core.wake_human_decision(v_request); END IF;
  SELECT work_item_id INTO v_successor FROM core.work_items WHERE tenant_id=p_tenant AND supersedes_work_item_id=p_work;
  IF v_successor IS NULL AND v_work.lifecycle='parked' AND v_request IS NULL THEN
    IF EXISTS(SELECT 1 FROM core.waits wait WHERE wait.tenant_id=p_tenant AND wait.lifecycle='pending' AND wait.mandatory
      AND ((v_work.case_id IS NOT NULL AND wait.case_id=v_work.case_id AND (wait.task_id IS NULL OR wait.task_id=v_work.task_id))
        OR (v_work.case_id IS NULL AND wait.run_id=v_work.run_id))) THEN RETURN; END IF;
    FOR v_requirement IN SELECT * FROM core.wait_requirements WHERE tenant_id=p_tenant
      AND predecessor_work_item_id=p_work AND settlement<>'pending' AND response->>'action'='escalate'
      ORDER BY requirement_id FOR UPDATE LOOP
      INSERT INTO core.attention_items(tenant_id,attention_id,case_id,run_id,reason,lifecycle)
        VALUES(p_tenant,v_requirement.attention_id,v_work.case_id,v_work.run_id,
          COALESCE(v_requirement.response->>'reason','requirement overdue'),'open') ON CONFLICT DO NOTHING;
      UPDATE core.wait_requirements SET continuation='escalated' WHERE tenant_id=p_tenant AND requirement_id=v_requirement.requirement_id;
    END LOOP;
    IF EXISTS(SELECT 1 FROM core.wait_requirements WHERE tenant_id=p_tenant AND predecessor_work_item_id=p_work AND continuation='escalated') THEN RETURN; END IF;
    IF EXISTS(SELECT 1 FROM core.wait_requirements WHERE tenant_id=p_tenant AND predecessor_work_item_id=p_work AND settlement<>'pending') THEN
      v_successor:=core.materialize_wait_continuation(v_work); END IF;
  END IF;
  IF v_successor IS NOT NULL THEN
    UPDATE core.wait_requirements SET continuation='continued',successor_work_item_id=v_successor,
      successor_dispatch_id=(SELECT dispatch_id FROM core.queue_dispatches WHERE tenant_id=p_tenant AND work_item_id=v_successor ORDER BY generation LIMIT 1)
      WHERE tenant_id=p_tenant AND predecessor_work_item_id=p_work AND continuation='pending';
  END IF;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','wait continuation changing');
END $$;
ALTER FUNCTION core.continue_wait_work(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.continue_wait_work(uuid,uuid) FROM PUBLIC;

ALTER FUNCTION core.append_wait_attributed_event(uuid,uuid,text,jsonb,uuid,uuid,text,text)
  RENAME TO append_wait_attributed_event_before_run_waits;
REVOKE ALL ON FUNCTION core.append_wait_attributed_event_before_run_waits(uuid,uuid,text,jsonb,uuid,uuid,text,text) FROM PUBLIC;
CREATE FUNCTION core.append_wait_attributed_event(p_tenant uuid,p_event uuid,p_type text,
  p_payload jsonb,p_case uuid,p_task uuid,p_key text DEFAULT NULL,p_source text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE v_run uuid;
BEGIN
  IF p_case IS NOT NULL THEN
    PERFORM core.append_wait_attributed_event_before_run_waits(p_tenant,p_event,p_type,p_payload,p_case,p_task,p_key,p_source);
  ELSE
    SELECT run_id INTO v_run FROM core.waits WHERE tenant_id=p_tenant AND wait_id=(p_payload->>'waitId')::uuid;
    IF v_run IS NULL THEN PERFORM core.fail_closed('validation_failed','wait event parent'); END IF;
    PERFORM core.append_work_shape_attributed_event(p_tenant,p_event,p_type,p_payload,
      'run',v_run,NULL,NULL,NULL,p_key,p_source,NULL);
  END IF;
END $$;
ALTER FUNCTION core.append_wait_attributed_event(uuid,uuid,text,jsonb,uuid,uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.append_wait_attributed_event(uuid,uuid,text,jsonb,uuid,uuid,text,text) FROM PUBLIC;

UPDATE core.component_versions SET version='000209__durable_wait_continuations',recorded_at=clock_timestamp() WHERE component='schema';
