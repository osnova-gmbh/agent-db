-- Operator recovery only: a missing delivery cannot authorize execution or success.
INSERT INTO core.event_types(type_key,display_name)
VALUES('processing.orphaned_delivery_held','Orphaned processing delivery held') ON CONFLICT DO NOTHING;
INSERT INTO core.event_type_versions(type_key,type_version,contract)
VALUES('processing.orphaned_delivery_held',1,
 '{"version":1,"typeKey":"processing.orphaned_delivery_held"}') ON CONFLICT DO NOTHING;

CREATE FUNCTION core.require_orphan_recovery_operator() RETURNS void
LANGUAGE plpgsql STABLE SET search_path=pg_catalog AS $$
BEGIN
 -- SECURITY DEFINER changes current_user. Check the actual login/selected host role too.
 IF session_user NOT IN ('agentdb_coordinator','agentdb_owner','agentdb_migrator')
  AND current_setting('role',true) NOT IN ('agentdb_coordinator','agentdb_owner','agentdb_migrator') THEN
  PERFORM core.fail_closed('permission_denied','orphan recovery operator required'); END IF;
 PERFORM core.require_coordinator_role();
END; $$;
ALTER FUNCTION core.require_orphan_recovery_operator() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_orphan_recovery_operator() FROM PUBLIC,agentdb_api,agentdb_queue_api;

CREATE FUNCTION core.cmd_hold_orphaned_processing(t uuid,p jsonb,k text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE v core.processing_items; prior core.processing_items; w core.work_items;
 a core.work_attempts; d core.queue_dispatches; r core.runs; i core.agent_installations;
 actor uuid; actor_role text:=coalesce(nullif(current_setting('role',true),'none'),session_user);
 h bytea; result jsonb; field text; old_attempt jsonb; old_work jsonb; old_run jsonb;
BEGIN
 PERFORM core.require_orphan_recovery_operator();
 PERFORM core.queue_require_recovery_active();
 PERFORM core.domain_assert_request(p,ARRAY['processingId','expectedVersion','installationId',
  'attemptId','expectedAttemptVersion','dispatchId','jobId','deliveryGeneration','reasonCode'],
  ARRAY['processingId','expectedVersion','installationId','attemptId','expectedAttemptVersion',
  'dispatchId','jobId','deliveryGeneration','reasonCode']);
 FOREACH field IN ARRAY ARRAY['processingId','installationId','attemptId','dispatchId','jobId'] LOOP
  IF jsonb_typeof(p->field) IS DISTINCT FROM 'string'
   OR p->>field !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
   THEN PERFORM core.fail_closed('validation_failed','orphan recovery identity'); END IF;
 END LOOP;
 FOREACH field IN ARRAY ARRAY['expectedVersion','expectedAttemptVersion','deliveryGeneration'] LOOP
  IF jsonb_typeof(p->field) IS DISTINCT FROM 'number' OR p->>field !~ '^(0|[1-9][0-9]{0,8})$'
   OR (field<>'deliveryGeneration' AND (p->>field)::integer=0)
   THEN PERFORM core.fail_closed('validation_failed','orphan recovery version'); END IF;
 END LOOP;
 IF t IS NULL OR k IS NULL OR length(k) NOT BETWEEN 1 AND 256
  OR jsonb_typeof(p->'reasonCode') IS DISTINCT FROM 'string'
  OR p->>'reasonCode' !~ '^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$' THEN
  PERFORM core.fail_closed('validation_failed','orphan recovery reason or key'); END IF;
 PERFORM core.require_active_tenant(t);
 PERFORM core.adopt_system_context(); actor:=core.current_principal_id();
 h:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_array(t,p)),'UTF8'));
 PERFORM pg_advisory_xact_lock(hashtextextended(t::text||':orphan-hold:'||(p->>'processingId'),227));
 result:=core.claim_idempotency(t,actor,'processing.orphan.hold',k,h);
 IF result IS NOT NULL THEN RETURN result; END IF;
 -- Missing rows cannot be row-locked. These short NOWAIT fences prevent a job
 -- reappearing, a pool member reactivating, or a cohort being added until commit.
 LOCK TABLE pgboss.job,core.pool_workers,core.agent_deployments,core.actions,
  core.action_work_bindings,core.human_decision_requests,core.invoice_review_requests IN SHARE MODE NOWAIT;
 -- A root may gain a descendant in another run; serialize that absent-row check.
 LOCK TABLE core.work_items IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 SELECT * INTO v FROM core.processing_items WHERE tenant_id=t
  AND processing_id=(p->>'processingId')::uuid FOR UPDATE;
 IF v.processing_id IS NULL THEN PERFORM core.fail_closed('not_found','processing item'); END IF;
 IF v.version IS DISTINCT FROM (p->>'expectedVersion')::integer THEN
  PERFORM core.fail_closed('version_conflict','orphan processing version'); END IF;
 SELECT * INTO w FROM core.work_items WHERE tenant_id=t AND work_item_id=v.work_item_id FOR UPDATE;
 SELECT * INTO a FROM core.work_attempts WHERE tenant_id=t AND attempt_id=(p->>'attemptId')::uuid FOR UPDATE;
 SELECT * INTO d FROM core.queue_dispatches WHERE tenant_id=t AND dispatch_id=v.dispatch_id FOR UPDATE;
 SELECT * INTO r FROM core.runs WHERE tenant_id=t AND run_id=v.run_id FOR UPDATE;
 SELECT * INTO i FROM core.agent_installations WHERE tenant_id=t AND installation_id=r.installation_id FOR SHARE;
 PERFORM 1 FROM core.case_intakes WHERE tenant_id=t AND intake_id=v.intake_id FOR SHARE;
 IF v.state<>'processing' OR v.awaited_action_id IS NOT NULL OR w.lifecycle<>'claimed'
  OR w.current_attempt_id IS DISTINCT FROM a.attempt_id OR a.attempt_id IS NULL
  OR a.lifecycle<>'active' OR a.version IS DISTINCT FROM (p->>'expectedAttemptVersion')::bigint
  OR a.work_item_id IS DISTINCT FROM w.work_item_id OR a.dispatch_id IS DISTINCT FROM d.dispatch_id
  OR d.dispatch_id IS DISTINCT FROM (p->>'dispatchId')::uuid OR d.work_item_id IS DISTINCT FROM w.work_item_id
  OR d.lifecycle<>'published' OR d.pgboss_job_id IS DISTINCT FROM (p->>'jobId')::uuid
  OR a.pgboss_job_id IS DISTINCT FROM d.pgboss_job_id
  OR a.pgboss_retry_count IS DISTINCT FROM (p->>'deliveryGeneration')::integer
  OR d.queue_name IS DISTINCT FROM core.queue_name_for_pool(r.pool_id)
  OR w.run_id IS DISTINCT FROM r.run_id OR r.lifecycle<>'running' THEN
  PERFORM core.fail_closed('invalid_transition','exact orphan processing attempt required'); END IF;
 IF i.installation_id IS DISTINCT FROM (p->>'installationId')::uuid OR i.status<>'retained'
  OR EXISTS(SELECT 1 FROM core.agent_deployments dep WHERE dep.tenant_id=t
    AND (dep.installation_id=i.installation_id OR dep.pool_id=r.pool_id) AND dep.status='active')
  OR EXISTS(SELECT 1 FROM core.pool_workers pw WHERE pw.pool_id=r.pool_id
    AND pw.principal_id=a.worker_principal_id AND pw.status='active') THEN
  PERFORM core.fail_closed('invalid_transition','inactive retained execution cohort required'); END IF;
 -- The first version intentionally supports only an isolated standalone run.
 -- Lock its parent before rejecting descendants/siblings; FK inserts conflict with it.
 IF w.parent_shape<>'run' OR w.case_id IS NOT NULL OR w.task_id IS NOT NULL
  OR w.root_work_item_id IS DISTINCT FROM w.work_item_id
  OR EXISTS(SELECT 1 FROM core.work_items x WHERE x.tenant_id=t AND x.work_item_id<>w.work_item_id
    AND (x.root_work_item_id=w.root_work_item_id OR x.run_id=r.run_id))
  OR EXISTS(SELECT 1 FROM core.work_attempts x WHERE x.tenant_id=t AND x.work_item_id=w.work_item_id
    AND x.lifecycle='active' AND x.attempt_id<>a.attempt_id) THEN
  PERFORM core.fail_closed('invalid_transition','isolated orphan run required'); END IF;
 IF EXISTS(SELECT 1 FROM pgboss.job WHERE id=a.pgboss_job_id)
  OR EXISTS(SELECT 1 FROM core.queue_dispatches x WHERE x.tenant_id=t AND x.work_item_id=w.work_item_id
    AND x.dispatch_id<>d.dispatch_id AND x.lifecycle IN ('pending','published')) THEN
  PERFORM core.fail_closed('invalid_transition','missing exact delivery required'); END IF;
 IF EXISTS(SELECT 1 FROM core.actions ac JOIN core.executions e USING(tenant_id,execution_id)
    JOIN core.work_items x USING(tenant_id,work_item_id)
    WHERE x.tenant_id=t AND x.root_work_item_id=w.root_work_item_id)
  OR EXISTS(SELECT 1 FROM core.action_work_bindings b JOIN core.work_items x USING(tenant_id,work_item_id)
    WHERE x.tenant_id=t AND x.root_work_item_id=w.root_work_item_id)
  OR EXISTS(SELECT 1 FROM core.human_decision_requests q WHERE q.tenant_id=t
    AND (q.processing_id=v.processing_id OR q.work_item_id=w.work_item_id))
  OR EXISTS(SELECT 1 FROM core.invoice_review_requests q WHERE q.tenant_id=t
    AND (q.target->>'processingId'=v.processing_id::text OR q.target->>'workItemId'=w.work_item_id::text
     OR EXISTS(SELECT 1 FROM core.case_intakes ci WHERE ci.tenant_id=t AND ci.intake_id=v.intake_id
      AND q.target_kind='intake' AND q.target->>'source'=ci.source
      AND q.target->>'messageId' IN (ci.source_metadata->>'message_id',ci.source_metadata->>'provider_message_id'))))
  OR EXISTS(SELECT 1 FROM core.case_intakes ci WHERE ci.tenant_id=t AND ci.intake_id=v.intake_id
    AND ci.source_metadata ?| ARRAY['reviewId','review_id']) THEN
  PERFORM core.fail_closed('invalid_transition','orphan action or review history'); END IF;
 prior:=v; old_attempt:=jsonb_build_object('attemptId',a.attempt_id,'generation',a.generation,
  'version',a.version,'lifecycle',a.lifecycle,'jobId',a.pgboss_job_id,'deliveryGeneration',a.pgboss_retry_count);
 old_work:=jsonb_build_object('workItemId',w.work_item_id,'version',w.version,'lifecycle',w.lifecycle,
  'currentAttemptId',w.current_attempt_id);
 old_run:=jsonb_build_object('runId',r.run_id,'version',r.version,'lifecycle',r.lifecycle);
 UPDATE core.work_attempts SET lifecycle='expired',version=version+1,updated_at=core.now()
  WHERE tenant_id=t AND attempt_id=a.attempt_id;
 UPDATE core.executions SET lifecycle='interrupted',version=version+1,updated_at=core.now()
  WHERE tenant_id=t AND work_item_id=w.work_item_id AND lifecycle='running';
 UPDATE core.work_items SET lifecycle='dead',current_attempt_id=NULL,version=version+1,updated_at=core.now()
  WHERE tenant_id=t AND work_item_id=w.work_item_id;
 UPDATE core.queue_dispatches SET lifecycle='settled' WHERE tenant_id=t AND dispatch_id=d.dispatch_id;
 UPDATE core.runs SET lifecycle='failed',version=version+1,updated_at=core.now() WHERE tenant_id=t AND run_id=r.run_id;
 UPDATE core.processing_items SET state='review_required',reason_code='queue_delivery_missing',
  retry_at=NULL,version=version+1 WHERE tenant_id=t AND processing_id=v.processing_id RETURNING * INTO v;
 result:=core.processing_item_json(v)||jsonb_build_object('heldAttemptId',a.attempt_id,'missingJobId',a.pgboss_job_id);
 PERFORM core.append_work_shape_attributed_event(t,gen_random_uuid(),'processing.orphaned_delivery_held',
  jsonb_build_object('actorPrincipalId',actor,'actorDatabaseRole',actor_role,'reason',p->>'reasonCode',
   'installationId',i.installation_id,'previous',core.processing_item_json(prior),
   'current',core.processing_item_json(v),'previousAttempt',old_attempt,'previousWork',old_work,
   'previousRun',old_run,'dispatchId',d.dispatch_id,'missingJobId',a.pgboss_job_id),
  w.parent_shape,w.run_id,w.case_id,w.task_id,NULL,k,NULL,NULL);
 PERFORM core.finish_idempotency(t,actor,'processing.orphan.hold',k,200,result,'processing',v.processing_id);
 RETURN result;
EXCEPTION WHEN lock_not_available THEN
 PERFORM core.fail_closed('version_conflict','orphan recovery state changing');
END; $$;
ALTER FUNCTION core.cmd_hold_orphaned_processing(uuid,jsonb,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_hold_orphaned_processing(uuid,jsonb,text)
 FROM PUBLIC,agentdb_api,agentdb_queue_api,agentdb_queue_coordinator;
GRANT EXECUTE ON FUNCTION core.cmd_hold_orphaned_processing(uuid,jsonb,text) TO agentdb_coordinator;

-- Host diagnostics cross retained routes without giving a current worker their authority.
CREATE FUNCTION core.query_orphaned_retained_processing(p_limit integer DEFAULT 20) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM core.require_orphan_recovery_operator();
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
  PERFORM core.fail_closed('validation_failed','orphan diagnostic limit'); END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]'::jsonb) INTO result FROM (
  SELECT p.tenant_id,p.processing_id,p.version,p.namespace,p.dispatch_id,r.installation_id,w.work_item_id,
   a.attempt_id,a.version AS attempt_version,a.pgboss_job_id,a.pgboss_retry_count,a.created_at,
   EXISTS(SELECT 1 FROM core.pool_workers pw WHERE pw.pool_id=r.pool_id
    AND pw.principal_id=a.worker_principal_id AND pw.status='active') AS worker_pool_active
  FROM core.processing_items p JOIN core.runs r USING(tenant_id,run_id)
  JOIN core.agent_installations i USING(tenant_id,installation_id)
  JOIN core.work_items w ON w.tenant_id=p.tenant_id AND w.work_item_id=p.work_item_id
  JOIN core.work_attempts a ON a.tenant_id=w.tenant_id AND a.attempt_id=w.current_attempt_id
  WHERE i.status='retained' AND p.state='processing' AND w.lifecycle='claimed' AND a.lifecycle='active'
   AND a.pgboss_job_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM pgboss.job j WHERE j.id=a.pgboss_job_id)
  ORDER BY a.created_at,a.attempt_id LIMIT p_limit) x;
 RETURN result;
END; $$;
ALTER FUNCTION core.query_orphaned_retained_processing(integer) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.query_orphaned_retained_processing(integer)
 FROM PUBLIC,agentdb_api,agentdb_queue_api,agentdb_queue_coordinator;
GRANT EXECUTE ON FUNCTION core.query_orphaned_retained_processing(integer) TO agentdb_coordinator;

ALTER FUNCTION core.attention_reason(text) RENAME TO attention_reason_before_orphan_hold;
REVOKE ALL ON FUNCTION core.attention_reason_before_orphan_hold(text)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
CREATE FUNCTION core.attention_reason(code text) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog AS $$
BEGIN
 IF code='queue_delivery_missing' THEN
  RETURN jsonb_build_object('code',code,'human_reason',
   'The agent lost the task needed to continue this invoice. Processing has been stopped for review.');
 END IF;
 RETURN core.attention_reason_before_orphan_hold(code);
END; $$;
ALTER FUNCTION core.attention_reason(text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.attention_reason(text)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;
