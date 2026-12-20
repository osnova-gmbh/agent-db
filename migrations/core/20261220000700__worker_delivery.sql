-- Resolve only bound worker exports against the installed artifact. A missing
-- exact grant is a readiness failure, never an invitation to use core authority.
CREATE FUNCTION core.worker_module_grants(t uuid, inst uuid)
RETURNS TABLE(module_key text, capability text, allowed boolean)
LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT DISTINCT b.module_key, ex->>'capability', EXISTS (
    SELECT FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=i.principal_id
      AND g.revoked_at IS NULL AND g.scope=jsonb_build_object('moduleKey',b.module_key)
      AND g.capability=ex->>'capability')
  FROM core.agent_installations i JOIN core.agent_installation_modules b USING(tenant_id,installation_id)
    JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    JOIN core.module_versions v ON v.module_key=b.module_key AND v.version=m.module_version
      AND v.artifact_sha256=m.artifact_sha256
    CROSS JOIN LATERAL jsonb_array_elements(v.manifest->'exports') ex
  WHERE i.tenant_id=t AND i.installation_id=inst AND m.status='active'
    AND ex->'callerKinds' ? 'fenced_worker'
    AND b.approved_exports @> jsonb_build_array(jsonb_build_object('key',ex->>'key',
      'kind',ex->>'kind','exportVersion',ex->>'version','contractId',ex->>'contractId'))
$$;
ALTER FUNCTION core.worker_module_grants(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_module_grants(uuid,uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.get_module_readiness(p_inst uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  deployment record;
  failures jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT i.tenant_id,i.version_id,i.lifecycle,d.deployment_id,d.pool_id INTO deployment
    FROM core.agent_installations i JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    JOIN core.deployment_pools p USING(tenant_id,pool_id)
    WHERE i.installation_id=p_inst AND i.lifecycle IN ('active','retained')
      AND d.lifecycle IN ('active','draining') AND p.lifecycle='active'
      AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
      AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id);
  IF NOT FOUND THEN PERFORM core.fail_closed('permission_denied','worker installation'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('moduleKey',module_key,'code','module_inactive',
    'message','Required module is inactive') ORDER BY module_key),'[]') INTO failures
    FROM core.agent_installation_modules JOIN core.tenant_module_installations USING(tenant_id,module_key)
    WHERE tenant_id=deployment.tenant_id AND installation_id=p_inst AND status <> 'active';
  SELECT failures || coalesce(jsonb_agg(jsonb_build_object('moduleKey',module_key,
    'code','missing_grant','message','Required module capability is missing') ORDER BY module_key),'[]')
    INTO failures FROM (SELECT DISTINCT module_key FROM core.worker_module_grants(deployment.tenant_id,p_inst)
      WHERE NOT allowed) denied;
  RETURN jsonb_build_object('ready',failures='[]'::jsonb,'installationId',p_inst,
    'agentVersionId',deployment.version_id,'deploymentId',deployment.deployment_id,
    'poolId',deployment.pool_id,'cohortStatus',deployment.lifecycle,
    'runtimeContinuationFormats',jsonb_build_array('cogit.runtime.continuation.v1','cogit.runtime.continuation.v2'),
    'databasePackages',core.installation_packages(deployment.tenant_id,p_inst),'failures',failures);
END;
$$;
-- A bound agent using the tenant resource facade must present the same
-- exact module scope. Preserve the existing tenant policy only for non-agents.
CREATE FUNCTION core.tenant_export_allowed(t uuid, actor uuid, module text, required_cap text)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.capability_grants g
    WHERE g.tenant_id=t AND g.principal_id=actor AND g.revoked_at IS NULL
      AND CASE WHEN EXISTS (SELECT FROM core.agent_installations i
        WHERE i.tenant_id=t AND i.principal_id=actor)
      THEN g.scope=jsonb_build_object('moduleKey',module) AND g.capability=required_cap
      ELSE g.scope='{}' AND g.capability IN(required_cap,module||'.*','admin.*') END)
$$;
ALTER FUNCTION core.tenant_export_allowed(uuid,uuid,text,text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_export_allowed(uuid,uuid,text,text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.module_dispatch(p jsonb, p_key text, p_hash bytea)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  t uuid; actor uuid := core.current_principal_id(); inst uuid; caller text;
  e core.executions; installed core.tenant_module_installations; manifest jsonb; ex jsonb;
  ctx jsonb; result jsonb; replay jsonb; prior text := current_setting('agentdb.module_context',true);
  operation text := 'module:' || (p->>'moduleKey') || ':' || (p->>'exportKey');
BEGIN
  IF core.current_scope()='worker' THEN
    PERFORM core.bind_worker_attempt((p->>'attemptId')::uuid,p->>'attemptToken');
    e := core.live_worker_execution((p->>'executionId')::uuid,(p->>'generation')::integer);
    IF e.attempt_id IS DISTINCT FROM (p->>'attemptId')::uuid THEN
      PERFORM core.fail_closed('stale_attempt','module execution'); END IF;
    SELECT installation_id INTO inst FROM core.runs WHERE tenant_id=e.tenant_id AND run_id=e.run_id;
    SELECT principal_id INTO actor FROM core.agent_installations
      WHERE tenant_id=e.tenant_id AND installation_id=inst AND lifecycle IN ('active','draining','retained');
    caller := 'fenced_worker';
  ELSE
    PERFORM core.require_scope('tenant'); caller := 'tenant_client';
  END IF;
  t := core.current_tenant_id();
  PERFORM core.require_active_tenant(t);
  IF actor IS NULL OR NOT EXISTS (SELECT FROM core.principals WHERE principal_id=actor AND status='active') THEN
    PERFORM core.fail_closed('permission_denied','module principal'); END IF;
  IF p->>'kind'='command' THEN
    SELECT * INTO installed FROM core.tenant_module_installations
      WHERE tenant_id=t AND module_key=p->>'moduleKey' AND status='active' FOR SHARE;
  ELSE
    SELECT * INTO installed FROM core.tenant_module_installations
      WHERE tenant_id=t AND module_key=p->>'moduleKey' AND status='active';
  END IF;
  SELECT v.manifest INTO manifest FROM core.module_versions v JOIN core.modules m USING(module_key)
    WHERE v.module_key=installed.module_key AND v.version=installed.module_version
      AND v.artifact_sha256=installed.artifact_sha256 AND m.publication_authority='approved_first_party'
      AND v.manifest#>>'{platform,contract,major}'='2';
  IF manifest IS NULL THEN PERFORM core.fail_closed('capability_not_installed','approved module'); END IF;
  SELECT value INTO ex FROM jsonb_array_elements(manifest->'exports')
    WHERE value->>'key'=p->>'exportKey' AND value->>'kind'=p->>'kind';
  IF ex IS NULL OR NOT coalesce(ex->'callerKinds' ? caller,false)
    OR jsonb_array_length(coalesce(ex->'requiredPolicies','[]'))<>0 THEN
    PERFORM core.fail_closed('permission_denied','module export'); END IF;
  IF caller='fenced_worker' AND NOT EXISTS (
    SELECT FROM core.agent_installation_modules b
    WHERE b.tenant_id=t AND b.installation_id=inst AND b.module_key=installed.module_key
      AND b.approved_exports @> jsonb_build_array(jsonb_build_object('key',ex->>'key',
        'kind',ex->>'kind','exportVersion',ex->>'version','contractId',ex->>'contractId'))) THEN
    PERFORM core.fail_closed('capability_not_installed','module binding'); END IF;
  IF (caller='fenced_worker' OR p ? 'moduleVersion') AND p->>'moduleVersion' IS DISTINCT FROM installed.module_version
    OR (caller='fenced_worker' OR p ? 'artifactSha256') AND p->>'artifactSha256' IS DISTINCT FROM installed.artifact_sha256
    OR (caller='fenced_worker' OR p ? 'exportVersion') AND p->>'exportVersion' IS DISTINCT FROM ex->>'version'
    OR (caller='fenced_worker' OR p ? 'contractId') AND p->>'contractId' IS DISTINCT FROM ex->>'contractId' THEN
    PERFORM core.fail_closed('version_conflict','module pins'); END IF;
  IF caller='fenced_worker' THEN
    PERFORM 1 FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=actor
      AND g.revoked_at IS NULL AND g.scope=jsonb_build_object('moduleKey',installed.module_key)
      AND g.capability=ex->>'capability' FOR SHARE;
    IF NOT FOUND THEN
      IF p->>'kind'='command' THEN PERFORM core.fail_closed('not_found','module export'); END IF;
      PERFORM core.fail_closed('permission_denied','module capability');
    END IF;
  ELSIF NOT core.tenant_export_allowed(t,actor,installed.module_key,ex->>'capability') THEN
    PERFORM core.fail_closed('permission_denied','module capability'); END IF;
  PERFORM core.assert_module_value(ex->'inputSchema',p->'input');
  IF p->>'kind'='command' THEN
    IF p_key IS NULL OR p_hash IS NULL THEN PERFORM core.fail_closed('validation_failed','module idempotency'); END IF;
    replay := core.claim_idempotency(t,actor,operation,p_key,p_hash);
    IF replay IS NOT NULL THEN RETURN replay; END IF;
  END IF;
  ctx := jsonb_build_object('tenantId',t,'moduleKey',installed.module_key,'installationId',inst,
    'callerKind',caller,'capabilities',jsonb_build_array(ex->>'capability'));
  PERFORM set_config('agentdb.module_context',ctx::text,true);
  EXECUTE format('SELECT %I.%I($1,$2)',installed.schema_name,ex->>'functionName') INTO result USING ctx,p->'input';
  PERFORM set_config('agentdb.module_context',coalesce(prior,''),true);
  PERFORM core.assert_module_value(ex->'outputSchema',result);
  IF p->>'kind'='command' THEN
    PERFORM core.finish_idempotency(t,actor,operation,p_key,200,result,NULL,NULL);
  END IF;
  RETURN result;
END $$;
CREATE OR REPLACE FUNCTION core.cmd_claim_work(p_attempt uuid, p_dispatch uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  actor uuid := core.current_principal_id();
  worker uuid := nullif(current_setting('agentdb.worker_id',true),'')::uuid;
  item core.work_items;
  route jsonb;
  grants jsonb;
  result jsonb;
  token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  deadline timestamptz := clock_timestamp()+interval '60 seconds';
BEGIN
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  SELECT wi.* INTO item FROM core.work_items wi JOIN core.runs r USING(tenant_id,run_id,definition_id)
    JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id,queue_name)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    WHERE wi.tenant_id=t AND w.worker_id=worker AND w.principal_id=actor AND w.status='active'
      AND w.revoked_at IS NULL AND d.lifecycle='active' AND wi.lifecycle='queued'
      AND wi.available_at<=clock_timestamp() AND wi.attempt_count<wi.max_attempts
      AND (wi.work_item_id=p_dispatch OR (p_dispatch IS NULL AND wi.job_id IS NULL))
    ORDER BY wi.priority DESC,wi.available_at,wi.created_at LIMIT 1 FOR UPDATE OF wi SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF item.task_id IS NOT NULL OR item.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.tasks task JOIN core.cases c USING(tenant_id,case_id)
      JOIN core.runs r USING(tenant_id,case_id,task_id)
      WHERE task.tenant_id=t AND task.task_id=item.task_id AND task.case_id=item.case_id
        AND r.run_id=item.run_id AND c.lifecycle IN ('open','in_progress')
        AND task.lifecycle IN ('ready','running') FOR SHARE OF task,c;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','claim parents'); END IF;
  END IF;
  SELECT jsonb_build_object('installationId',i.installation_id,'definitionId',i.definition_id,'versionId',i.version_id,
      'deploymentId',d.deployment_id,'poolId',d.pool_id,'agentPrincipalId',i.principal_id,
      'executableSha256',encode(v.artifact_digest,'hex'),'manifestSha256',v.config_fingerprint->>'manifestSha256') INTO route
    FROM core.runs r JOIN core.agent_installations i USING(tenant_id,definition_id,installation_id,version_id)
    JOIN core.agent_versions v USING(tenant_id,definition_id,version_id)
    JOIN core.agent_deployments d USING(tenant_id,definition_id,installation_id)
    WHERE r.tenant_id=t AND r.run_id=item.run_id AND d.lifecycle='active' AND i.lifecycle='active';
  IF route IS NULL THEN PERFORM core.fail_closed('invalid_transition','cohort'); END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object('name',capability,'scope',jsonb_build_object('moduleKey',module_key))
      ORDER BY capability,module_key),'[]') INTO grants
    FROM core.worker_module_grants(t,(route->>'installationId')::uuid) HAVING bool_and(allowed) IS NOT FALSE;
  IF grants IS NULL OR NOT (core.get_module_readiness((route->>'installationId')::uuid)->>'ready')::boolean THEN
    PERFORM core.fail_closed('permission_denied','worker installation not ready');
  END IF;
  result := core.claim_idempotency(t,actor,'queue_claim',p_key,p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.work_attempts(tenant_id,attempt_id,work_item_id,run_id,worker_id,generation,attempt_token_sha256,lease_expires_at)
    VALUES(t,p_attempt,item.work_item_id,item.run_id,worker,item.generation,sha256(convert_to(token,'UTF8')),deadline);
  UPDATE core.work_items SET lifecycle='claimed',attempt_count=attempt_count+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND work_item_id=item.work_item_id;
  UPDATE core.runs SET lifecycle='running',started_at=coalesce(started_at,clock_timestamp()),updated_at=clock_timestamp()
    WHERE tenant_id=t AND run_id=item.run_id;
  result := jsonb_build_object('contractVersion','agentdb.claim-resource.v2','tenantId',t,'tenantDerived',true,
    'principalId',route->'agentPrincipalId','effectiveCapabilities',grants,'route',route,
    'workItemId',item.work_item_id,'dispatchId',item.work_item_id,'attemptId',p_attempt,'generation',item.generation,
    'token',token,'leaseExpiresAt',to_char(deadline AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),'runId',item.run_id,'parentShape','run',
    'parents',jsonb_build_object('parentShape','run','runId',item.run_id),
    'input',item.payload->'input','context',item.payload->'context','release',item.payload->'release');
  IF item.payload ? 'resume' THEN
    result := result || jsonb_build_object('resume',item.payload->'resume');
  END IF;
  IF item.task_id IS NOT NULL THEN
    result := result || jsonb_build_object('parentShape','run_plus_task','parents',
      jsonb_build_object('parentShape','run_plus_task','runId',item.run_id,'caseId',item.case_id,'taskId',item.task_id));
  END IF;
  SELECT result || jsonb_build_object('modelSpend',core.model_spend_balance(t,item.run_id) ||
    jsonb_build_object('installationId',b.installation_id,'settingsSha256',encode(b.settings_sha256,'hex')))
    INTO result FROM core.run_model_spend b WHERE b.tenant_id=t AND b.run_id=item.run_id FOR SHARE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','run spend snapshot'); END IF;
  PERFORM core.finish_idempotency(t,actor,'queue_claim',p_key,201,result-'token','attempt',p_attempt);
  RETURN result;
END;
$$;

-- Never infer a checkpoint's execution from the attempt's most recent execution.
-- Pre-upgrade checkpoints lack that proof and cannot authorize a continuation.
ALTER TABLE core.checkpoints ADD COLUMN execution_id uuid,
  ADD FOREIGN KEY (tenant_id,execution_id) REFERENCES core.executions(tenant_id,execution_id);

CREATE OR REPLACE FUNCTION core.cmd_create_checkpoint(p_id uuid, p_execution uuid, p_generation integer, p_state jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution,p_generation);
BEGIN
  INSERT INTO core.checkpoints(tenant_id,checkpoint_id,run_id,work_item_id,attempt_id,generation,execution_id,state,state_sha256)
    VALUES(e.tenant_id,p_id,e.run_id,e.work_item_id,e.attempt_id,p_generation,p_execution,p_state,
      sha256(convert_to(p_state::text,'UTF8')));
  RETURN jsonb_build_object('checkpointId',p_id,'executionId',p_execution,'format',p_state->>'format');
END;
$$;

CREATE OR REPLACE FUNCTION core.cmd_park_attempt(p_attempt uuid, p_generation integer, p_checkpoint uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  a core.work_attempts := core.live_worker_attempt(p_attempt,p_generation);
  item core.work_items;
  cp core.checkpoints;
  waiting boolean;
  successor uuid;
  resume jsonb;
BEGIN
  PERFORM core.queue_require_recovery_active();
  SELECT * INTO item FROM core.work_items WHERE tenant_id=a.tenant_id AND run_id=a.run_id
    AND work_item_id=a.work_item_id AND generation=p_generation AND lifecycle='claimed' FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','park predecessor'); END IF;
  SELECT c.* INTO cp FROM core.checkpoints c
    JOIN core.executions e USING(tenant_id,run_id,work_item_id,attempt_id,generation,execution_id)
    WHERE c.tenant_id=a.tenant_id AND c.attempt_id=p_attempt AND c.run_id=a.run_id
      AND c.work_item_id=a.work_item_id AND c.generation=p_generation AND e.status='running'
    ORDER BY c.created_at DESC,c.checkpoint_id DESC LIMIT 1 FOR UPDATE OF e;
  IF NOT FOUND OR cp.checkpoint_id IS DISTINCT FROM p_checkpoint OR cp.format_version<>2
    OR cp.state->>'format' IS DISTINCT FROM 'agentdb.checkpoint.v2'
    OR cp.state->>'resumeFormat' IS DISTINCT FROM 'agentdb.checkpoint.v2'
    OR octet_length(convert_to(cp.state::text,'UTF8'))>65536 THEN
    PERFORM core.fail_closed('invalid_transition','current checkpoint v2 required');
  END IF;
  waiting := cp.state->'pendingWaits' IS DISTINCT FROM '[]'::jsonb OR EXISTS (
    SELECT FROM core.waits w WHERE w.tenant_id=a.tenant_id AND w.status='waiting'
      AND (w.run_id=a.run_id OR w.case_id=item.case_id OR w.task_id=item.task_id));
  resume := jsonb_build_object('checkpointId',p_checkpoint,'artifactId',p_checkpoint,
    'priorExecutionId',cp.execution_id,'checkpointFormat','agentdb.checkpoint.v2',
    'sha256',encode(cp.state_sha256,'hex'),'byteLength',octet_length(convert_to(cp.state::text,'UTF8')),
    'mediaType','application/json','classification','internal','classificationRegistryVersion',1,
    'delivery',jsonb_build_object('inlineUtf8',cp.state::text));
  UPDATE core.executions SET status='parked',finished_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND execution_id=cp.execution_id;
  UPDATE core.work_attempts SET lifecycle='parked',finished_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND attempt_id=p_attempt;
  UPDATE core.work_items SET lifecycle=CASE WHEN waiting THEN 'parked' ELSE 'settled' END,
    settlement_kind=CASE WHEN NOT waiting THEN 'continued' END,
    payload=item.payload||jsonb_build_object('resume',resume),updated_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND work_item_id=a.work_item_id;
  UPDATE core.runs SET lifecycle=CASE WHEN waiting THEN 'waiting' ELSE 'queued' END,
    version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=a.tenant_id AND run_id=a.run_id AND lifecycle='running';
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','park run'); END IF;
  IF NOT waiting THEN
    IF item.job_id IS NOT NULL AND nullif(current_setting('agentdb.queue_transaction_nonce',true),'') IS NULL THEN
      PERFORM core.fail_closed('invalid_transition','broker transaction required');
    END IF;
    INSERT INTO core.work_items(tenant_id,run_id,task_id,case_id,definition_id,queue_name,parent_work_item_id,
      root_work_item_id,generation,priority,max_attempts,payload)
      VALUES(a.tenant_id,a.run_id,item.task_id,item.case_id,item.definition_id,item.queue_name,item.work_item_id,
        coalesce(item.root_work_item_id,item.work_item_id),item.generation+1,item.priority,item.max_attempts,
        item.payload||jsonb_build_object('resume',resume)) RETURNING work_item_id INTO successor;
  END IF;
  RETURN jsonb_strip_nulls(jsonb_build_object('attemptId',p_attempt,'lifecycle','parked','checkpointId',p_checkpoint,
    'priorExecutionId',cp.execution_id,'waiting',waiting,'successorDispatchId',successor));
END;
$$;

-- The queue role can bind only the child inserted by its own park transaction.
CREATE FUNCTION core.queue_bind_transaction_job(p_dispatch uuid,p_job uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  PERFORM core.require_scope('worker');
  UPDATE core.work_items i SET job_id=p_job,updated_at=clock_timestamp()
    FROM core.work_attempts a
    WHERE i.tenant_id=core.current_tenant_id() AND i.work_item_id=p_dispatch
      AND i.xmin=pg_current_xact_id()::xid AND i.lifecycle='queued' AND i.job_id IS NULL AND p_job IS NOT NULL
      AND a.tenant_id=i.tenant_id AND a.work_item_id=i.parent_work_item_id AND a.run_id=i.run_id
      AND a.attempt_id=current_setting('agentdb.attempt_id')::uuid AND a.lifecycle='parked';
  IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','park dispatch'); END IF;
END;
$$;
ALTER FUNCTION core.queue_bind_transaction_job(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_bind_transaction_job(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_bind_transaction_job(uuid,uuid) TO agentdb_queue_api;

CREATE FUNCTION core.queue_transaction_fair_priority(p_dispatch uuid)
RETURNS integer
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  item core.work_items;
  backlog bigint;
  seconds bigint;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO item FROM core.work_items
   WHERE tenant_id = core.current_tenant_id() AND work_item_id = p_dispatch
     AND xmin=pg_current_xact_id()::xid AND lifecycle='queued' AND job_id IS NULL;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'dispatch');
  END IF;
  SELECT count(*) INTO backlog FROM core.work_items
   WHERE tenant_id = item.tenant_id AND queue_name = item.queue_name
     AND work_item_id <> item.work_item_id AND lifecycle IN ('queued', 'claimed')
     AND job_id IS NOT NULL;
  seconds := GREATEST(0, floor(extract(epoch FROM clock_timestamp() - timestamptz '2026-01-01 00:00:00+00')))::bigint;
  RETURN -LEAST(seconds + 60 * backlog, 2147483647)::integer;
END;
$$;
ALTER FUNCTION core.queue_transaction_fair_priority(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_transaction_fair_priority(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_transaction_fair_priority(uuid)
  TO agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.queue_delivery_target(p_attempt uuid, p_principal uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  target jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT jsonb_build_object('queueName',wi.queue_name,'retryLimit',wi.max_attempts-1,'jobId',wi.job_id,'attemptGeneration',wa.generation,
    'expirationDeadline',wa.lease_expires_at,'heartbeatDeadline',wa.lease_expires_at) INTO target
    FROM core.work_attempts wa JOIN core.work_items wi USING(tenant_id,work_item_id)
    WHERE wa.tenant_id=core.current_tenant_id() AND wa.attempt_id=p_attempt
      AND core.current_principal_id()=p_principal AND wi.job_id IS NOT NULL;
  RETURN target;
END;
$$;

CREATE OR REPLACE FUNCTION core.queue_replay_claim(p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  replay core.idempotency_records%ROWTYPE;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO replay FROM core.idempotency_records
    WHERE tenant_id=core.current_tenant_id() AND principal_id=core.current_principal_id()
      AND operation='queue_claim' AND idempotency_key=p_key;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF replay.request_sha256 <> p_hash THEN PERFORM core.fail_closed('idempotency_conflict','claim'); END IF;
  -- Keep bearer material out of idempotency records. Reissue only for the
  -- same active lease and worker, invalidating the previous attempt bearer.
  IF replay.status <> 'completed' THEN PERFORM core.fail_closed('conflict','claim in progress'); END IF;
  DECLARE
    token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  BEGIN
    UPDATE core.work_attempts SET attempt_token_sha256=sha256(convert_to(token,'UTF8'))
      WHERE tenant_id=replay.tenant_id AND attempt_id=replay.resource_id AND lifecycle='active'
        AND lease_expires_at>clock_timestamp() AND worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid;
    IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt','claim expired'); END IF;
    IF NOT (core.get_module_readiness((replay.response#>>'{route,installationId}')::uuid)->>'ready')::boolean
      OR replay.response->'effectiveCapabilities' IS DISTINCT FROM (
        SELECT coalesce(jsonb_agg(jsonb_build_object('name',capability,'scope',jsonb_build_object('moduleKey',module_key))
          ORDER BY capability,module_key),'[]') FROM core.worker_module_grants(replay.tenant_id,
            (replay.response#>>'{route,installationId}')::uuid) WHERE allowed) THEN
      PERFORM core.fail_closed('permission_denied','claim authority changed');
    END IF;
    RETURN jsonb_set(replay.response,'{token}',to_jsonb(token)) ||
      CASE WHEN replay.response ? 'delivery' THEN
        jsonb_build_object('delivery',(replay.response->'delivery')||jsonb_build_object('token',token))
      ELSE '{}'::jsonb END;
  END;
END;
$$;

CREATE OR REPLACE FUNCTION core.module_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE resources jsonb;
BEGIN
  PERFORM core.require_scope('tenant');
  PERFORM core.require_active_tenant(core.current_tenant_id());
  SELECT coalesce(jsonb_agg(r.value || jsonb_build_object('moduleKey',i.module_key,
    'moduleVersion',i.module_version,'artifactSha256',i.artifact_sha256) ORDER BY i.module_key,r.value->>'key'),'[]')
    INTO resources
    FROM core.tenant_module_installations i JOIN core.module_versions v
      ON v.module_key=i.module_key AND v.version=i.module_version AND v.artifact_sha256=i.artifact_sha256
    JOIN core.modules m ON m.module_key=i.module_key
    CROSS JOIN LATERAL jsonb_array_elements(v.manifest->'resources') r(value)
    WHERE i.tenant_id=core.current_tenant_id() AND i.status='active'
      AND m.publication_authority='approved_first_party' AND v.manifest#>>'{platform,contract,major}'='2'
      AND EXISTS(SELECT FROM jsonb_array_elements(v.manifest->'exports') e(value)
        WHERE e.value->>'key'=r.value->>'list' AND e.value->'callerKinds' ? 'tenant_client'
          AND core.tenant_export_allowed(i.tenant_id,core.current_principal_id(),i.module_key,e.value->>'capability'));
  RETURN jsonb_build_object('formatVersion',1,'resources',resources,'packageContracts','[]'::jsonb);
END $$;

-- A new attempt may read the completed step's evidence only when its exact
-- checkpoint commits the predecessor execution, artifact, digest, size and MIME.
CREATE OR REPLACE FUNCTION core.cmd_get_claim_artifact(p_attempt uuid, p_artifact uuid, p_token text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT core.artifact_resource(ar)||jsonb_build_object('handle',ar.storage_handle) INTO result
    FROM core.work_attempts wa JOIN core.work_items i USING(tenant_id,work_item_id,run_id)
    JOIN core.artifacts ar USING(tenant_id,run_id)
    WHERE wa.tenant_id=core.current_tenant_id() AND wa.attempt_id=p_attempt AND ar.artifact_id=p_artifact
      AND ar.status='finalized' AND wa.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,wa.worker_id)
      AND (ar.work_item_id=i.work_item_id OR (ar.work_item_id=i.parent_work_item_id AND EXISTS (
        SELECT FROM core.checkpoints cp
          CROSS JOIN LATERAL jsonb_path_query(cp.state,
            'strict $.runtime.pipelines.*.steps.* ? (@.phase == "completed").result','{}',true) evidence
        WHERE cp.tenant_id=i.tenant_id AND cp.run_id=i.run_id AND cp.work_item_id=i.parent_work_item_id
          AND cp.checkpoint_id=(i.payload#>>'{resume,checkpointId}')::uuid
          AND cp.execution_id::text=i.payload#>>'{resume,priorExecutionId}'
          AND ar.metadata->>'executionId'=cp.execution_id::text
          AND evidence @> jsonb_build_object('id',ar.artifact_id,'size',ar.byte_size,'mime_type',ar.media_type,
            'metadata',jsonb_build_object('hash',encode(ar.content_sha256,'hex'))))));
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','claim artifact'); END IF;
  RETURN result;
END;
$$;
