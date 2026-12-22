-- Restore four behaviours the timestamp baseline lost (last numbered definitions: 000074,
-- 000185-000186, 000116 and 000192), adapted to the baseline tables:
--   1. core.create_work_with_dispatch: owner-only primitive that creates task-shaped work.
--      Baseline work items always carry their lineage run (routing pin: installation,
--      definition, queue), so a task-shaped item supersedes a run-rooted predecessor and is
--      presented to the worker as parentShape 'task' (no runId, no modelSpend). On the single
--      service queue a dispatch is its work item, so the dispatch id equals the work item id.
--   2. Retained-cohort draining: the worker of a retained (draining) deployment authenticates,
--      reads readiness and claims only while that cohort still has unfinished work, and only
--      work admitted to that cohort's installation. Retirement refuses while work remains.
--   3. Same-key park replay: a park commits its receipt in core.idempotency_records under the
--      worker principal, so a repeated park whose response was lost can be answered with the
--      original receipt (read by the API after the live-attempt check fails).
--   4. A checkpoint above the 65536-byte claim limit is rejected when it is written.

-- 2. Unfinished work pinned to one installation (000185 cohort_has_unfinished_work): open runs,
-- unsettled work items and processing items, and unfinished actions bound to work.
CREATE INDEX runs_installation_open_idx ON core.runs (tenant_id, installation_id)
  WHERE lifecycle IN ('queued', 'running', 'waiting');

CREATE FUNCTION core.cohort_has_unfinished_work(p_tenant uuid, p_installation uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.runs r
     WHERE r.tenant_id = p_tenant AND r.installation_id = p_installation
       AND r.lifecycle IN ('queued', 'running', 'waiting')
  ) OR EXISTS (
    SELECT FROM core.runs r JOIN core.work_items w USING (tenant_id, run_id)
     WHERE r.tenant_id = p_tenant AND r.installation_id = p_installation
       AND w.lifecycle IN ('queued', 'claimed', 'parked')
  ) OR EXISTS (
    -- 'held' is the baseline's further non-terminal processing state.
    SELECT FROM core.runs r JOIN core.processing_items p USING (tenant_id, run_id)
     WHERE r.tenant_id = p_tenant AND r.installation_id = p_installation
       AND p.state IN ('queued', 'processing', 'retry', 'paused', 'held', 'review_required')
  ) OR EXISTS (
    SELECT FROM core.runs r JOIN core.actions a USING (tenant_id, run_id)
     WHERE r.tenant_id = p_tenant AND r.installation_id = p_installation
       AND a.work_item_id IS NOT NULL
       AND a.lifecycle NOT IN ('succeeded', 'failed', 'rejected', 'cancelled')
  );
$$;
ALTER FUNCTION core.cohort_has_unfinished_work(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cohort_has_unfinished_work(uuid, uuid) FROM PUBLIC;

-- A deployment serves workers while active, or while retained and still draining its own work.
CREATE FUNCTION core.deployment_accepts_work(p_tenant uuid, p_deployment uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $$
DECLARE d core.agent_deployments; i core.agent_installations;
BEGIN
  SELECT * INTO d FROM core.agent_deployments WHERE tenant_id = p_tenant AND deployment_id = p_deployment;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO i FROM core.agent_installations
   WHERE tenant_id = d.tenant_id AND installation_id = d.installation_id;
  IF NOT FOUND OR i.definition_id IS DISTINCT FROM d.definition_id THEN RETURN false; END IF;
  IF d.lifecycle = 'active' AND i.lifecycle = 'active' THEN RETURN true; END IF;
  RETURN d.lifecycle = 'draining' AND i.lifecycle = 'retained'
    AND core.cohort_has_unfinished_work(d.tenant_id, d.installation_id);
END;
$$;
ALTER FUNCTION core.deployment_accepts_work(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.deployment_accepts_work(uuid, uuid) FROM PUBLIC;

-- The bound pool of a live enrollment, for credential resolution and the test fixture.
CREATE FUNCTION core.pool_accepts_worker(p_tenant uuid, p_pool uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.agent_deployments d
     WHERE d.tenant_id = p_tenant AND d.pool_id = p_pool
       AND core.deployment_accepts_work(d.tenant_id, d.deployment_id)
  );
$$;
ALTER FUNCTION core.pool_accepts_worker(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.pool_accepts_worker(uuid, uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.resolve_worker_credential(p_digest bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  prior_scope text := core.current_scope();
  result jsonb;
BEGIN
  PERFORM set_config('agentdb.scope','platform',true);
  result := (SELECT jsonb_build_object('workerPrincipalId',w.principal_id,'tenantId',w.tenant_id,'workerId',w.worker_id,'poolId',w.pool_id)
    FROM core.pool_workers w JOIN core.deployment_pools p USING(tenant_id,pool_id)
    JOIN core.principals a ON a.principal_id=w.principal_id JOIN core.tenants t USING(tenant_id)
    WHERE w.token_sha256=p_digest AND w.status='active' AND w.revoked_at IS NULL
      AND a.status='active' AND p.lifecycle='active' AND t.lifecycle='active'
      AND core.pool_accepts_worker(w.tenant_id,w.pool_id));
  PERFORM set_config('agentdb.scope',coalesce(prior_scope,''),true);
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION core.worker_queue_names(p_pool uuid)
RETURNS text[]
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  names text[];
BEGIN
  PERFORM core.require_scope('worker');
  SELECT array_agg(DISTINCT d.queue_name ORDER BY d.queue_name) INTO names
    FROM core.pool_workers w JOIN core.agent_deployments d USING(tenant_id,pool_id)
    JOIN core.deployment_pools p USING(tenant_id,pool_id)
    WHERE w.pool_id=p_pool AND w.principal_id=core.current_principal_id()
      AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id)
      AND w.status='active' AND w.revoked_at IS NULL AND p.lifecycle='active'
      AND core.deployment_accepts_work(d.tenant_id,d.deployment_id);
  IF names IS NULL THEN PERFORM core.fail_closed('permission_denied','pool membership'); END IF;
  RETURN names;
END;
$$;

-- The contract reports a draining deployment as the retained cohort it serves.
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
  SELECT i.tenant_id,i.version_id,i.lifecycle,d.deployment_id,d.pool_id,d.lifecycle AS cohort INTO deployment
    FROM core.agent_installations i JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    JOIN core.deployment_pools p USING(tenant_id,pool_id)
    WHERE i.installation_id=p_inst AND p.lifecycle='active'
      AND core.deployment_accepts_work(d.tenant_id,d.deployment_id)
      AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
      AND w.worker_id=coalesce(nullif(current_setting('agentdb.worker_id',true),'')::uuid,w.worker_id);
  -- 000186: an installation outside the worker's live cohort is not found.
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','agent installation'); END IF;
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
    'poolId',deployment.pool_id,
    'cohortStatus',CASE deployment.cohort WHEN 'draining' THEN 'retained' ELSE 'active' END,
    'runtimeContinuationFormats',jsonb_build_array('cogit.runtime.continuation.v1','cogit.runtime.continuation.v2'),
    'databasePackages',core.installation_packages(deployment.tenant_id,p_inst),'failures',failures);
END;
$$;

-- Whether the bound worker may claim this dispatch: its run's cohort includes the worker's pool.
CREATE FUNCTION core.worker_may_claim(p_tenant uuid, p_dispatch uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.work_items wi JOIN core.runs r USING(tenant_id,run_id,definition_id)
      JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id,queue_name)
      JOIN core.pool_workers w USING(tenant_id,pool_id)
     WHERE wi.tenant_id=p_tenant AND wi.work_item_id=p_dispatch
       AND w.worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid
       AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
       AND core.deployment_accepts_work(d.tenant_id,d.deployment_id)
  );
$$;
ALTER FUNCTION core.worker_may_claim(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_may_claim(uuid, uuid) FROM PUBLIC;

-- 1 and 2: claim the bound worker's own cohort work, presenting task-shaped work as such.
-- A pending wait (case or task 'waiting') does not make a parent terminal (as in
-- cmd_resume_task); work for a task that waits can still be claimed and parked.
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
  task_only boolean;
  token text := replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  deadline timestamptz := clock_timestamp()+interval '60 seconds';
BEGIN
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  SELECT wi.* INTO item FROM core.work_items wi JOIN core.runs r USING(tenant_id,run_id,definition_id)
    JOIN core.agent_deployments d USING(tenant_id,installation_id,definition_id,queue_name)
    JOIN core.pool_workers w USING(tenant_id,pool_id)
    WHERE wi.tenant_id=t AND w.worker_id=worker AND w.principal_id=actor AND w.status='active'
      AND w.revoked_at IS NULL AND core.deployment_accepts_work(d.tenant_id,d.deployment_id)
      AND wi.lifecycle='queued'
      AND wi.available_at<=clock_timestamp() AND wi.attempt_count<wi.max_attempts
      AND (wi.work_item_id=p_dispatch OR (p_dispatch IS NULL AND wi.job_id IS NULL))
    ORDER BY wi.priority DESC,wi.available_at,wi.created_at LIMIT 1 FOR UPDATE OF wi SKIP LOCKED;
  IF NOT FOUND THEN RETURN NULL; END IF;
  task_only := item.payload->>'parentShape' = 'task';
  IF item.task_id IS NOT NULL OR item.case_id IS NOT NULL THEN
    PERFORM 1 FROM core.tasks task JOIN core.cases c USING(tenant_id,case_id)
      JOIN core.runs r USING(tenant_id,case_id,task_id)
      WHERE task.tenant_id=t AND task.task_id=item.task_id AND task.case_id=item.case_id
        AND r.run_id=item.run_id AND c.lifecycle IN ('open','in_progress','waiting')
        AND task.lifecycle IN ('ready','running','waiting') FOR SHARE OF task,c;
    IF NOT FOUND THEN PERFORM core.fail_closed('invalid_transition','claim parents'); END IF;
  END IF;
  IF task_only AND (item.task_id IS NULL OR item.case_id IS NULL) THEN
    PERFORM core.fail_closed('invalid_transition','task-only parents');
  END IF;
  SELECT jsonb_build_object('installationId',i.installation_id,'definitionId',i.definition_id,'versionId',i.version_id,
      'deploymentId',d.deployment_id,'poolId',d.pool_id,'agentPrincipalId',i.principal_id,
      'executableSha256',encode(v.artifact_digest,'hex'),'manifestSha256',v.config_fingerprint->>'manifestSha256') INTO route
    FROM core.runs r JOIN core.agent_installations i USING(tenant_id,definition_id,installation_id,version_id)
    JOIN core.agent_versions v USING(tenant_id,definition_id,version_id)
    JOIN core.agent_deployments d USING(tenant_id,definition_id,installation_id)
    WHERE r.tenant_id=t AND r.run_id=item.run_id AND core.deployment_accepts_work(d.tenant_id,d.deployment_id);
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
  IF task_only THEN
    -- Task-only work exposes no run parent and no run spend (claim contract).
    result := (result - 'runId') || jsonb_build_object('parentShape','task','parents',
      jsonb_build_object('parentShape','task','caseId',item.case_id,'taskId',item.task_id));
  ELSE
    IF item.task_id IS NOT NULL THEN
      result := result || jsonb_build_object('parentShape','run_plus_task','parents',
        jsonb_build_object('parentShape','run_plus_task','runId',item.run_id,'caseId',item.case_id,'taskId',item.task_id));
    END IF;
    SELECT result || jsonb_build_object('modelSpend',core.model_spend_balance(t,item.run_id) ||
      jsonb_build_object('installationId',b.installation_id,'settingsSha256',encode(b.settings_sha256,'hex')))
      INTO result FROM core.run_model_spend b WHERE b.tenant_id=t AND b.run_id=item.run_id FOR SHARE;
    IF NOT FOUND THEN PERFORM core.fail_closed('not_found','run spend snapshot'); END IF;
  END IF;
  PERFORM core.finish_idempotency(t,actor,'queue_claim',p_key,201,result-'token','attempt',p_attempt);
  RETURN result;
END;
$$;

-- A job of another cohort on the shared definition queue is reported as foreign before any
-- fence or attempt, so the claim scan can leave it untouched for that cohort's workers.
CREATE OR REPLACE FUNCTION core.queue_claim_delivery(p_dispatch uuid, p_job uuid, p_retry integer, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid := core.current_tenant_id();
  attempt uuid := gen_random_uuid();
  result jsonb;
  expired uuid;
BEGIN
  IF NOT EXISTS(SELECT FROM core.work_items WHERE tenant_id=t AND work_item_id=p_dispatch AND job_id=p_job) THEN
    PERFORM core.fail_closed('not_found','job');
  END IF;
  PERFORM core.require_scope('worker');
  PERFORM core.queue_require_recovery_active();
  -- Older servers could commit completion without settling pg-boss. Drain
  -- only the exact job on this worker's own cohort queue, without a new attempt.
  IF EXISTS (
    SELECT FROM core.work_items i JOIN core.agent_deployments d USING(tenant_id,definition_id,queue_name)
      JOIN core.pool_workers w USING(tenant_id,pool_id)
     WHERE i.tenant_id=t AND i.work_item_id=p_dispatch AND i.job_id=p_job
       AND i.lifecycle='settled' AND core.deployment_accepts_work(d.tenant_id,d.deployment_id)
       AND w.worker_id=nullif(current_setting('agentdb.worker_id',true),'')::uuid
       AND w.principal_id=core.current_principal_id() AND w.status='active' AND w.revoked_at IS NULL
  ) THEN RETURN jsonb_build_object('settled',true); END IF;
  IF NOT core.worker_may_claim(t,p_dispatch) THEN RETURN jsonb_build_object('foreign',true); END IF;
  SELECT a.attempt_id INTO expired
    FROM core.work_items i JOIN core.work_attempts a USING (tenant_id,work_item_id,generation)
   WHERE i.tenant_id=t AND i.work_item_id=p_dispatch AND i.job_id=p_job
     AND i.lifecycle='claimed' AND i.attempt_count<i.max_attempts
     AND a.lifecycle='active' AND a.lease_expires_at<=clock_timestamp()
     AND a.delivery_generation < p_retry
   FOR UPDATE OF a,i;
  IF FOUND THEN
    UPDATE core.work_attempts SET lifecycle='expired',finished_at=clock_timestamp()
     WHERE tenant_id=t AND attempt_id=expired;
    UPDATE core.executions SET status='failed',finished_at=clock_timestamp()
     WHERE tenant_id=t AND attempt_id=expired AND status='running';
    UPDATE core.work_items SET lifecycle='queued',generation=generation+1,updated_at=clock_timestamp()
     WHERE tenant_id=t AND work_item_id=p_dispatch;
  END IF;
  result := core.cmd_claim_work(attempt,p_dispatch,p_key,p_hash);
  IF result IS NULL THEN PERFORM core.fail_closed('stale_attempt','delivery'); END IF;
  UPDATE core.work_attempts SET delivery_generation=p_retry WHERE tenant_id=t AND attempt_id=attempt;
  result := result||jsonb_build_object('delivery',jsonb_build_object('contractVersion','pgboss-1','jobId',p_job,
    'deliveryGeneration',p_retry,'businessKey','work:'||p_dispatch::text,'attemptId',attempt,'token',result->'token'));
  PERFORM core.finish_idempotency(t,core.current_principal_id(),'queue_claim',p_key,201,
    (result-'token')#-'{delivery,token}','attempt',attempt);
  RETURN result;
END;
$$;

-- 2. Cohort transitions (000185 retain/retire): retire requires the retained cohort and
-- refuses while any work admitted to its installation remains unfinished.
CREATE FUNCTION core.transition_agent_cohort_rows(p_tenant uuid, p_inst uuid, p_dep uuid, p_transition text)
RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE i core.agent_installations; d core.agent_deployments;
BEGIN
  IF p_transition IS NULL OR p_transition NOT IN ('retain','retire') THEN
    PERFORM core.fail_closed('validation_failed','transition');
  END IF;
  SELECT * INTO i FROM core.agent_installations
   WHERE tenant_id=p_tenant AND installation_id=p_inst AND lifecycle <> 'retired' FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','installation'); END IF;
  SELECT * INTO d FROM core.agent_deployments
   WHERE tenant_id=p_tenant AND installation_id=p_inst AND deployment_id=p_dep AND lifecycle <> 'retired' FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','deployment'); END IF;
  IF p_transition='retain' THEN
    IF i.lifecycle <> 'active' OR d.lifecycle <> 'active' OR d.definition_id IS DISTINCT FROM i.definition_id THEN
      PERFORM core.fail_closed('invalid_transition','active cohort required');
    END IF;
  ELSE
    IF i.lifecycle <> 'retained' OR d.lifecycle <> 'draining' THEN
      PERFORM core.fail_closed('invalid_transition','retained cohort required');
    END IF;
    IF core.cohort_has_unfinished_work(p_tenant,p_inst) THEN
      PERFORM core.fail_closed('invalid_transition','retained work remains');
    END IF;
  END IF;
  UPDATE core.agent_installations SET lifecycle=CASE p_transition WHEN 'retain' THEN 'retained' ELSE 'retired' END,
    version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=p_tenant AND installation_id=p_inst;
  UPDATE core.agent_deployments SET lifecycle=CASE p_transition WHEN 'retain' THEN 'draining' ELSE 'retired' END,
    version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=p_tenant AND installation_id=p_inst AND deployment_id=p_dep;
  RETURN jsonb_build_object('installationId',p_inst,'deploymentId',p_dep,
    'status',CASE p_transition WHEN 'retain' THEN 'retained' ELSE 'disabled' END);
END;
$$;
ALTER FUNCTION core.transition_agent_cohort_rows(uuid, uuid, uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.transition_agent_cohort_rows(uuid, uuid, uuid, text) FROM PUBLIC;

CREATE OR REPLACE FUNCTION core.cmd_transition_agent_cohort(p_tenant uuid, p_inst uuid, p_dep uuid, p_transition text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'transition_agent_cohort';
BEGIN
  PERFORM core.require_scope('platform');
  t := p_tenant;
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  result := core.transition_agent_cohort_rows(t, p_inst, p_dep, p_transition);
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 200, result, operation_name, p_dep);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;

-- Internal deployment transitions (000185), callable by the owner only.
CREATE FUNCTION core.retain_agent_cohort(p_tenant uuid, p_installation uuid, p_deployment uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  RETURN core.transition_agent_cohort_rows(p_tenant, p_installation, p_deployment, 'retain');
END;
$$;
ALTER FUNCTION core.retain_agent_cohort(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.retain_agent_cohort(uuid, uuid, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

CREATE FUNCTION core.retire_agent_cohort(p_tenant uuid, p_installation uuid, p_deployment uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
BEGIN
  RETURN core.transition_agent_cohort_rows(p_tenant, p_installation, p_deployment, 'retire');
END;
$$;
ALTER FUNCTION core.retire_agent_cohort(uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.retire_agent_cohort(uuid, uuid, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

-- 1. Task-shaped work (000074 create_work_with_dispatch), owner-only as before.
CREATE FUNCTION core.validate_work_parent_shape(
  p_parent_shape text, p_run_id uuid, p_case_id uuid, p_task_id uuid
) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF p_parent_shape IS NULL OR p_parent_shape NOT IN ('run', 'task', 'run_plus_task') THEN
    PERFORM core.fail_closed('validation_failed', 'parent shape');
  END IF;
  IF p_run_id IS NULL AND p_task_id IS NULL AND p_case_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'parentless work');
  END IF;
  IF p_case_id IS NOT NULL AND p_task_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'case-only work');
  END IF;
  IF p_parent_shape = 'run' AND (p_run_id IS NULL OR p_case_id IS NOT NULL OR p_task_id IS NOT NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'run-only shape');
  END IF;
  IF p_parent_shape = 'task' AND (p_task_id IS NULL OR p_case_id IS NULL OR p_run_id IS NOT NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'task-only shape');
  END IF;
  IF p_parent_shape = 'run_plus_task'
     AND (p_run_id IS NULL OR p_task_id IS NULL OR p_case_id IS NULL) THEN
    PERFORM core.fail_closed('validation_failed', 'run-plus-task shape');
  END IF;
END;
$$;
ALTER FUNCTION core.validate_work_parent_shape(text, uuid, uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.validate_work_parent_shape(text, uuid, uuid, uuid) FROM PUBLIC;

-- Baseline adaptation: every work item carries the run that pins its route, so new work
-- supersedes a run-rooted predecessor (the successor is the predecessor's single child) and
-- keeps its input, context and release. The pool must be the run cohort's pool, and the
-- caller binds the queue job (queue_admission_target/queue_bind_job) as for any admission.
CREATE FUNCTION core.create_work_with_dispatch(
  p_tenant uuid, p_work_item_id uuid, p_dispatch_id uuid, p_parent_shape text,
  p_run_id uuid, p_case_id uuid, p_task_id uuid, p_pool_id uuid, p_generation integer,
  p_root_work_item_id uuid, p_supersedes_work_item_id uuid, p_supersedes_dispatch_id uuid,
  p_resume_checkpoint_id uuid, p_prior_execution_id uuid, p_outbox_extra jsonb,
  p_predecessor_required_lifecycle text DEFAULT NULL
) RETURNS jsonb LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE
  v_pred core.work_items%ROWTYPE;
  v_run core.runs%ROWTYPE;
  v_root uuid;
  v_payload jsonb;
BEGIN
  PERFORM core.validate_work_parent_shape(p_parent_shape, p_run_id, p_case_id, p_task_id);
  IF p_work_item_id IS NULL OR p_dispatch_id IS DISTINCT FROM p_work_item_id THEN
    PERFORM core.fail_closed('validation_failed', 'a dispatch is its work item');
  END IF;
  IF p_outbox_extra IS NOT NULL AND jsonb_typeof(p_outbox_extra) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed', 'outbox extra');
  END IF;
  IF p_supersedes_work_item_id IS NULL THEN
    PERFORM core.fail_closed('validation_failed', 'run-rooted predecessor required');
  END IF;
  SELECT * INTO v_pred FROM core.work_items
   WHERE tenant_id = p_tenant AND work_item_id = p_supersedes_work_item_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'predecessor work'); END IF;
  IF p_predecessor_required_lifecycle IS NOT NULL
     AND v_pred.lifecycle IS DISTINCT FROM p_predecessor_required_lifecycle THEN
    PERFORM core.fail_closed('validation_failed', 'predecessor lifecycle');
  END IF;
  IF p_supersedes_dispatch_id IS NOT NULL AND p_supersedes_dispatch_id <> v_pred.work_item_id THEN
    PERFORM core.fail_closed('validation_failed', 'predecessor dispatch');
  END IF;
  IF p_case_id IS DISTINCT FROM v_pred.case_id OR p_task_id IS DISTINCT FROM v_pred.task_id
     OR (p_run_id IS NOT NULL AND p_run_id IS DISTINCT FROM v_pred.run_id) THEN
    PERFORM core.fail_closed('validation_failed', 'predecessor lineage');
  END IF;
  IF EXISTS (SELECT FROM core.work_items s
              WHERE s.tenant_id = p_tenant AND s.parent_work_item_id = v_pred.work_item_id) THEN
    PERFORM core.fail_closed('validation_failed', 'predecessor not current leaf');
  END IF;
  v_root := coalesce(v_pred.root_work_item_id, v_pred.work_item_id);
  IF p_root_work_item_id IS NOT NULL AND p_root_work_item_id IS DISTINCT FROM v_root THEN
    PERFORM core.fail_closed('validation_failed', 'lineage root mismatch');
  END IF;
  IF p_generation IS NULL OR p_generation <= v_pred.generation THEN
    PERFORM core.fail_closed('validation_failed', 'generation not increasing');
  END IF;
  SELECT * INTO v_run FROM core.runs WHERE tenant_id = p_tenant AND run_id = v_pred.run_id FOR SHARE;
  IF NOT EXISTS (
    SELECT FROM core.agent_deployments d
     WHERE d.tenant_id = p_tenant AND d.installation_id = v_run.installation_id
       AND d.definition_id = v_pred.definition_id AND d.queue_name = v_pred.queue_name
       AND d.pool_id = p_pool_id AND core.deployment_accepts_work(d.tenant_id, d.deployment_id)
  ) THEN
    PERFORM core.fail_closed('validation_failed', 'pool is not the run cohort pool');
  END IF;
  v_payload := v_pred.payload - 'resume' - 'parentShape';
  IF p_resume_checkpoint_id IS NOT NULL OR p_prior_execution_id IS NOT NULL THEN
    IF v_pred.payload#>>'{resume,checkpointId}' IS DISTINCT FROM p_resume_checkpoint_id::text
       OR v_pred.payload#>>'{resume,priorExecutionId}' IS DISTINCT FROM p_prior_execution_id::text THEN
      PERFORM core.fail_closed('validation_failed', 'resume checkpoint binding');
    END IF;
    v_payload := v_payload || jsonb_build_object('resume', v_pred.payload->'resume');
  END IF;
  IF p_parent_shape = 'task' THEN
    v_payload := v_payload || jsonb_build_object('parentShape', 'task');
  END IF;
  INSERT INTO core.work_items (
    tenant_id, work_item_id, run_id, task_id, case_id, definition_id, queue_name,
    parent_work_item_id, root_work_item_id, generation, priority, max_attempts, payload
  ) VALUES (
    p_tenant, p_work_item_id, v_pred.run_id, v_pred.task_id, v_pred.case_id, v_pred.definition_id,
    v_pred.queue_name, v_pred.work_item_id, v_root, p_generation, v_pred.priority, v_pred.max_attempts,
    v_payload
  );
  RETURN jsonb_build_object(
    'workItemId', p_work_item_id, 'dispatchId', p_work_item_id, 'jobId', NULL,
    'rootWorkItemId', v_root, 'parentShape', p_parent_shape
  );
END;
$$;
ALTER FUNCTION core.create_work_with_dispatch(
  uuid, uuid, uuid, text, uuid, uuid, uuid, uuid, integer, uuid, uuid, uuid, uuid, uuid, jsonb, text
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.create_work_with_dispatch(
  uuid, uuid, uuid, text, uuid, uuid, uuid, uuid, integer, uuid, uuid, uuid, uuid, uuid, jsonb, text
) FROM PUBLIC;

-- 3. Commit the park receipt with the park, under the worker principal and request hash.
-- Only the attempt this transaction parked can record it; a key already used for another
-- request fails idempotency_conflict.
CREATE FUNCTION core.queue_record_park_receipt(p_attempt uuid, p_key text, p_hash bytea, p_result jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE a core.work_attempts; prior jsonb;
BEGIN
  PERFORM core.require_scope('worker');
  SELECT * INTO a FROM core.work_attempts
   WHERE tenant_id = core.current_tenant_id() AND attempt_id = p_attempt
     AND attempt_id = nullif(current_setting('agentdb.attempt_id', true), '')::uuid
     AND worker_id = coalesce(nullif(current_setting('agentdb.worker_id', true), '')::uuid, worker_id)
     AND lifecycle = 'parked' AND xmin = pg_current_xact_id()::xid;
  IF NOT FOUND THEN PERFORM core.fail_closed('stale_attempt', 'park receipt'); END IF;
  IF p_hash IS NULL OR octet_length(p_hash) <> 32 OR jsonb_typeof(p_result) IS DISTINCT FROM 'object'
     OR p_result->>'attemptId' IS DISTINCT FROM p_attempt::text
     OR p_result->>'lifecycle' IS DISTINCT FROM 'parked' THEN
    PERFORM core.fail_closed('validation_failed', 'park receipt');
  END IF;
  prior := core.claim_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.parked', p_key, p_hash);
  IF prior IS NOT NULL THEN PERFORM core.fail_closed('idempotency_conflict', 'park key'); END IF;
  PERFORM core.finish_idempotency(a.tenant_id, core.current_principal_id(), 'attempt.parked', p_key,
    200, p_result, 'attempt', p_attempt);
END;
$$;
ALTER FUNCTION core.queue_record_park_receipt(uuid, text, bytea, jsonb) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_record_park_receipt(uuid, text, bytea, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_record_park_receipt(uuid, text, bytea, jsonb) TO agentdb_queue_api;

-- 4. 000192: claim delivery inlines jsonb::text; reject an unclaimable checkpoint up front.
CREATE OR REPLACE FUNCTION core.cmd_create_checkpoint(p_id uuid, p_execution uuid, p_generation integer, p_state jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  e core.executions := core.live_worker_execution(p_execution,p_generation);
BEGIN
  IF p_state IS NULL OR jsonb_typeof(p_state) <> 'object' THEN
    PERFORM core.fail_closed('validation_failed','checkpoint payload');
  END IF;
  IF octet_length(convert_to(p_state::text,'UTF8')) > 65536 THEN
    PERFORM core.fail_closed('validation_failed','checkpoint bytes');
  END IF;
  INSERT INTO core.checkpoints(tenant_id,checkpoint_id,run_id,work_item_id,attempt_id,generation,execution_id,state,state_sha256)
    VALUES(e.tenant_id,p_id,e.run_id,e.work_item_id,e.attempt_id,p_generation,p_execution,p_state,
      sha256(convert_to(p_state::text,'UTF8')));
  RETURN jsonb_build_object('checkpointId',p_id,'executionId',p_execution,'format',p_state->>'format');
END;
$$;
