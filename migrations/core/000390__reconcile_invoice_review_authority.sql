-- Preserve the deployed action-free checkpoint search and automatic retry.
-- Keep the canonical restrictions on explicit resume and fail closed when
-- artifact authority does not explicitly return true. Both histories run this.
CREATE OR REPLACE FUNCTION core.processing_committed_model_checkpoint(p_work core.work_items)
RETURNS core.checkpoints LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
DECLARE
  v_checkpoint core.checkpoints;
  v_candidate core.work_items := p_work;
  v_slot record;
  v_later core.checkpoints;
  v_intent core.model_call_intents;
BEGIN
  IF EXISTS (
    SELECT 1 FROM core.actions action JOIN core.executions execution USING(tenant_id,execution_id)
      JOIN core.work_items work USING(tenant_id,work_item_id)
     WHERE work.tenant_id=p_work.tenant_id AND work.root_work_item_id=p_work.root_work_item_id
  ) THEN RETURN NULL; END IF;
  SELECT checkpoint.* INTO v_checkpoint FROM core.checkpoints checkpoint
    JOIN core.executions execution USING(tenant_id,execution_id)
    JOIN core.work_attempts attempt ON attempt.tenant_id=checkpoint.tenant_id
      AND attempt.attempt_id=checkpoint.attempt_id AND attempt.attempt_id=execution.attempt_id
   WHERE checkpoint.tenant_id=p_work.tenant_id
     AND execution.work_item_id=p_work.work_item_id AND attempt.work_item_id=p_work.work_item_id
     AND checkpoint.format_version=2
     AND jsonb_typeof(checkpoint.payload #> '{runtime,model_slots}')='object'
     AND checkpoint.payload #> '{runtime,model_slots}'<>'{}'::jsonb
     AND NOT EXISTS(SELECT 1 FROM jsonb_each(CASE WHEN jsonb_typeof(checkpoint.payload #> '{runtime,model_slots}')='object'
       THEN checkpoint.payload #> '{runtime,model_slots}' ELSE '{}'::jsonb END) slot
       WHERE slot.value->>'phase' IS DISTINCT FROM 'completed')
   ORDER BY checkpoint.created_at DESC,checkpoint.checkpoint_id DESC LIMIT 1;
  IF v_checkpoint.checkpoint_id IS NULL
     OR v_checkpoint.payload->>'format' IS DISTINCT FROM 'agentdb.checkpoint.v2'
     OR v_checkpoint.payload #>> '{runtime,format}' IS DISTINCT FROM 'cogit.runtime.continuation.v1'
     OR v_checkpoint.payload #>> '{runtime,execution_id}' IS DISTINCT FROM v_checkpoint.execution_id::text
     OR v_checkpoint.payload #>> '{runtime,original_work_id}' IS DISTINCT FROM p_work.root_work_item_id::text
  THEN RETURN NULL; END IF;
  PERFORM core.validate_checkpoint_v2_payload(v_checkpoint.payload);
  v_candidate.resume_checkpoint_id := v_checkpoint.checkpoint_id;
  v_candidate.prior_execution_id := v_checkpoint.execution_id;
  FOR v_slot IN SELECT key,value FROM jsonb_each(v_checkpoint.payload #> '{runtime,model_slots}') LOOP
    IF COALESCE(v_slot.value #>> '{response,id}','')
         !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    THEN RETURN NULL; END IF;
    IF core.worker_recovery_artifact_allowed(
         p_work.tenant_id,v_candidate,(v_slot.value #>> '{response,id}')::uuid
       ) IS DISTINCT FROM TRUE
       OR NOT EXISTS(SELECT 1 FROM core.artifacts artifact
         WHERE artifact.tenant_id=p_work.tenant_id
           AND artifact.artifact_id::text=v_slot.value #>> '{response,id}'
           AND artifact.media_type='application/json'
           AND v_slot.value->'response'=jsonb_build_object('id',artifact.artifact_id,
             'mime_type',artifact.media_type,'size',artifact.byte_length,
             'metadata',jsonb_build_object('hash',encode(artifact.sha256,'hex'))))
    THEN RETURN NULL; END IF;
    SELECT intent.* INTO v_intent FROM core.model_call_intents intent
      JOIN core.executions execution USING(tenant_id,execution_id)
      JOIN core.model_call_resolutions resolution ON resolution.tenant_id=intent.tenant_id
        AND resolution.run_id=intent.run_id AND resolution.call_id=intent.call_id
     WHERE intent.tenant_id=p_work.tenant_id AND intent.run_id=p_work.run_id
       AND execution.work_item_id=p_work.work_item_id
       AND intent.call_id::text=v_slot.value #>> '{commitment,call_id}'
       AND resolution.outcome='charged'
       AND jsonb_build_object('call_id',intent.call_id,'request_id',intent.request_id,
         'request_sha256',encode(intent.request_sha256,'hex'),'model_key',intent.model_key,
         'max_input_tokens',intent.max_input_tokens,'max_output_tokens',intent.max_output_tokens)
         =v_slot.value->'commitment';
    IF v_intent.call_id IS NULL THEN RETURN NULL; END IF;
  END LOOP;
  -- No newer/unrepresented call may be discarded, even if it has no checkpoint.
  IF EXISTS (
    SELECT 1 FROM core.model_call_intents intent JOIN core.executions execution USING(tenant_id,execution_id)
     WHERE intent.tenant_id=p_work.tenant_id AND execution.work_item_id=p_work.work_item_id
       AND NOT EXISTS(SELECT 1 FROM jsonb_each(v_checkpoint.payload #> '{runtime,model_slots}') slot
         WHERE slot.value #>> '{commitment,call_id}'=intent.call_id::text)
  ) THEN RETURN NULL; END IF;
  -- Old code could clear the pin and write an identical prepared slot on retry.
  -- That may be superseded; a changed request or any later dispatch intent may not.
  FOR v_later IN
    SELECT checkpoint.* FROM core.checkpoints checkpoint
      JOIN core.executions execution USING(tenant_id,execution_id)
     WHERE checkpoint.tenant_id=p_work.tenant_id AND execution.work_item_id=p_work.work_item_id
       AND checkpoint.created_at>=v_checkpoint.created_at
  LOOP
    IF v_later.format_version<>2
       OR v_later.payload #>> '{runtime,execution_id}' IS DISTINCT FROM v_later.execution_id::text
       OR v_later.payload #>> '{runtime,original_work_id}' IS DISTINCT FROM p_work.root_work_item_id::text
       OR v_later.payload->'completedActions' IS DISTINCT FROM '[]'::jsonb
       OR v_later.payload->'pendingActions' IS DISTINCT FROM '[]'::jsonb
       OR v_later.payload->'pendingWaits' IS DISTINCT FROM '[]'::jsonb
       OR jsonb_typeof(v_later.payload #> '{runtime,model_slots}') IS DISTINCT FROM 'object'
       OR EXISTS(SELECT 1 FROM jsonb_each(v_later.payload->'runtime') field
         WHERE field.key IN ('pipelines','loops','loop_tools','decisions') AND field.value<>'{}'::jsonb)
    THEN RETURN NULL; END IF;
    FOR v_slot IN SELECT key,value FROM jsonb_each(v_later.payload #> '{runtime,model_slots}') LOOP
      IF v_slot.value->>'phase' NOT IN ('prepared','completed')
         OR v_slot.value->>'phase' IS NULL
         OR v_slot.value->'commitment' IS DISTINCT FROM v_checkpoint.payload #> ARRAY['runtime','model_slots',v_slot.key,'commitment']
         OR (v_slot.value->>'phase'='completed' AND v_slot.value->'response' IS DISTINCT FROM
           v_checkpoint.payload #> ARRAY['runtime','model_slots',v_slot.key,'response'])
      THEN RETURN NULL; END IF;
    END LOOP;
  END LOOP;
  RETURN v_checkpoint;
END; $$;
ALTER FUNCTION core.processing_committed_model_checkpoint(core.work_items) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_committed_model_checkpoint(core.work_items)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE FUNCTION core.processing_schedule_with_model_recovery(
  p core.processing_items,p_due timestamptz,p_recover_model boolean)
RETURNS uuid LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE
  v_new uuid := gen_random_uuid(); v_old core.queue_dispatches;
  v_work core.work_items; v_checkpoint core.checkpoints;
BEGIN
  SELECT * INTO v_old FROM core.queue_dispatches
   WHERE tenant_id=p.tenant_id AND dispatch_id=p.dispatch_id FOR UPDATE;
  SELECT * INTO v_work FROM core.work_items
   WHERE tenant_id=p.tenant_id AND work_item_id=p.work_item_id FOR UPDATE;
  IF p.state<>'paused' THEN
    IF p_recover_model THEN
      v_checkpoint := core.processing_committed_model_checkpoint(v_work);
    END IF;
    v_work.resume_checkpoint_id := v_checkpoint.checkpoint_id;
    v_work.prior_execution_id := v_checkpoint.execution_id;
  END IF;
  UPDATE core.queue_dispatches SET lifecycle='obsolete'
   WHERE tenant_id=p.tenant_id AND dispatch_id=p.dispatch_id;
  UPDATE core.work_items work SET lifecycle='queued',settlement_kind=NULL,current_attempt_id=NULL,
    generation=work.generation+1,resume_checkpoint_id=v_work.resume_checkpoint_id,
    prior_execution_id=v_work.prior_execution_id,version=work.version+1,updated_at=core.now()
   WHERE work.tenant_id=p.tenant_id AND work.work_item_id=p.work_item_id;
  UPDATE core.runs SET lifecycle='queued',version=version+1,updated_at=core.now()
   WHERE tenant_id=p.tenant_id AND run_id=p.run_id;
  INSERT INTO core.queue_dispatches(tenant_id,dispatch_id,work_item_id,queue_name,job_id,generation,
    lifecycle,supersedes_dispatch_id,eligible_at)
  VALUES(p.tenant_id,v_new,p.work_item_id,v_old.queue_name,core.queue_job_id(v_new),
    v_old.generation+1,'pending',p.dispatch_id,p_due);
  PERFORM core.write_outbox_dest(p.tenant_id,'queue.publication',jsonb_build_object(
    'kind','queue.publication','dispatchId',v_new,'jobId',core.queue_job_id(v_new),
    'queueName',v_old.queue_name,'workItemId',p.work_item_id));
  RETURN v_new;
END; $$;
ALTER FUNCTION core.processing_schedule_with_model_recovery(core.processing_items,timestamptz,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.processing_schedule_with_model_recovery(core.processing_items,timestamptz,boolean)
  FROM PUBLIC,agentdb_api,agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.processing_schedule(p core.processing_items,p_due timestamptz)
RETURNS uuid LANGUAGE sql SET search_path=pg_catalog AS $$
  SELECT core.processing_schedule_with_model_recovery(p,p_due,true);
$$;

CREATE OR REPLACE FUNCTION core.cmd_requeue_processing_item(p jsonb,p_key text,p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  v core.processing_items; v_previous core.processing_items; v_work core.work_items;
  v_checkpoint core.checkpoints; v_result jsonb; v_new uuid; v_response uuid;
  v_resume boolean := p->>'reasonCode'='resume_committed_model';
  v_tenant uuid := core.current_tenant_id(); v_actor uuid := core.current_principal_id();
BEGIN
  PERFORM core.queue_require_recovery_active();
  PERFORM core.require_scope('tenant'); PERFORM core.require_active_tenant(v_tenant);
  v_result := core.claim_idempotency(v_tenant,v_actor,'processing.requeue',p_key,p_hash);
  IF v_result IS NOT NULL THEN RETURN v_result; END IF;
  SELECT * INTO v FROM core.processing_items
   WHERE tenant_id=v_tenant AND processing_id=(p->>'processingId')::uuid FOR UPDATE;
  IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
  PERFORM core.require_run_permission(v.run_id,'run.cancel');
  v_previous := v;
  IF v.version IS DISTINCT FROM (p->>'expectedVersion')::integer THEN
    PERFORM core.fail_closed('version_conflict','processing version'); END IF;
  IF v.state NOT IN ('review_required','paused') THEN
    PERFORM core.fail_closed('invalid_transition','processing requeue'); END IF;
  IF EXISTS(SELECT 1 FROM core.human_decision_requests request
    WHERE request.tenant_id=v_tenant AND request.processing_id=v.processing_id AND request.state<>'continued') THEN
    PERFORM core.fail_closed('invalid_transition','managed decision requeue'); END IF;
  IF p->>'reasonCode' IS NULL OR length(p->>'reasonCode') NOT BETWEEN 1 AND 128 THEN
    PERFORM core.fail_closed('validation_failed','reason code'); END IF;
  IF v_resume THEN
    IF v.state IS DISTINCT FROM 'review_required'
       OR v.reason_code IS DISTINCT FROM 'execution_failed'
       OR v.awaited_action_id IS NOT NULL THEN
      PERFORM core.fail_closed('invalid_transition','committed model recovery state'); END IF;
    SELECT * INTO v_work FROM core.work_items
     WHERE tenant_id=v_tenant AND work_item_id=v.work_item_id FOR UPDATE;
    v_checkpoint := core.processing_committed_model_checkpoint(v_work);
    IF v_checkpoint.checkpoint_id IS NULL THEN
      -- The canonical review command also supported older, explicitly pinned
      -- checkpoints created without model-call intent records. Never weaken
      -- the full commitment checks for work that has such records or actions.
      SELECT checkpoint.* INTO v_checkpoint
        FROM core.checkpoints checkpoint
        JOIN core.executions execution USING(tenant_id,execution_id)
        JOIN core.work_attempts attempt ON attempt.tenant_id=execution.tenant_id
          AND attempt.attempt_id=execution.attempt_id AND attempt.attempt_id=checkpoint.attempt_id
       WHERE checkpoint.tenant_id=v_tenant AND checkpoint.checkpoint_id=v_work.resume_checkpoint_id
         AND checkpoint.execution_id=v_work.prior_execution_id AND checkpoint.format_version=2
         AND execution.work_item_id=v_work.work_item_id AND attempt.work_item_id=v_work.work_item_id
         AND checkpoint.payload->>'format'='agentdb.checkpoint.v2'
         AND checkpoint.payload #>> '{runtime,format}'='cogit.runtime.continuation.v1'
         AND checkpoint.payload #>> '{runtime,execution_id}'=checkpoint.execution_id::text
         AND checkpoint.payload #>> '{runtime,original_work_id}'=v_work.root_work_item_id::text
         AND checkpoint.payload->'completedActions'='[]'::jsonb
         AND checkpoint.payload->'pendingActions'='[]'::jsonb
         AND checkpoint.payload->'pendingWaits'='[]'::jsonb
         AND checkpoint.payload #>> '{runtime,model_slots,invoice/interpret/v1/turn/0,phase}'='completed'
         AND checkpoint.payload #>> '{runtime,model_slots,invoice/interpret/v1/turn/0,response,id}'
             ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         AND NOT EXISTS(SELECT 1 FROM core.checkpoints later
           JOIN core.executions later_execution USING(tenant_id,execution_id)
           WHERE later.tenant_id=checkpoint.tenant_id AND later_execution.work_item_id=v_work.work_item_id
             AND (later.created_at,later.checkpoint_id)>(checkpoint.created_at,checkpoint.checkpoint_id))
         AND NOT EXISTS(SELECT 1 FROM core.actions action JOIN core.executions e USING(tenant_id,execution_id)
           JOIN core.work_items work USING(tenant_id,work_item_id)
           WHERE work.tenant_id=v_tenant AND work.root_work_item_id=v_work.root_work_item_id)
         AND NOT EXISTS(SELECT 1 FROM core.model_call_intents intent JOIN core.executions e USING(tenant_id,execution_id)
           WHERE e.tenant_id=v_tenant AND e.work_item_id=v_work.work_item_id);
      IF v_checkpoint.checkpoint_id IS NOT NULL THEN
        PERFORM core.validate_checkpoint_v2_payload(v_checkpoint.payload);
        v_response := (v_checkpoint.payload #>> '{runtime,model_slots,invoice/interpret/v1/turn/0,response,id}')::uuid;
        IF core.worker_recovery_artifact_allowed(v_tenant,v_work,v_response) IS DISTINCT FROM TRUE THEN
          PERFORM core.fail_closed('validation_failed','committed model artifact binding');
        END IF;
      END IF;
    END IF;
    IF v_checkpoint.checkpoint_id IS NULL THEN
      PERFORM core.fail_closed('validation_failed','complete action-free model checkpoint required'); END IF;
  END IF;
  v_new := core.processing_schedule_with_model_recovery(v,core.now(),false);
  IF v_resume THEN
    -- Ordinary operator requeues start afresh. Automatic retries and paused
    -- continuations still use the scheduler's committed-checkpoint behavior.
    UPDATE core.work_items
      SET resume_checkpoint_id=v_checkpoint.checkpoint_id,prior_execution_id=v_checkpoint.execution_id,
          version=version+1,updated_at=core.now()
      WHERE tenant_id=v_tenant AND work_item_id=v.work_item_id
        AND (resume_checkpoint_id,prior_execution_id)
            IS DISTINCT FROM (v_checkpoint.checkpoint_id,v_checkpoint.execution_id);
  END IF;
  UPDATE core.processing_items
     SET state='queued',attempts=CASE WHEN v.state='paused' THEN attempts ELSE 0 END,
       retry_at=NULL,dispatch_id=v_new,awaited_action_id=NULL,reason_code=p->>'reasonCode',version=version+1
   WHERE tenant_id=v_tenant AND processing_id=v.processing_id RETURNING * INTO v;
  SELECT * INTO v_work FROM core.work_items WHERE tenant_id=v_tenant AND work_item_id=v.work_item_id;
  PERFORM core.append_work_shape_attributed_event(v_tenant,gen_random_uuid(),'processing.requeued',
    jsonb_build_object('actorPrincipalId',v_actor,'previous',core.processing_item_json(v_previous),
      'current',core.processing_item_json(v)) || CASE WHEN v_work.resume_checkpoint_id IS NOT NULL
        THEN jsonb_build_object('resumeCheckpointId',v_work.resume_checkpoint_id) ELSE '{}'::jsonb END,
    v_work.parent_shape,v_work.run_id,v_work.case_id,v_work.task_id,NULL,NULL,NULL,NULL);
  v_result := core.processing_item_json(v);
  PERFORM core.finish_idempotency(v_tenant,v_actor,'processing.requeue',p_key,202,v_result,'processing',v.processing_id);
  RETURN v_result;
END; $$;
ALTER FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_requeue_processing_item(jsonb,text,bytea) TO agentdb_api;

-- Match the recovery fence used for direct worker grants in 000143. The
-- shared recovery-state lock survives until the caller commits or rolls back.
-- Both claim and claim replay call invoice_review_queue_name before job access.
-- Queue health and invoice offer lookup remain read-only.

ALTER FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea)
  RENAME TO cmd_prepare_invoice_review_before_freeze_guard;
REVOKE ALL ON FUNCTION core.cmd_prepare_invoice_review_before_freeze_guard(jsonb,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.cmd_prepare_invoice_review(p jsonb,k text,h bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.cmd_prepare_invoice_review_before_freeze_guard(p,k,h);
END; $$;
ALTER FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_prepare_invoice_review(jsonb,text,bytea) TO agentdb_api;

ALTER FUNCTION core.cmd_decide_invoice_review(jsonb,text,bytea)
  RENAME TO cmd_decide_invoice_review_before_freeze_guard;
REVOKE ALL ON FUNCTION core.cmd_decide_invoice_review_before_freeze_guard(jsonb,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.cmd_decide_invoice_review(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.cmd_decide_invoice_review_before_freeze_guard(p,p_key,p_hash);
END; $$;
ALTER FUNCTION core.cmd_decide_invoice_review(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_decide_invoice_review(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_decide_invoice_review(jsonb,text,bytea) TO agentdb_api;

ALTER FUNCTION core.cmd_local_invoice_review(jsonb,text,bytea)
  RENAME TO cmd_local_invoice_review_before_freeze_guard;
REVOKE ALL ON FUNCTION core.cmd_local_invoice_review_before_freeze_guard(jsonb,text,bytea)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.cmd_local_invoice_review(p jsonb,p_key text,p_hash bytea) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.cmd_local_invoice_review_before_freeze_guard(p,p_key,p_hash);
END; $$;
ALTER FUNCTION core.cmd_local_invoice_review(jsonb,text,bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_local_invoice_review(jsonb,text,bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_local_invoice_review(jsonb,text,bytea) TO agentdb_api;

ALTER FUNCTION core.prepare_invoice_review_invocation(jsonb,text)
  RENAME TO prepare_invoice_review_invocation_before_freeze_guard;
REVOKE ALL ON FUNCTION core.prepare_invoice_review_invocation_before_freeze_guard(jsonb,text)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.prepare_invoice_review_invocation(p jsonb,p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.prepare_invoice_review_invocation_before_freeze_guard(p,p_key);
END; $$;
ALTER FUNCTION core.prepare_invoice_review_invocation(jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.prepare_invoice_review_invocation(jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.prepare_invoice_review_invocation(jsonb,text) TO agentdb_queue_api;

ALTER FUNCTION core.record_invoice_review_invocation(jsonb,uuid,uuid)
  RENAME TO record_invoice_review_invocation_before_freeze_guard;
REVOKE ALL ON FUNCTION core.record_invoice_review_invocation_before_freeze_guard(jsonb,uuid,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.record_invoice_review_invocation(p jsonb,p_id uuid,p_job uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.record_invoice_review_invocation_before_freeze_guard(p,p_id,p_job);
END; $$;
ALTER FUNCTION core.record_invoice_review_invocation(jsonb,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.record_invoice_review_invocation(jsonb,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.record_invoice_review_invocation(jsonb,uuid,uuid) TO agentdb_queue_api;

ALTER FUNCTION core.invoice_review_queue_name(jsonb)
  RENAME TO invoice_review_queue_name_before_freeze_guard;
REVOKE ALL ON FUNCTION core.invoice_review_queue_name_before_freeze_guard(jsonb)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.invoice_review_queue_name(p jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.invoice_review_queue_name_before_freeze_guard(p);
END; $$;
ALTER FUNCTION core.invoice_review_queue_name(jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.invoice_review_queue_name(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.invoice_review_queue_name(jsonb) TO agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.query_invoice_review_queue_health(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.invoice_review_queue_name_before_freeze_guard(p);
  RETURN core.invoice_review_queue_health_facts(p);
END; $$;

ALTER FUNCTION core.mutate_invoice_review_delivery(uuid,uuid,integer,text,text)
  RENAME TO mutate_invoice_review_delivery_before_freeze_guard;
REVOKE ALL ON FUNCTION core.mutate_invoice_review_delivery_before_freeze_guard(uuid,uuid,integer,text,text)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.mutate_invoice_review_delivery(p_id uuid,p_job uuid,p_generation integer,p_kind text,p_key text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.mutate_invoice_review_delivery_before_freeze_guard(p_id,p_job,p_generation,p_kind,p_key);
END; $$;
ALTER FUNCTION core.mutate_invoice_review_delivery(uuid,uuid,integer,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.mutate_invoice_review_delivery(uuid,uuid,integer,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.mutate_invoice_review_delivery(uuid,uuid,integer,text,text) TO agentdb_queue_api;

ALTER FUNCTION core.redrive_invoice_review_invocation(uuid,uuid,integer,text,text,uuid)
  RENAME TO redrive_invoice_review_invocation_before_freeze_guard;
REVOKE ALL ON FUNCTION core.redrive_invoice_review_invocation_before_freeze_guard(uuid,uuid,integer,text,text,uuid)
  FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api,agentdb_queue_coordinator;
CREATE FUNCTION core.redrive_invoice_review_invocation(p_id uuid,p_job uuid,p_generation integer,p_reason text,p_key text,p_new_job uuid DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  PERFORM core.queue_require_recovery_active();
  RETURN core.redrive_invoice_review_invocation_before_freeze_guard(p_id,p_job,p_generation,p_reason,p_key,p_new_job);
END; $$;
ALTER FUNCTION core.redrive_invoice_review_invocation(uuid,uuid,integer,text,text,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.redrive_invoice_review_invocation(uuid,uuid,integer,text,text,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.redrive_invoice_review_invocation(uuid,uuid,integer,text,text,uuid) TO agentdb_queue_api;

-- Restrict raw upload lookups before the API can write to the object store.
-- The owner-executed predicate keeps its own tenant and uploader checks.
CREATE POLICY artifact_uploads_notification_owner ON core.artifact_uploads
  AS RESTRICTIVE FOR SELECT TO agentdb_api
  USING (core.notification_upload_allowed(upload_id));

-- Tenant purge runs as agentdb_owner. A restrictive policy only blocks the purge
-- when it applies to that role (or PUBLIC); the API-only policy above does not.
CREATE OR REPLACE FUNCTION core.tenant_purge_tables()
RETURNS SETOF regclass
LANGUAGE plpgsql
STABLE
SET search_path = pg_catalog
AS $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT c.oid::regclass AS rel, c.relname::text AS name, c.relrowsecurity AS rls
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'core'
       AND c.relkind IN ('r', 'p')
       AND NOT c.relispartition
       AND c.relname <> 'tenants'
       AND EXISTS (
         SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped
       )
     ORDER BY c.relname
  LOOP
    IF r.rls THEN
      IF (SELECT count(*) FROM pg_policy p
           WHERE p.polrelid = r.rel
             AND p.polname IN (core.tenant_purge_policy_name(r.name, 'read'),
                               core.tenant_purge_policy_name(r.name, 'delete'))) <> 2 THEN
        PERFORM core.fail_closed('invalid_transition', 'tenant purge policies missing on ' || r.rel::text);
      END IF;
      IF EXISTS (SELECT 1 FROM pg_policy p
                  WHERE p.polrelid = r.rel AND NOT p.polpermissive
                    AND (0::oid = ANY (p.polroles)
                         OR 'agentdb_owner'::regrole::oid = ANY (p.polroles))) THEN
        PERFORM core.fail_closed('invalid_transition', 'restrictive policy on ' || r.rel::text);
      END IF;
    END IF;
    RETURN NEXT r.rel;
  END LOOP;
END;
$$;
ALTER FUNCTION core.tenant_purge_tables() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_purge_tables() FROM PUBLIC;

-- Tenant tables added by the invoice migrations after migration 310 get the same
-- owner-only purge read/delete policies that migration 310 installed.
DO $$
DECLARE
  r record;
  v_name text;
  v_action text;
BEGIN
  IF to_regprocedure('core.tenant_purge_policy_name(text,text)') IS NULL THEN
    RETURN;
  END IF;
  FOR r IN
    SELECT c.oid::regclass AS rel, c.relname::text AS name
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'core'
       AND c.relkind IN ('r', 'p')
       AND NOT c.relispartition
       AND c.relrowsecurity
       AND c.relname <> 'tenants'
       AND EXISTS (
         SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = c.oid AND a.attname = 'tenant_id' AND a.attnum > 0 AND NOT a.attisdropped
       )
     ORDER BY c.relname
  LOOP
    FOREACH v_action IN ARRAY ARRAY['read', 'delete'] LOOP
      v_name := core.tenant_purge_policy_name(r.name, v_action);
      IF NOT EXISTS (SELECT 1 FROM pg_policy p WHERE p.polrelid = r.rel AND p.polname = v_name) THEN
        EXECUTE format(
          'CREATE POLICY %I ON %s AS PERMISSIVE FOR %s TO agentdb_owner '
          'USING (tenant_id = (SELECT core.tenant_purge_target()))',
          v_name, r.rel, CASE v_action WHEN 'read' THEN 'SELECT' ELSE 'DELETE' END);
      END IF;
    END LOOP;
  END LOOP;
END $$;

-- Retain migration 300 tenant binding on both histories while skipping locked rows.
CREATE OR REPLACE FUNCTION core.begin_request(
  p_scope text,
  p_tenant_id uuid,
  p_principal_id uuid,
  p_request_id uuid,
  p_correlation_id uuid,
  p_attempt_id uuid DEFAULT NULL
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_scope text;
  v_tenant_id uuid;
  v_principal_id uuid;
  v_existing boolean;
  v_kind text;
  v_status text;
  v_lifecycle text;
  v_membership_ok boolean;
  v_worker_ok boolean;
BEGIN
  IF p_scope IS NULL OR p_scope NOT IN ('platform', 'tenant', 'worker')
     OR p_principal_id IS NULL OR p_request_id IS NULL OR p_correlation_id IS NULL THEN
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;

  SELECT scope, tenant_id, principal_id INTO v_scope, v_tenant_id, v_principal_id
    FROM core.request_contexts
   WHERE backend_pid = pg_backend_pid()
     AND xact_id = pg_current_xact_id();
  v_existing := FOUND;

  IF v_existing THEN
    IF v_scope IS DISTINCT FROM p_scope
       OR v_tenant_id IS DISTINCT FROM p_tenant_id
       OR v_principal_id IS DISTINCT FROM p_principal_id THEN
      PERFORM core.fail_closed('authentication_required', 'mismatched request context');
    END IF;
  ELSE
    DELETE FROM core.request_contexts
     WHERE backend_pid = pg_backend_pid();
    IF NOT FOUND THEN
      WITH candidates AS MATERIALIZED (
     SELECT backend_pid, xact_id FROM core.request_contexts
      WHERE established_at < statement_timestamp() - interval '1 hour' AND backend_pid <> pg_backend_pid()
      ORDER BY established_at, backend_pid, xact_id
      LIMIT 100 FOR UPDATE SKIP LOCKED
   )
  DELETE FROM core.request_contexts stale USING candidates
   WHERE stale.backend_pid = candidates.backend_pid
     AND stale.xact_id = candidates.xact_id;
    END IF;
  END IF;

  SELECT kind, status INTO v_kind, v_status
    FROM core.principals
   WHERE principal_id = p_principal_id;
  IF v_kind IS NULL OR v_status <> 'active' THEN
    PERFORM core.fail_closed('authentication_required', 'principal missing or revoked');
  END IF;

  IF p_scope = 'platform' THEN
    IF p_tenant_id IS NOT NULL THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'platform context cannot carry tenant');
    END IF;
    IF v_kind <> 'platform_admin' THEN
      PERFORM core.fail_closed('permission_denied', 'platform administrator required');
    END IF;
  ELSIF p_scope = 'worker' THEN
    IF p_tenant_id IS NOT NULL THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'worker context cannot carry tenant');
    END IF;
    SELECT EXISTS (
      SELECT 1 FROM core.pool_workers w
       WHERE w.principal_id = p_principal_id AND w.status = 'active'
    ) INTO v_worker_ok;
    IF NOT v_worker_ok THEN
      PERFORM core.fail_closed('permission_denied', 'pool worker required');
    END IF;
  ELSE
    IF p_tenant_id IS NULL THEN
      PERFORM core.fail_closed('authentication_required', 'tenant context requires tenant');
    END IF;
    SELECT lifecycle INTO v_lifecycle FROM core.tenants WHERE tenant_id = p_tenant_id;
    IF v_lifecycle IS NULL OR v_lifecycle IN ('deleted', 'deleting') THEN
      PERFORM core.fail_closed('not_found', 'tenant');
    END IF;
    SELECT EXISTS (
      SELECT 1
        FROM core.memberships m
       WHERE m.tenant_id = p_tenant_id
         AND m.principal_id = p_principal_id
         AND m.revoked_at IS NULL
         AND m.valid_from <= clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until > clock_timestamp())
    ) INTO v_membership_ok;
    IF NOT v_membership_ok THEN
      PERFORM core.fail_closed('permission_denied', 'active membership required');
    END IF;
  END IF;

  IF v_existing THEN
    RETURN;
  END IF;

  INSERT INTO core.request_contexts (
    backend_pid, xact_id, scope, tenant_id, principal_id, request_id, correlation_id, attempt_id
  ) VALUES (
    pg_backend_pid(), pg_current_xact_id(), p_scope, p_tenant_id, p_principal_id,
    p_request_id, p_correlation_id, p_attempt_id
  );
END;
$$;
