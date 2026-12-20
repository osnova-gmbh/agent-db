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
  ELSIF NOT EXISTS (SELECT FROM core.capability_grants g WHERE g.tenant_id=t AND g.principal_id=actor
      AND g.revoked_at IS NULL AND g.scope='{}'::jsonb
      AND g.capability IN (ex->>'capability',installed.module_key||'.*','admin.*')) THEN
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
