-- D11 managed-decision bridge. A processing identity follows one approved D11 successor;
-- worker outcome and tenant requeue cannot bypass an unresolved decision.
ALTER TABLE core.human_decision_requests ADD COLUMN processing_id uuid;
ALTER TABLE core.human_decision_requests ADD CONSTRAINT human_decision_processing_fk
  FOREIGN KEY (tenant_id,processing_id) REFERENCES core.processing_items(tenant_id,processing_id);

CREATE OR REPLACE FUNCTION core.cmd_request_human_decision(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_actor uuid:=core.current_principal_id();
  v_attempt core.work_attempts%ROWTYPE;
  v_origin core.work_attempts%ROWTYPE;
  v_work core.work_items%ROWTYPE;
  v_run core.runs%ROWTYPE;
  v_processing core.processing_items%ROWTYPE;
  v_installation uuid;
  v_version uuid;
  v_manifest bytea;
  v_packages jsonb;
  v_request core.human_decision_requests%ROWTYPE;
  v_recovery_dispatch core.queue_dispatches%ROWTYPE;
  v_decider uuid;
  v_expiry timestamptz;
  v_payload bytea;
  v_replay jsonb;
  v_result jsonb;
  v_routes integer;
  v_route record;
  v_expected_manifest bytea;
BEGIN
  PERFORM core.require_scope('worker');
  IF jsonb_typeof(p)<>'object' OR p->>'operationId' !~ '^[a-z][a-z0-9._-]{1,127}$'
     OR p->>'payloadSha256' !~ '^[0-9a-f]{64}$'
     OR p->>'authorizedDeciderId' !~ '^[0-9a-f-]{36}$'
     OR p->>'expiresAt' IS NULL THEN
    PERFORM core.fail_closed('validation_failed','human decision request');
  END IF;
  v_decider:=(p->>'authorizedDeciderId')::uuid;
  v_expiry:=(p->>'expiresAt')::timestamptz;
  v_payload:=decode(p->>'payloadSha256','hex');
  IF v_expiry>core.now()+interval '30 days' THEN
    PERFORM core.fail_closed('validation_failed','human decision expiry');
  END IF;
  v_attempt:=core.require_current_attempt(
    (p->>'attemptId')::uuid,(p->>'generation')::integer);
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=v_attempt.tenant_id AND work_item_id=v_attempt.work_item_id
   FOR UPDATE;
  IF v_work.lifecycle<>'claimed' OR v_work.current_attempt_id IS DISTINCT FROM v_attempt.attempt_id
     OR v_work.case_id IS NULL AND v_work.run_id IS NULL THEN
    PERFORM core.fail_closed('stale_attempt','human decision work');
  END IF;
  SELECT * INTO v_processing FROM core.processing_items
    WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id FOR UPDATE;
  IF v_processing.processing_id IS NOT NULL AND
     (v_processing.state<>'processing'
      OR v_processing.dispatch_id IS DISTINCT FROM v_attempt.dispatch_id
      OR v_processing.run_id IS DISTINCT FROM v_work.run_id) THEN
    PERFORM core.fail_closed('stale_attempt','managed decision processing');
  END IF;
  IF NOT core.human_decider_authorized(v_attempt.tenant_id,v_decider)
     OR v_decider=v_actor THEN
    PERFORM core.fail_closed('permission_denied','human decider');
  END IF;
  IF v_work.run_id IS NOT NULL THEN
    SELECT * INTO v_run FROM core.runs
     WHERE tenant_id=v_work.tenant_id AND run_id=v_work.run_id FOR SHARE NOWAIT;
    IF v_run.run_id IS NULL OR v_run.lifecycle NOT IN ('accepted','queued','running','waiting') THEN
      PERFORM core.fail_closed('invalid_transition','terminal run');
    END IF;
    v_installation:=v_run.installation_id;
    v_version:=v_run.version_id;
  ELSE
    v_routes:=0;
    FOR v_route IN
      SELECT installation.installation_id,installation.version_id,
        installation.manifest_sha256
      FROM core.agent_deployments deployment
      JOIN core.agent_installations installation
        ON installation.tenant_id=deployment.tenant_id
       AND installation.installation_id=deployment.installation_id
      JOIN core.deployment_pools pool ON pool.pool_id=deployment.pool_id
      JOIN core.pool_workers worker ON worker.pool_id=deployment.pool_id
      WHERE deployment.tenant_id=v_work.tenant_id
        AND deployment.pool_id=v_work.pool_id
        AND deployment.status='active' AND installation.status='active'
        AND pool.status='active' AND worker.status='active'
        AND worker.principal_id=v_actor
        AND deployment.version_id=installation.version_id
        AND pool.version_id=installation.version_id
        AND deployment.definition_id=installation.definition_id
        AND pool.definition_id=installation.definition_id
        AND pool.executable_sha256=installation.executable_sha256
        AND pool.manifest_sha256=installation.manifest_sha256
      FOR SHARE OF deployment,installation,pool,worker NOWAIT
    LOOP
      v_routes:=v_routes+1;
      v_installation:=v_route.installation_id;
      v_version:=v_route.version_id;
      v_expected_manifest:=v_route.manifest_sha256;
    END LOOP;
    IF v_routes IS DISTINCT FROM 1 THEN
      PERFORM core.fail_closed('ambiguous_route','human decision task cohort');
    END IF;
  END IF;
  SELECT manifest_sha256 INTO v_manifest FROM core.agent_versions
   WHERE version_id=v_version AND status='published';
  IF v_manifest IS NULL OR
     (v_expected_manifest IS NOT NULL AND v_manifest IS DISTINCT FROM v_expected_manifest) THEN
    PERFORM core.fail_closed('version_conflict','human decision agent pin');
  END IF;
  IF v_work.run_id IS NOT NULL THEN
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,
      'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.run_module_dependencies
     WHERE tenant_id=v_work.tenant_id AND run_id=v_work.run_id;
  ELSE
    SELECT COALESCE(jsonb_agg(jsonb_build_object('moduleKey',module_key,
      'version',version,'artifactSha256',artifact_sha256) ORDER BY module_key),'[]'::jsonb)
      INTO v_packages FROM core.agent_installation_modules
     WHERE tenant_id=v_work.tenant_id AND installation_id=v_installation;
  END IF;
  IF v_work.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.cases WHERE tenant_id=v_work.tenant_id
      AND case_id=v_work.case_id AND lifecycle IN ('open','waiting') FOR UPDATE NOWAIT;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal case'); END IF;
    IF v_work.task_id IS NOT NULL THEN
      PERFORM 1 FROM core.tasks WHERE tenant_id=v_work.tenant_id
        AND task_id=v_work.task_id AND lifecycle IN ('ready','in_progress','waiting')
        FOR UPDATE NOWAIT;
      IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','terminal task'); END IF;
    END IF;
  END IF;
  v_replay:=core.claim_idempotency(NULL,v_actor,'human.decision.request',p_key,p_hash);
  IF v_replay IS NOT NULL THEN RETURN v_replay; END IF;
  SELECT * INTO v_request FROM core.human_decision_requests
   WHERE tenant_id=v_work.tenant_id AND work_item_id=v_work.work_item_id FOR UPDATE;
  IF v_request.request_id IS NOT NULL THEN
    IF v_request.operation_id IS DISTINCT FROM p->>'operationId'
       OR v_request.payload_sha256 IS DISTINCT FROM v_payload
       OR v_request.authorized_decider_id IS DISTINCT FROM v_decider
       OR v_request.expires_at IS DISTINCT FROM v_expiry
       OR v_request.installation_id IS DISTINCT FROM v_installation
       OR v_request.agent_version_id IS DISTINCT FROM v_version
       OR v_request.agent_manifest_sha256 IS DISTINCT FROM v_manifest
        OR v_request.package_pins IS DISTINCT FROM v_packages
        OR v_request.processing_id IS DISTINCT FROM v_processing.processing_id THEN
      PERFORM core.fail_closed('idempotency_conflict','human decision identity');
    END IF;
    IF v_request.attempt_id = v_attempt.attempt_id THEN
      IF v_request.stable_key IS DISTINCT FROM p_key
         OR v_request.request_sha256 IS DISTINCT FROM p_hash THEN
        PERFORM core.fail_closed('idempotency_conflict','human decision origin key');
      END IF;
    ELSE
      IF v_request.state IN ('continued','cancelled') THEN
        PERFORM core.fail_closed('invalid_transition','human decision closed');
      END IF;
      IF v_request.processing_id IS NULL THEN
        -- Ordinary D11 replacement remains the same pg-boss job retry.
        SELECT * INTO v_origin FROM core.work_attempts
         WHERE tenant_id=v_request.tenant_id AND attempt_id=v_request.attempt_id;
        IF v_origin.lifecycle IS DISTINCT FROM 'expired'
           OR v_origin.work_item_id IS DISTINCT FROM v_attempt.work_item_id
           OR v_origin.dispatch_id IS DISTINCT FROM v_attempt.dispatch_id
           OR v_origin.pgboss_job_id IS NULL
           OR v_origin.pgboss_retry_count IS NULL
           OR v_attempt.pgboss_job_id IS NULL
           OR v_attempt.pgboss_retry_count IS NULL
           OR v_origin.pgboss_job_id IS DISTINCT FROM v_attempt.pgboss_job_id
           OR v_origin.pgboss_retry_count >= v_attempt.pgboss_retry_count
           OR v_request.generation >= v_attempt.generation THEN
          PERFORM core.fail_closed('stale_attempt','human decision replacement');
        END IF;
      ELSE
        -- A pg-boss retry keeps its job and dispatch. Managed lease expiry
        -- instead schedules a new dispatch. In either case the previous
        -- continuation must be expired and the new claim must advance it.
        SELECT * INTO v_origin FROM core.work_attempts
         WHERE tenant_id=v_request.tenant_id
           AND attempt_id=v_request.continuation_attempt_id;
        SELECT * INTO v_recovery_dispatch FROM core.queue_dispatches
         WHERE tenant_id=v_request.tenant_id
           AND dispatch_id=v_attempt.dispatch_id;
        IF v_origin.lifecycle IS DISTINCT FROM 'expired'
           OR v_origin.work_item_id IS DISTINCT FROM v_attempt.work_item_id
           OR v_recovery_dispatch.work_item_id IS DISTINCT FROM v_attempt.work_item_id
           OR v_request.continuation_generation >= v_attempt.generation
           OR (
             (v_origin.dispatch_id=v_attempt.dispatch_id
               AND v_origin.pgboss_job_id IS NOT NULL
               AND v_origin.pgboss_retry_count IS NOT NULL
               AND v_origin.pgboss_job_id=v_attempt.pgboss_job_id
               AND v_attempt.pgboss_retry_count IS NOT NULL
               AND v_origin.pgboss_retry_count<v_attempt.pgboss_retry_count)
             OR v_recovery_dispatch.supersedes_dispatch_id=v_origin.dispatch_id
           ) IS NOT TRUE THEN
          PERFORM core.fail_closed('stale_attempt','managed decision replacement');
        END IF;
      END IF;
      UPDATE core.human_decision_requests
         SET continuation_attempt_id=v_attempt.attempt_id,
             continuation_generation=v_attempt.generation
       WHERE tenant_id=v_request.tenant_id AND request_id=v_request.request_id
       RETURNING * INTO v_request;
    END IF;
  ELSE
    IF v_expiry<=core.now() THEN
      PERFORM core.fail_closed('validation_failed','human decision expiry');
    END IF;
    v_request.tenant_id:=v_work.tenant_id;
    v_request.request_id:=gen_random_uuid();
    v_request.work_item_id:=v_work.work_item_id;
    v_request.attempt_id:=v_attempt.attempt_id;
    v_request.generation:=v_attempt.generation;
    v_request.continuation_attempt_id:=v_attempt.attempt_id;
    v_request.continuation_generation:=v_attempt.generation;
    v_request.run_id:=v_work.run_id;
    v_request.case_id:=v_work.case_id;
    v_request.task_id:=v_work.task_id;
    v_request.operation_id:=p->>'operationId';
    v_request.stable_key:=p_key;
    v_request.request_sha256:=p_hash;
    v_request.payload_sha256:=v_payload;
    v_request.authorized_decider_id:=v_decider;
    v_request.expires_at:=v_expiry;
    v_request.installation_id:=v_installation;
    v_request.agent_version_id:=v_version;
    v_request.agent_manifest_sha256:=v_manifest;
    v_request.package_pins:=v_packages;
    v_request.package_pins_sha256:=sha256(convert_to(v_packages::text,'UTF8'));
    v_request.wait_id:=gen_random_uuid();
    v_request.attention_id:=gen_random_uuid();
    v_request.successor_work_item_id:=gen_random_uuid();
    v_request.successor_dispatch_id:=gen_random_uuid();
    v_request.processing_id:=v_processing.processing_id;
    INSERT INTO core.waits(tenant_id,wait_id,case_id,task_id,run_id,kind,
      due_at,mandatory,lifecycle)
    VALUES(v_work.tenant_id,v_request.wait_id,v_work.case_id,v_work.task_id,
      v_work.run_id,'human',v_expiry,true,'pending');
    INSERT INTO core.attention_items(tenant_id,attention_id,case_id,run_id,reason,lifecycle)
    VALUES(v_work.tenant_id,v_request.attention_id,v_work.case_id,v_work.run_id,
      'human decision: '||v_request.operation_id,'open');
    INSERT INTO core.human_decision_requests(
      tenant_id,request_id,work_item_id,attempt_id,generation,
      continuation_attempt_id,continuation_generation,run_id,case_id,
      task_id,operation_id,stable_key,request_sha256,payload_sha256,
      authorized_decider_id,expires_at,installation_id,agent_version_id,
      agent_manifest_sha256,package_pins,package_pins_sha256,wait_id,attention_id,
       successor_work_item_id,successor_dispatch_id,processing_id
    ) VALUES (
      v_request.tenant_id,v_request.request_id,v_request.work_item_id,
      v_request.attempt_id,v_request.generation,
      v_request.continuation_attempt_id,v_request.continuation_generation,v_request.run_id,
      v_request.case_id,v_request.task_id,v_request.operation_id,
      v_request.stable_key,v_request.request_sha256,v_request.payload_sha256,
      v_request.authorized_decider_id,v_request.expires_at,v_request.installation_id,
      v_request.agent_version_id,v_request.agent_manifest_sha256,
      v_request.package_pins,v_request.package_pins_sha256,v_request.wait_id,
      v_request.attention_id,v_request.successor_work_item_id,
       v_request.successor_dispatch_id,v_request.processing_id
    ) RETURNING * INTO v_request;
    IF v_work.case_id IS NOT NULL THEN
      UPDATE core.cases SET lifecycle='waiting',version=version+1,updated_at=core.now()
       WHERE tenant_id=v_work.tenant_id AND case_id=v_work.case_id AND lifecycle='open';
      UPDATE core.tasks SET lifecycle='waiting',version=version+1,updated_at=core.now()
       WHERE tenant_id=v_work.tenant_id AND task_id=v_work.task_id
         AND lifecycle='in_progress';
    END IF;
  END IF;
  v_result:=core.human_decision_json(v_request);
  PERFORM core.finish_idempotency(NULL,v_actor,'human.decision.request',p_key,
    201,v_result,'human-decision',v_request.request_id);
  RETURN v_result;
EXCEPTION WHEN lock_not_available THEN
  PERFORM core.fail_closed('version_conflict','human decision parent changing');
END $$;

CREATE OR REPLACE FUNCTION core.queue_park_attempt_unbound(p_attempt uuid,p_generation integer,p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_attempt core.work_attempts%ROWTYPE; v_dispatch core.queue_dispatches%ROWTYPE;
  v_result jsonb; v_new uuid; v_job text; v_delivery record;
  v_processing_exists boolean; v_updated integer;
BEGIN
  PERFORM core.queue_delivery_target(p_attempt,core.current_principal_id(),p_token);
  SELECT * INTO v_attempt FROM core.work_attempts WHERE attempt_id=p_attempt FOR UPDATE;
  IF v_attempt.lifecycle<>'active' OR v_attempt.generation IS DISTINCT FROM p_generation THEN
    PERFORM core.fail_closed('stale_attempt','queue park'); END IF;
  v_result:=core.unmanaged_park_attempt(p_attempt,p_generation);
  SELECT * INTO v_dispatch FROM core.queue_dispatches WHERE tenant_id=v_attempt.tenant_id
    AND dispatch_id=v_attempt.dispatch_id FOR UPDATE;
  SELECT retry_count,retry_limit INTO v_delivery FROM pgboss.job
    WHERE id=v_attempt.pgboss_job_id AND name=v_dispatch.queue_name FOR UPDATE;
  UPDATE core.queue_dispatches SET lifecycle='obsolete'
    WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=v_dispatch.dispatch_id;
  IF (v_result->>'waiting')::boolean THEN
    IF EXISTS(SELECT 1 FROM core.processing_items WHERE tenant_id=v_attempt.tenant_id
      AND work_item_id=v_attempt.work_item_id)
      AND NOT EXISTS(SELECT 1 FROM core.human_decision_requests request
        WHERE request.tenant_id=v_attempt.tenant_id
          AND request.work_item_id=v_attempt.work_item_id
          AND request.continuation_attempt_id=p_attempt
          AND request.processing_id IS NOT NULL
          AND request.state IN ('pending','approved','rejected','expired')) THEN
      PERFORM core.fail_closed('invalid_transition','processing wait requires outcome');
    END IF;
    RETURN v_result;
  END IF;
  IF v_dispatch.pgboss_attempt_base+v_delivery.retry_count+1 >=
      v_dispatch.pgboss_attempt_base+v_delivery.retry_limit+1 THEN
    PERFORM core.fail_closed('invalid_transition','park attempt budget exhausted'); END IF;
  v_new:=gen_random_uuid(); v_job:=core.queue_job_id(v_new);
  INSERT INTO core.queue_dispatches(tenant_id,dispatch_id,work_item_id,queue_name,
    job_id,generation,lifecycle,supersedes_dispatch_id,eligible_at,
    cutover_attempts_consumed,cutover_max_attempts)
    VALUES(v_dispatch.tenant_id,v_new,v_dispatch.work_item_id,v_dispatch.queue_name,
      v_job,v_dispatch.generation+1,'pending',v_dispatch.dispatch_id,core.now(),
      v_dispatch.pgboss_attempt_base+v_delivery.retry_count+1,
      v_dispatch.pgboss_attempt_base+v_delivery.retry_limit+1);
  SELECT EXISTS(SELECT 1 FROM core.processing_items WHERE tenant_id=v_dispatch.tenant_id
    AND work_item_id=v_dispatch.work_item_id) INTO v_processing_exists;
  UPDATE core.processing_items SET dispatch_id=v_new,state='retry',retry_at=NULL,
    attempts=GREATEST(attempts,
      v_dispatch.pgboss_attempt_base+v_delivery.retry_count+1),version=version+1
    WHERE tenant_id=v_dispatch.tenant_id AND dispatch_id=v_dispatch.dispatch_id
      AND work_item_id=v_dispatch.work_item_id AND state='processing';
  GET DIAGNOSTICS v_updated=ROW_COUNT;
  IF v_processing_exists AND v_updated<>1 THEN
    PERFORM core.fail_closed('invalid_transition','processing park state'); END IF;
  PERFORM core.write_outbox_dest(v_dispatch.tenant_id,'queue.publication',
    jsonb_build_object('kind','queue.publication','dispatchId',v_new,'jobId',v_job,
      'queueName',v_dispatch.queue_name,'workItemId',v_dispatch.work_item_id));
  RETURN v_result||jsonb_build_object('successorDispatchId',v_new);
END; $$;

CREATE OR REPLACE FUNCTION core.cmd_park_attempt_before_human_decision(
  p_attempt_id uuid,
  p_generation integer,
  p_checkpoint_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_checkpoint core.checkpoints%ROWTYPE;
  v_result jsonb;
BEGIN
  v_checkpoint := core.require_park_checkpoint(
    p_attempt_id, p_generation, p_checkpoint_id
  );
  IF EXISTS (
    SELECT 1 FROM core.work_attempts
     WHERE attempt_id = p_attempt_id AND pgboss_job_id IS NOT NULL
  ) THEN
    PERFORM core.fail_closed('invalid_transition', 'queue delivery required');
  END IF;
  IF EXISTS(SELECT 1 FROM core.processing_items processing
      JOIN core.work_attempts attempt USING(tenant_id,work_item_id)
      WHERE attempt.attempt_id=p_attempt_id) THEN
    IF NOT EXISTS(SELECT 1 FROM core.human_decision_requests request
      JOIN core.work_attempts attempt ON attempt.tenant_id=request.tenant_id
        AND attempt.work_item_id=request.work_item_id
      WHERE attempt.attempt_id=p_attempt_id
        AND request.continuation_attempt_id=p_attempt_id
        AND request.processing_id IS NOT NULL
        AND request.state IN ('pending','approved','rejected','expired')) THEN
      PERFORM core.fail_closed('invalid_transition','managed decision park required');
    END IF;
  ELSE
    PERFORM core.require_unmanaged_attempt(p_attempt_id);
  END IF;
  v_result := core.unmanaged_park_attempt(p_attempt_id, p_generation);
  PERFORM core.bind_park_resume(
    p_attempt_id, p_checkpoint_id, v_checkpoint.execution_id
  );
  RETURN v_result || jsonb_build_object('priorExecutionId', v_checkpoint.execution_id);
END;
$$;

CREATE OR REPLACE FUNCTION core.human_decision_for_park(p_attempt uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE request core.human_decision_requests%ROWTYPE;
  v_attempt core.work_attempts%ROWTYPE;
BEGIN
  SELECT attempt.* INTO v_attempt FROM core.work_attempts attempt
    WHERE attempt.attempt_id=p_attempt;
  SELECT request_row.* INTO request FROM core.work_attempts attempt
    JOIN core.human_decision_requests request_row
      ON request_row.tenant_id=attempt.tenant_id
     AND request_row.work_item_id=attempt.work_item_id
   WHERE attempt.attempt_id=p_attempt FOR UPDATE OF request_row;
  IF request.request_id IS NULL THEN RETURN NULL; END IF;
  IF request.continuation_attempt_id IS DISTINCT FROM p_attempt THEN
    PERFORM core.fail_closed('stale_attempt','human decision reassertion required');
  END IF;
  IF request.processing_id IS NOT NULL THEN
    UPDATE core.processing_items SET state='paused',attempts=attempts-1,
      reason_code='human_decision_pending',retry_at=NULL,version=version+1
      WHERE tenant_id=request.tenant_id AND processing_id=request.processing_id
        AND work_item_id=request.work_item_id
        AND dispatch_id=v_attempt.dispatch_id AND state='processing' AND attempts>0;
    IF NOT FOUND THEN
      PERFORM core.fail_closed('stale_attempt','managed decision park');
    END IF;
  END IF;
  RETURN request.request_id;
END $$;

-- The D11 wake transaction creates the successor before publication. Rebind the
-- existing processing identity before that transaction commits, so a claim of
-- the successor sees the same source and configuration commitments.
ALTER FUNCTION core.wake_human_decision(uuid)
  RENAME TO wake_human_decision_before_managed;
REVOKE ALL ON FUNCTION core.wake_human_decision_before_managed(uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.wake_human_decision(p_request_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v_result jsonb; v_request core.human_decision_requests%ROWTYPE;
  v_processing core.processing_items%ROWTYPE; v_lifecycle text;
BEGIN
  v_result:=core.wake_human_decision_before_managed(p_request_id);
  SELECT * INTO v_request FROM core.human_decision_requests
    WHERE request_id=p_request_id FOR UPDATE;
  IF v_request.processing_id IS NULL THEN RETURN v_result; END IF;
  SELECT * INTO v_processing FROM core.processing_items
    WHERE tenant_id=v_request.tenant_id AND processing_id=v_request.processing_id
    FOR UPDATE;
  IF v_processing.processing_id IS NULL THEN
    PERFORM core.fail_closed('not_found','managed decision processing');
  END IF;
  IF v_request.state='continued' AND
     v_processing.work_item_id=v_request.work_item_id THEN
    IF v_processing.state<>'paused' THEN
      PERFORM core.fail_closed('invalid_transition','managed decision continuation');
    END IF;
    UPDATE core.processing_items SET
      work_item_id=v_request.successor_work_item_id,
      dispatch_id=v_request.successor_dispatch_id,
      state='queued',reason_code='human_decision_approved',retry_at=NULL,
      awaited_action_id=NULL,version=version+1
      WHERE tenant_id=v_request.tenant_id AND processing_id=v_request.processing_id;
  ELSIF v_request.state IN ('rejected','expired') AND
        v_processing.work_item_id=v_request.work_item_id THEN
    SELECT lifecycle INTO v_lifecycle FROM core.work_items
      WHERE tenant_id=v_request.tenant_id AND work_item_id=v_request.work_item_id;
    IF v_lifecycle='dead' AND v_processing.state='paused' THEN
      UPDATE core.processing_items SET state='review_required',
        reason_code='human_decision_'||v_request.state,retry_at=NULL,
        awaited_action_id=NULL,version=version+1
        WHERE tenant_id=v_request.tenant_id AND processing_id=v_request.processing_id;
    END IF;
  END IF;
  RETURN v_result;
END $$;
ALTER FUNCTION core.wake_human_decision(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.wake_human_decision(uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.cmd_settle_processing_attempt(
  p jsonb, p_key text, p_hash bytea
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v_attempt core.work_attempts%ROWTYPE;
  v_checkpoint core.checkpoints%ROWTYPE;
  v_result jsonb;
  v_actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.require_scope('worker');
  v_result := core.claim_idempotency(NULL,v_actor,'processing.outcome',p_key,p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  v_attempt := core.require_current_attempt(
    (p->>'attemptId')::uuid,(p->>'generation')::integer
  );
  IF EXISTS(SELECT 1 FROM core.processing_items processing
    JOIN core.human_decision_requests request
      ON request.tenant_id=processing.tenant_id
     AND request.processing_id=processing.processing_id
    WHERE processing.tenant_id=v_attempt.tenant_id
      AND processing.work_item_id=v_attempt.work_item_id
      AND request.state<>'continued') THEN
    PERFORM core.fail_closed('completion_requirements_unmet','managed decision unresolved');
  END IF;
  IF p->>'resultArtifactId' IS NULL THEN
    PERFORM core.fail_closed('validation_failed','processing evidence required');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.events event
     WHERE event.tenant_id=v_attempt.tenant_id
       AND event.type_key='execution.evidence'
       AND event.payload->>'attemptId'=v_attempt.attempt_id::text
       AND event.payload->>'artifactId'=p->>'resultArtifactId'
  ) THEN
    PERFORM core.fail_closed('not_found','attempt result evidence');
  END IF;
  IF p->>'checkpointId' IS NOT NULL THEN
    IF p->>'outcome' IS DISTINCT FROM 'paused' THEN
      PERFORM core.fail_closed('validation_failed','checkpoint requires paused outcome');
    END IF;
    v_checkpoint := core.require_park_checkpoint(
      v_attempt.attempt_id,(p->>'generation')::integer,(p->>'checkpointId')::uuid
    );
    UPDATE core.work_items work
       SET resume_checkpoint_id=v_checkpoint.checkpoint_id,
           prior_execution_id=v_checkpoint.execution_id,
           version=work.version+1,updated_at=core.now()
     WHERE work.tenant_id=v_attempt.tenant_id
       AND work.work_item_id=v_attempt.work_item_id
       AND work.current_attempt_id=v_attempt.attempt_id
       AND work.lifecycle='claimed';
    IF NOT FOUND THEN
      PERFORM core.fail_closed('stale_attempt','processing checkpoint binding');
    END IF;
  ELSIF p->>'outcome'='paused' THEN
    UPDATE core.work_items work
       SET resume_checkpoint_id=NULL,prior_execution_id=NULL,
           version=work.version+1,updated_at=core.now()
     WHERE work.tenant_id=v_attempt.tenant_id
       AND work.work_item_id=v_attempt.work_item_id
       AND work.current_attempt_id=v_attempt.attempt_id
       AND (work.resume_checkpoint_id IS NOT NULL OR work.prior_execution_id IS NOT NULL);
  END IF;
  v_result := core.processing_apply_outcome(
    v_attempt,p->>'outcome',p->>'reasonCode',
    (p->>'resultArtifactId')::uuid,false,(p->>'awaitedActionId')::uuid
  );
  PERFORM core.finish_idempotency(
    NULL,v_actor,'processing.outcome',p_key,200,v_result,'attempt',v_attempt.attempt_id
  );
  RETURN v_result;
END; $$;

CREATE OR REPLACE FUNCTION core.cmd_requeue_processing_item(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v core.processing_items; v_previous core.processing_items; v_work core.work_items; v_result jsonb; v_new uuid; v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
BEGIN
 PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
 v_result := core.claim_idempotency(v_tenant,v_actor,'processing.requeue',p_key,p_hash);
 IF v_result IS NOT NULL THEN RETURN v_result; END IF;
 SELECT * INTO v FROM core.processing_items WHERE tenant_id = v_tenant AND processing_id = (p->>'processingId')::uuid FOR UPDATE;
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
 PERFORM core.require_run_permission(v.run_id,'run.cancel');
 v_previous := v;
 IF v.version IS DISTINCT FROM (p->>'expectedVersion')::integer THEN PERFORM core.fail_closed('version_conflict','processing version'); END IF;
 IF v.state NOT IN ('review_required','paused') THEN PERFORM core.fail_closed('invalid_transition','processing requeue'); END IF;
 IF EXISTS(SELECT 1 FROM core.human_decision_requests request
   WHERE request.tenant_id=v_tenant AND request.processing_id=v.processing_id
     AND request.state<>'continued') THEN
   PERFORM core.fail_closed('invalid_transition','managed decision requeue');
 END IF;
 IF p->>'reasonCode' IS NULL OR length(p->>'reasonCode') NOT BETWEEN 1 AND 128 THEN PERFORM core.fail_closed('validation_failed','reason code'); END IF;
 v_new := core.processing_schedule(v,core.now());
 UPDATE core.processing_items SET state = 'queued',attempts = CASE WHEN v.state = 'paused' THEN attempts ELSE 0 END,
   retry_at = NULL,dispatch_id = v_new,awaited_action_id=NULL,reason_code = p->>'reasonCode',version = version + 1
   WHERE tenant_id = v_tenant AND processing_id = v.processing_id RETURNING * INTO v;
 SELECT * INTO v_work FROM core.work_items WHERE tenant_id = v_tenant AND work_item_id = v.work_item_id;
 PERFORM core.append_work_shape_attributed_event(v_tenant,gen_random_uuid(),'processing.requeued',
   jsonb_build_object('actorPrincipalId',v_actor,'previous',core.processing_item_json(v_previous),'current',core.processing_item_json(v)),
   v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
 v_result := core.processing_item_json(v);
 PERFORM core.finish_idempotency(v_tenant,v_actor,'processing.requeue',p_key,202,v_result,'processing',v.processing_id);
 RETURN v_result;
END; $$;

UPDATE core.component_versions SET version='000194__managed_decision_recovery',
  recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.10',
  recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions
  SET version='020bdb5e722dc4483943ce99bd412206fe9428985cc8982b203820447e10fdc1',
      recorded_at=clock_timestamp() WHERE component='openapi';
