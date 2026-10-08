-- Retained execution is confined to an immutable run route and an authenticated
-- worker in that route's pool. New admissions remain active-only in migration 185.
CREATE OR REPLACE FUNCTION core.require_claim_cohort(p_tenant uuid,p_work uuid,p_worker uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE w core.work_items; r core.runs; i core.agent_installations;
 d core.agent_deployments; p core.deployment_pools; v core.agent_versions;
 required_pool uuid; route_count integer;
BEGIN
 SELECT * INTO w FROM core.work_items
  WHERE tenant_id=p_tenant AND work_item_id=p_work;
 IF w.work_item_id IS NULL THEN PERFORM core.fail_closed('not_found','work item'); END IF;
 -- A supersedes chain is retained-eligible only when its immutable root has
 -- a run route. Pure task-only chains carry a pool pin and stay active-only.
 IF w.run_id IS NOT NULL OR EXISTS (
   SELECT 1 FROM core.work_items root
    WHERE root.tenant_id=p_tenant
      AND root.work_item_id=w.root_work_item_id
      AND root.run_id IS NOT NULL
 ) THEN
   r:=core.claim_find_lineage_run(p_tenant,w);
   SELECT * INTO i FROM core.agent_installations
    WHERE tenant_id=p_tenant AND installation_id=r.installation_id FOR SHARE;
   SELECT * INTO d FROM core.agent_deployments
    WHERE tenant_id=p_tenant AND deployment_id=r.deployment_id FOR SHARE;
   SELECT * INTO v FROM core.agent_versions WHERE version_id=r.version_id;
   required_pool:=r.pool_id;
   IF i.status NOT IN ('active','retained')
      OR d.status IS DISTINCT FROM i.status
      OR v.status IS DISTINCT FROM 'published'
      OR ROW(i.definition_id,i.version_id,i.executable_sha256,i.manifest_sha256)
         IS DISTINCT FROM ROW(r.definition_id,r.version_id,v.executable_sha256,v.manifest_sha256)
      OR ROW(d.installation_id,d.pool_id,d.definition_id,d.version_id)
         IS DISTINCT FROM ROW(r.installation_id,r.pool_id,r.definition_id,r.version_id)
      OR (w.pool_id IS NOT NULL AND w.pool_id IS DISTINCT FROM r.pool_id) THEN
     PERFORM core.fail_closed('permission_denied','worker cohort');
   END IF;
 ELSE
   required_pool:=w.pool_id;
   PERFORM core.require_active_runless_pool(p_tenant,required_pool);
 END IF;
 SELECT * INTO p FROM core.deployment_pools WHERE pool_id=required_pool FOR SHARE;
 SELECT count(*) INTO route_count FROM core.agent_deployments route
  JOIN core.agent_installations installation
    ON installation.tenant_id=route.tenant_id
    AND installation.installation_id=route.installation_id
  JOIN core.pool_workers worker ON worker.pool_id=route.pool_id
  WHERE installation.tenant_id=p_tenant
    AND installation.definition_id=p.definition_id
    AND installation.status IN ('active','retained')
    AND route.status=installation.status
    AND worker.principal_id=p_worker AND worker.status='active';
 IF route_count IS DISTINCT FROM 1 THEN
  PERFORM core.fail_closed('ambiguous_route','worker cohort credential');
 END IF;
 IF p.status IS DISTINCT FROM 'active'
    OR (r.run_id IS NOT NULL AND
      ROW(p.definition_id,p.version_id,p.executable_sha256,p.manifest_sha256)
      IS DISTINCT FROM ROW(r.definition_id,r.version_id,i.executable_sha256,i.manifest_sha256))
    OR NOT EXISTS (SELECT 1 FROM core.pool_workers pw WHERE pw.pool_id=required_pool
      AND pw.principal_id=p_worker AND pw.status='active') THEN
   PERFORM core.fail_closed('permission_denied','worker cohort');
 END IF;
END $$;
ALTER FUNCTION core.require_claim_cohort(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_claim_cohort(uuid,uuid,uuid)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.claim_route_from_installation(
 p_tenant uuid,p_installation_id uuid,p_definition_id uuid,p_version_id uuid,
 p_deployment_id uuid,p_pool_id uuid
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.agent_installations; d core.agent_deployments;
 p core.deployment_pools; v core.agent_versions;
BEGIN
 SELECT * INTO i FROM core.agent_installations
  WHERE tenant_id=p_tenant AND installation_id=p_installation_id;
 IF i.status NOT IN ('active','retained') THEN
   PERFORM core.fail_closed('route_not_found','installation');
 END IF;
 SELECT * INTO v FROM core.agent_versions
  WHERE version_id=p_version_id AND status='published';
 IF v.version_id IS NULL THEN PERFORM core.fail_closed('route_not_found','version'); END IF;
 IF ROW(i.definition_id,i.version_id,i.executable_sha256,i.manifest_sha256)
    IS DISTINCT FROM ROW(p_definition_id,p_version_id,v.executable_sha256,v.manifest_sha256) THEN
   PERFORM core.fail_closed('validation_failed','route drift');
 END IF;
 SELECT * INTO d FROM core.agent_deployments
  WHERE tenant_id=p_tenant AND deployment_id=p_deployment_id;
 SELECT * INTO p FROM core.deployment_pools WHERE pool_id=p_pool_id;
 IF d.status IS DISTINCT FROM i.status OR p.status IS DISTINCT FROM 'active'
    OR ROW(d.installation_id,d.pool_id,d.definition_id,d.version_id)
       IS DISTINCT FROM ROW(p_installation_id,p_pool_id,p_definition_id,p_version_id)
    OR ROW(p.definition_id,p.version_id,p.executable_sha256,p.manifest_sha256)
       IS DISTINCT FROM ROW(i.definition_id,i.version_id,i.executable_sha256,i.manifest_sha256) THEN
   PERFORM core.fail_closed('route_not_found','deployment');
 END IF;
 RETURN jsonb_build_object(
  'installationId',p_installation_id,'definitionId',p_definition_id,
  'versionId',p_version_id,'deploymentId',p_deployment_id,'poolId',p_pool_id,
  'agentPrincipalId',i.agent_principal_id,
  'executableSha256',encode(i.executable_sha256,'hex'),
  'manifestSha256',encode(i.manifest_sha256,'hex')
 );
END $$;
ALTER FUNCTION core.claim_route_from_installation(uuid,uuid,uuid,uuid,uuid,uuid)
 OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_route_from_installation(uuid,uuid,uuid,uuid,uuid,uuid)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

-- This helper remains internal. The claim wrapper checks the exact work route
-- before invoking it, including for retained installations.
CREATE OR REPLACE FUNCTION core.claim_effective_capabilities(
 p_tenant uuid,p_installation uuid,p_principal uuid
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE capabilities jsonb; count_capabilities integer;
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM core.agent_installations i
  JOIN core.principals principal ON principal.principal_id=i.agent_principal_id
  WHERE i.tenant_id=p_tenant AND i.installation_id=p_installation
    AND i.agent_principal_id=p_principal
    AND i.status IN ('active','retained') AND principal.status='active'
 ) THEN PERFORM core.fail_closed('permission_denied','claim agent principal'); END IF;
 WITH effective AS (
  SELECT DISTINCT g.capability AS name,g.scope FROM core.capability_grants g
   WHERE g.tenant_id=p_tenant AND g.principal_id=p_principal
     AND g.revoked_at IS NULL
     AND (g.scope='{}'::jsonb OR (
       g.scope ? 'moduleKey' AND EXISTS (
         SELECT 1 FROM core.agent_installation_modules attached
         JOIN core.modules m ON m.module_key=attached.module_key
           AND m.publication_authority='approved_first_party'
         JOIN core.tenant_modules installed
           ON installed.tenant_id=attached.tenant_id
           AND installed.module_key=attached.module_key
           AND installed.status='installed'
         WHERE attached.tenant_id=p_tenant
           AND attached.installation_id=p_installation
           AND attached.module_key=g.scope->>'moduleKey'
       )
     ))
   ORDER BY name,scope LIMIT 129
 )
 SELECT count(*)::integer,
   COALESCE(jsonb_agg(jsonb_build_object('name',name,'scope',scope)
     ORDER BY name,scope),'[]'::jsonb)
 INTO count_capabilities,capabilities FROM effective;
 IF count_capabilities>128 OR octet_length(capabilities::text)>32768 THEN
  PERFORM core.fail_closed('validation_failed','claim capabilities exceed bound');
 END IF;
 RETURN capabilities;
END $$;
ALTER FUNCTION core.claim_effective_capabilities(uuid,uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_effective_capabilities(uuid,uuid,uuid)
 FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

CREATE OR REPLACE FUNCTION core.claim_assemble_resource(
 p_tenant uuid,p_work core.work_items,p_dispatch core.queue_dispatches,
 p_attempt_id uuid,p_generation integer,p_token_hex text,p_lease timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb; installation uuid; principal uuid;
BEGIN
 PERFORM core.require_claim_cohort(
   p_tenant,p_work.work_item_id,core.current_principal_id()
 );
 result:=core.claim_assemble_without_permissions(
  p_tenant,p_work,p_dispatch,p_attempt_id,p_generation,p_token_hex,p_lease
 );
 installation:=(result->'route'->>'installationId')::uuid;
 principal:=(result->'route'->>'agentPrincipalId')::uuid;
 RETURN result||jsonb_build_object(
  'contractVersion','agentdb.claim-resource.v2',
  'principalId',principal,
  'effectiveCapabilities',core.claim_effective_capabilities(
    p_tenant,installation,principal
  )
 );
END $$;
ALTER FUNCTION core.claim_assemble_resource(
 uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_assemble_resource(
 uuid,core.work_items,core.queue_dispatches,uuid,integer,text,timestamptz
) FROM PUBLIC,agentdb_api,agentdb_coordinator,agentdb_queue_api;

-- The installation hint selects a route; the authenticated worker principal
-- must belong to exactly one live route for that agent definition and tenant.
-- No caller-supplied version or pool is accepted.
CREATE OR REPLACE FUNCTION core.get_module_readiness(p_install uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE i core.agent_installations; deployment core.agent_deployments;
 pool core.deployment_pools; route_count integer;
 packages jsonb; failures jsonb:='[]'::jsonb;
 dependency core.agent_installation_modules; export jsonb;
BEGIN
 PERFORM core.require_scope('worker');
 SELECT installation.* INTO i FROM core.agent_installations installation
  WHERE installation.installation_id=p_install
    AND installation.status IN ('active','retained')
    AND EXISTS (
      SELECT 1 FROM core.agent_deployments d
      JOIN core.pool_workers worker ON worker.pool_id=d.pool_id
      WHERE d.tenant_id=installation.tenant_id
        AND d.installation_id=installation.installation_id
        AND d.status=installation.status
        AND worker.principal_id=core.current_principal_id()
        AND worker.status='active'
    ) FOR SHARE;
 IF i.installation_id IS NULL THEN
  PERFORM core.fail_closed('not_found','agent installation');
 END IF;
 SELECT count(*) INTO route_count FROM core.agent_deployments d
  JOIN core.agent_installations other
    ON other.tenant_id=d.tenant_id AND other.installation_id=d.installation_id
  JOIN core.pool_workers worker ON worker.pool_id=d.pool_id
  WHERE other.tenant_id=i.tenant_id AND other.definition_id=i.definition_id
    AND other.status IN ('active','retained') AND d.status=other.status
    AND worker.principal_id=core.current_principal_id()
    AND worker.status='active';
 IF route_count IS DISTINCT FROM 1 THEN
  PERFORM core.fail_closed('ambiguous_route','worker cohort');
 END IF;
 SELECT d.* INTO deployment FROM core.agent_deployments d
  JOIN core.pool_workers worker ON worker.pool_id=d.pool_id
  WHERE d.tenant_id=i.tenant_id AND d.installation_id=i.installation_id
    AND d.status=i.status
    AND worker.principal_id=core.current_principal_id()
    AND worker.status='active'
  FOR SHARE OF d;
 SELECT * INTO pool FROM core.deployment_pools
  WHERE pool_id=deployment.pool_id FOR SHARE;
 IF deployment.deployment_id IS NULL OR pool.status IS DISTINCT FROM 'active'
    OR ROW(deployment.definition_id,deployment.version_id,
           pool.definition_id,pool.version_id,
           pool.executable_sha256,pool.manifest_sha256)
       IS DISTINCT FROM ROW(i.definition_id,i.version_id,
                            i.definition_id,i.version_id,
                            i.executable_sha256,i.manifest_sha256)
    OR (i.status='retained' AND NOT core.cohort_has_unfinished_work(
      i.tenant_id,i.installation_id,deployment.pool_id
    )) THEN
  PERFORM core.fail_closed('route_not_found','worker cohort');
 END IF;
 FOR dependency IN SELECT * FROM core.agent_installation_modules
   WHERE tenant_id=i.tenant_id AND installation_id=i.installation_id LOOP
  IF NOT EXISTS (
    SELECT 1 FROM core.tenant_modules installed
    WHERE installed.tenant_id=dependency.tenant_id
      AND installed.module_key=dependency.module_key
      AND installed.status='installed'
      AND (installed.version=dependency.version OR EXISTS (
        SELECT 1 FROM core.run_module_dependencies pin
        JOIN core.runs run USING(tenant_id,run_id)
        WHERE pin.tenant_id=dependency.tenant_id
          AND pin.module_key=dependency.module_key
          AND pin.version=dependency.version
          AND run.installation_id=i.installation_id
          AND run.lifecycle NOT IN ('succeeded','failed','cancelled')
      ))
  ) THEN
   failures:=failures||jsonb_build_array(jsonb_build_object(
     'moduleKey',dependency.module_key,'code','capability_not_installed',
     'message','required module unavailable'
   ));
  END IF;
  FOR export IN SELECT value FROM jsonb_array_elements(dependency.exports) LOOP
   IF NOT EXISTS (
     SELECT 1 FROM core.module_exports x
     WHERE x.module_key=dependency.module_key AND x.version=dependency.version
       AND x.export_key=export->>'key'
       AND x.export_version=export->>'exportVersion'
       AND x.contract_id=export->>'contractId'
       AND core.module_has_capability(
         i.tenant_id,i.agent_principal_id,dependency.module_key,
         x.registration->>'capability'
       )
   ) THEN
    failures:=failures||jsonb_build_array(jsonb_build_object(
      'moduleKey',dependency.module_key,'code','permission_denied',
      'message','required export or grant unavailable'
    ));
   END IF;
  END LOOP;
 END LOOP;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
   'moduleKey',module_key,'version',version,
   'artifactSha256',artifact_sha256,'exports',exports
 ) ORDER BY module_key),'[]'::jsonb)
 INTO packages FROM core.agent_installation_modules
 WHERE tenant_id=i.tenant_id AND installation_id=i.installation_id;
 RETURN jsonb_build_object(
  'ready',jsonb_array_length(failures)=0,
  'installationId',i.installation_id,
  'agentVersionId',i.version_id,
  'deploymentId',deployment.deployment_id,
  'poolId',deployment.pool_id,
  'cohortStatus',i.status,
  'databasePackages',packages,'failures',failures
 );
END $$;
ALTER FUNCTION core.get_module_readiness(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_readiness(uuid)
 FROM PUBLIC,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.get_module_readiness(uuid) TO agentdb_api;

-- Fenced module effects use the same route proved at claim time. Tenant
-- clients and tenant hook authority continue to require an active installation.
CREATE OR REPLACE FUNCTION core.require_module_context(
 ctx jsonb,p_module text,p_capability text,p_callers text[]
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE context_row core.module_dispatch_contexts; attempt core.work_attempts;
 work core.work_items; run core.runs; principal uuid;
BEGIN
 SELECT * INTO context_row FROM core.module_dispatch_contexts
  WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id()
    AND context_id=(ctx->>'contextId')::uuid;
 IF context_row.context IS DISTINCT FROM ctx
    OR ctx->>'moduleKey' IS DISTINCT FROM p_module
    OR NOT (ctx->>'callerKind'=ANY(p_callers))
    OR NOT context_row.coverage_approved
    OR ctx->>'principalId' IS DISTINCT FROM core.current_principal_id()::text THEN
  PERFORM core.fail_closed('permission_denied','module context');
 END IF;
 PERFORM core.require_active_tenant((ctx->>'tenantId')::uuid);
 principal:=(ctx->>'principalId')::uuid;
 IF ctx->>'callerKind'='fenced_worker' THEN
  attempt:=core.require_current_attempt(
    (ctx->>'attemptId')::uuid,(ctx->>'generation')::integer
  );
  PERFORM core.queue_delivery_target(
    attempt.attempt_id,core.current_principal_id(),context_row.attempt_token
  );
  SELECT * INTO work FROM core.work_items
    WHERE tenant_id=attempt.tenant_id AND work_item_id=attempt.work_item_id;
  run:=core.claim_find_lineage_run(attempt.tenant_id,work);
  IF ctx->>'runId' IS DISTINCT FROM run.run_id::text
     OR ctx->>'installationId' IS DISTINCT FROM run.installation_id::text
     OR ctx->>'tenantId' IS DISTINCT FROM attempt.tenant_id::text THEN
   PERFORM core.fail_closed('permission_denied','module context route');
  END IF;
  SELECT agent_principal_id INTO principal FROM core.agent_installations
   WHERE tenant_id=attempt.tenant_id
     AND installation_id=run.installation_id
     AND status IN ('active','retained');
 ELSE
  PERFORM core.require_scope('tenant');
  IF (ctx->>'tenantId')::uuid IS DISTINCT FROM core.current_tenant_id() THEN
   PERFORM core.fail_closed('tenant_scope_violation','module context');
  END IF;
  IF ctx->>'hookAuthority'='true' THEN
   SELECT agent_principal_id INTO principal FROM core.agent_installations
    WHERE tenant_id=(ctx->>'tenantId')::uuid
      AND installation_id=(ctx->>'installationId')::uuid
      AND status='active';
  END IF;
 END IF;
 IF principal IS NULL OR NOT core.module_has_capability(
   (ctx->>'tenantId')::uuid,principal,p_module,p_capability
 ) THEN
  PERFORM core.fail_closed('permission_denied','module capability');
 END IF;
END $$;
ALTER FUNCTION core.require_module_context(jsonb,text,text,text[])
 OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_module_context(jsonb,text,text,text[])
 FROM PUBLIC,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.require_module_context(jsonb,text,text,text[])
 TO agentdb_api;


CREATE OR REPLACE FUNCTION core.module_dispatch(p jsonb,p_key text,p_hash bytea,p_material_only boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE tenant uuid:=core.current_tenant_id(); principal uuid:=core.current_principal_id(); kind text; v_version text; digest text;
 m core.module_versions; e core.module_exports; a core.work_attempts; r core.runs; pin core.run_module_dependencies; c jsonb; schema_name name;
 result jsonb; coverage jsonb:='[]'; invocation uuid; replay core.module_command_invocations; worker_replay core.module_worker_receipts; commitment bytea; denied boolean; registration jsonb; material jsonb; evidence jsonb; validator core.module_exports; q core.module_exports; row jsonb; items jsonb:='[]'; evidence_materials jsonb:='{}'; token text; capability_principal uuid; settings jsonb; settings_revision bigint; settings_source jsonb;
BEGIN
 IF jsonb_typeof(p) IS DISTINCT FROM 'object' OR NOT p ?& ARRAY['moduleKey','exportKey','kind','input'] OR octet_length(p::text)>2097152 OR EXISTS(SELECT 1 FROM jsonb_object_keys(p) x WHERE x NOT IN('moduleKey','exportKey','kind','input','moduleVersion','artifactSha256','exportVersion','contractId','attemptId','generation','executionId','attemptToken','workerRequestId','materials','evidenceLoadFailed')) THEN PERFORM core.fail_closed('validation_failed','module envelope'); END IF;
 IF p->>'moduleKey' !~ '^[a-z][a-z0-9._-]{1,95}$' OR p->>'exportKey' !~ '^[a-z][a-z0-9._-]{1,95}$' OR p->>'kind' NOT IN('command','query') OR octet_length((p->'input')::text)>262144 THEN PERFORM core.fail_closed('validation_failed','module envelope'); END IF;
 IF core.current_scope()='worker' THEN
  kind:='fenced_worker'; token:=p->>'attemptToken';
  a:=core.require_current_attempt((p->>'attemptId')::uuid,(p->>'generation')::integer);
  PERFORM core.queue_delivery_target(a.attempt_id,principal,token); tenant:=a.tenant_id;
  SELECT r1.* INTO r FROM core.runs r1 JOIN core.executions x USING(tenant_id,run_id) WHERE x.tenant_id=tenant AND x.execution_id=(p->>'executionId')::uuid AND x.attempt_id=a.attempt_id AND x.lifecycle='running';
  IF r.run_id IS NULL THEN PERFORM core.fail_closed('stale_attempt','module execution'); END IF;
  SELECT * INTO pin FROM core.run_module_dependencies WHERE tenant_id=tenant AND run_id=r.run_id AND module_key=p->>'moduleKey';
  IF pin.module_key IS NULL OR pin.version IS DISTINCT FROM p->>'moduleVersion' OR pin.artifact_sha256 IS DISTINCT FROM p->>'artifactSha256' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(pin.exports) x WHERE x->>'key'=p->>'exportKey' AND x->>'kind'=p->>'kind' AND x->>'exportVersion'=p->>'exportVersion' AND x->>'contractId'=p->>'contractId') THEN PERFORM core.fail_closed('capability_not_installed','pinned module export'); END IF;
  v_version:=pin.version;digest:=pin.artifact_sha256;
  SELECT agent_principal_id INTO capability_principal FROM core.agent_installations WHERE tenant_id=tenant AND installation_id=r.installation_id AND status IN ('active','retained');
 ELSE
  PERFORM core.require_scope('tenant');kind:='tenant_client';capability_principal:=principal;
  SELECT t.version,t.artifact_sha256 INTO v_version,digest FROM core.tenant_modules t WHERE tenant_id=tenant AND module_key=p->>'moduleKey' AND status='installed';
  IF v_version IS NULL THEN PERFORM core.fail_closed('not_found','module'); END IF;
 END IF;
 PERFORM core.require_active_tenant(tenant);
 SELECT * INTO m FROM core.module_versions WHERE module_key=p->>'moduleKey' AND module_versions.version=v_version AND artifact_sha256=digest;
 SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=p->>'exportKey' AND module_exports.kind=p->>'kind';
 IF e.export_key IS NULL OR e.registration->>'internal'='true' OR NOT e.registration->'callerKinds' ? kind OR NOT core.module_has_capability(tenant,capability_principal,m.module_key,e.registration->>'capability') THEN PERFORM core.fail_closed('not_found','registered export'); END IF;
 IF kind='tenant_client' AND (p ? 'attemptId' OR p ? 'executionId' OR p ? 'generation' OR p ? 'attemptToken') THEN PERFORM core.fail_closed('permission_denied','client worker context'); END IF;
 IF kind='tenant_client' AND ((p ? 'moduleVersion' AND p->>'moduleVersion' IS DISTINCT FROM m.version) OR (p ? 'artifactSha256' AND p->>'artifactSha256' IS DISTINCT FROM digest) OR (p ? 'contractId' AND p->>'contractId' IS DISTINCT FROM e.contract_id) OR (p ? 'exportVersion' AND p->>'exportVersion' IS DISTINCT FROM e.export_version)) THEN PERFORM core.fail_closed('version_conflict','module contract'); END IF;
 -- Tenant receipts are interpreted only under their exact immutable contract.
 -- Authority and explicit envelope pins have already been checked above.
 IF kind='tenant_client' AND e.kind='command' THEN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('validation_failed','Idempotency-Key required'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||principal::text||m.module_key||e.export_key||p_key,172));
  -- The lock may wait across committed revocation or installation changes.
  -- Reuse canonical request authority, then refresh the exact installed tuple.
  PERFORM core.begin_request('tenant',tenant,principal,ctx.request_id,ctx.correlation_id,NULL)
   FROM core.request_contexts ctx WHERE backend_pid=pg_backend_pid() AND xact_id=pg_current_xact_id();
  IF NOT FOUND THEN PERFORM core.fail_closed('authentication_required','missing request context'); END IF;
  PERFORM core.require_active_tenant(tenant);
  SELECT t.version,t.artifact_sha256 INTO v_version,digest FROM core.tenant_modules t WHERE tenant_id=tenant AND module_key=p->>'moduleKey' AND status='installed';
  IF v_version IS NULL THEN PERFORM core.fail_closed('not_found','module'); END IF;
  SELECT * INTO m FROM core.module_versions WHERE module_key=p->>'moduleKey' AND module_versions.version=v_version AND artifact_sha256=digest;
  SELECT * INTO e FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=p->>'exportKey' AND module_exports.kind=p->>'kind';
  IF e.export_key IS NULL OR e.registration->>'internal'='true' OR NOT e.registration->'callerKinds' ? kind OR NOT core.module_has_capability(tenant,capability_principal,m.module_key,e.registration->>'capability') THEN PERFORM core.fail_closed('not_found','registered export'); END IF;
  IF (p ? 'moduleVersion' AND p->>'moduleVersion' IS DISTINCT FROM m.version) OR (p ? 'artifactSha256' AND p->>'artifactSha256' IS DISTINCT FROM digest) OR (p ? 'contractId' AND p->>'contractId' IS DISTINCT FROM e.contract_id) OR (p ? 'exportVersion' AND p->>'exportVersion' IS DISTINCT FROM e.export_version) THEN PERFORM core.fail_closed('version_conflict','module contract'); END IF;
  commitment:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object('moduleKey',m.module_key,'exportKey',e.export_key,'input',p->'input')),'UTF8'));
  SELECT * INTO replay FROM core.module_command_invocations WHERE tenant_id=tenant AND principal_id=principal AND module_key=m.module_key AND export_key=e.export_key AND idempotency_key=p_key;
  IF replay.invocation_id IS NOT NULL THEN
   IF replay.request_sha256 IS DISTINCT FROM commitment THEN PERFORM core.fail_closed('idempotency_conflict','module invocation'); END IF;
   IF replay.module_version IS DISTINCT FROM m.version OR replay.artifact_sha256 IS DISTINCT FROM digest OR replay.export_version IS DISTINCT FROM e.export_version OR replay.contract_id IS DISTINCT FROM e.contract_id THEN PERFORM core.fail_closed('version_conflict','module replay contract'); END IF;
   IF p_material_only THEN RETURN jsonb_build_object('materials','[]'::jsonb,'maxBytes',1048576); END IF;
   RETURN replay.result;
  END IF;
 END IF;
 PERFORM core.assert_module_value(e.registration->'inputSchema',p->'input');
 SELECT s.schema_name INTO schema_name FROM core.tenant_domain_schemas s WHERE tenant_id=tenant;
 settings:=COALESCE(pin.settings#>'{values}',m.manifest#>'{settings,defaults}','{}');
 IF kind='tenant_client' THEN
  SELECT v.values,s.revision INTO settings_source,settings_revision FROM core.tenant_settings s JOIN core.tenant_settings_versions v USING(tenant_id,settings_version_id) WHERE s.tenant_id=tenant AND s.module_key=m.module_key;
  settings:=core.module_merge_settings(settings,COALESCE(settings_source,'{}'));
 END IF;
 IF m.manifest ? 'settings' THEN PERFORM core.assert_module_value(m.manifest#>'{settings,schema}',settings); END IF;
 c:=jsonb_build_object('contextId',gen_random_uuid(),'tenantId',tenant,'principalId',principal,'callerKind',kind,'moduleKey',m.module_key,'moduleVersion',m.version,'artifactSha256',digest,'exportKey',e.export_key,'exportVersion',e.export_version,'contractId',e.contract_id,'settings',settings,'tenantSettingsRevision',COALESCE(settings_revision,(pin.settings->>'tenantRevision')::bigint,0),'installationSettingsRevision',COALESCE((pin.settings->>'installationRevision')::bigint,0));
 c:=c||jsonb_build_object('settingsSourceRevisions',jsonb_build_object('tenantRevision',COALESCE(settings_revision,(pin.settings->>'tenantRevision')::bigint,0),'legacySettingsRevision',COALESCE((pin.settings->>'legacySettingsRevision')::bigint,0),'installationRevision',COALESCE((pin.settings->>'installationRevision')::bigint,0)));
 IF kind='fenced_worker' THEN c:=c||jsonb_build_object('installationId',r.installation_id,'runId',r.run_id,'executionId',p->>'executionId','attemptId',a.attempt_id,'generation',a.generation); END IF;
 INSERT INTO core.module_dispatch_contexts VALUES(pg_backend_pid(),pg_current_xact_id(),(c->>'contextId')::uuid,c,token,true);
 denied:=p->>'evidenceLoadFailed'='true';denied:=COALESCE(denied,false);
 IF p ? 'materials' AND jsonb_typeof(p->'materials') IS DISTINCT FROM 'array' THEN denied:=true;p:=p||jsonb_build_object('materials','[]'::jsonb); END IF;
 FOR evidence IN SELECT x FROM jsonb_array_elements(COALESCE(m.manifest->'evidence','[]')) x WHERE e.registration->'evidence' ? (x->>'key') LOOP
 BEGIN
  SELECT * INTO q FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=evidence->>'materialQuery' AND module_exports.kind='query';
  material:=core.module_invoke_internal(c,q.export_key,p->'input');
  IF jsonb_typeof(material) IS DISTINCT FROM 'array' THEN denied:=true;CONTINUE; END IF;
  IF jsonb_array_length(material)>(evidence->>'maxItems')::integer THEN denied:=true;CONTINUE; END IF;
  IF (SELECT COALESCE(sum(byte_length),0) FROM (SELECT DISTINCT x->>'artifactId',(x->>'byteLength')::bigint AS byte_length FROM jsonb_array_elements(material) x) refs)>(evidence->>'maxBytes')::bigint THEN denied:=true;CONTINUE; END IF;
  evidence_materials:=jsonb_set(evidence_materials,ARRAY[evidence->>'key'],material,true);
  FOR row IN SELECT value FROM jsonb_array_elements(material) LOOP
   IF NOT EXISTS(SELECT 1 FROM core.artifacts ar WHERE ar.tenant_id=tenant AND ar.artifact_id=(row->>'artifactId')::uuid AND encode(ar.sha256,'hex')=row->>'sha256' AND ar.byte_length=(row->>'byteLength')::bigint AND ar.byte_length<=(evidence->>'maxBytes')::bigint) THEN denied:=true;CONTINUE; END IF;
   IF row->>'purpose' IS NULL OR length(row->>'purpose') NOT BETWEEN 1 AND 128 THEN denied:=true;CONTINUE; END IF;
   PERFORM core.lock_finalized_artifact(tenant,(row->>'artifactId')::uuid,decode(row->>'sha256','hex'));
   items:=items||jsonb_build_array(row||jsonb_build_object('handle',(SELECT storage_uri FROM core.artifacts WHERE tenant_id=tenant AND artifact_id=(row->>'artifactId')::uuid)));
  END LOOP;
 EXCEPTION WHEN OTHERS THEN denied:=true;
 END;
 END LOOP;
 IF (SELECT count(DISTINCT x->>'artifactId') FROM jsonb_array_elements(items) x)>16 OR (SELECT COALESCE(sum(byte_length),0) FROM (SELECT DISTINCT x->>'artifactId',(x->>'byteLength')::bigint AS byte_length FROM jsonb_array_elements(items) x) refs)>1048576 THEN denied:=true; END IF;
 IF p_material_only THEN DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid; RETURN jsonb_build_object('materials',items,'maxBytes',1048576); END IF;
 IF p ? 'materials' AND (jsonb_typeof(p->'materials') IS DISTINCT FROM 'array' OR jsonb_array_length(p->'materials')>16 OR EXISTS(SELECT 1 FROM jsonb_array_elements(p->'materials') loaded WHERE NOT EXISTS(SELECT 1 FROM jsonb_array_elements(items) expected WHERE expected->>'artifactId'=loaded->>'artifactId' AND expected->>'sha256'=loaded->>'sha256' AND expected->>'byteLength'=loaded->>'byteLength')) OR (SELECT count(*) FROM jsonb_array_elements(p->'materials'))<>(SELECT count(DISTINCT x->>'artifactId') FROM jsonb_array_elements(p->'materials') x)) THEN denied:=true; END IF;
 -- All commitments and the entire loaded envelope are checked before any validator
 -- sees bytes. Purpose comes from the registered material query, never the caller.
 FOR evidence IN SELECT x FROM jsonb_array_elements(COALESCE(m.manifest->'evidence','[]')) x WHERE e.registration->'evidence' ? (x->>'key') LOOP
  material:=evidence_materials->(evidence->>'key');
  IF material IS NULL THEN denied:=true;CONTINUE; END IF;
  FOR row IN SELECT value FROM jsonb_array_elements(material) LOOP
   IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(COALESCE(p->'materials','[]')) loaded WHERE loaded->>'artifactId'=row->>'artifactId' AND loaded->>'sha256'=row->>'sha256' AND loaded->>'byteLength'=row->>'byteLength' AND jsonb_typeof(loaded->'text')='string' AND sha256(convert_to(loaded->>'text','UTF8'))=decode(row->>'sha256','hex') AND octet_length(convert_to(loaded->>'text','UTF8'))=(row->>'byteLength')::bigint) THEN denied:=true; END IF;
  END LOOP;
 END LOOP;
 IF NOT denied THEN
  FOR evidence IN SELECT x FROM jsonb_array_elements(COALESCE(m.manifest->'evidence','[]')) x WHERE e.registration->'evidence' ? (x->>'key') LOOP
   BEGIN
    SELECT * INTO validator FROM core.module_exports WHERE module_key=m.module_key AND module_exports.version=m.version AND export_key=evidence->>'validator' AND module_exports.kind='evidence';
    material:=evidence_materials->(evidence->>'key');
    result:=core.module_invoke_internal(c,validator.export_key,jsonb_build_object('input',p->'input','materials',(SELECT COALESCE(jsonb_agg(expected||jsonb_build_object('text',loaded->'text')),'[]') FROM jsonb_array_elements(material) expected JOIN jsonb_array_elements(COALESCE(p->'materials','[]')) loaded ON expected->>'artifactId'=loaded->>'artifactId')));
    IF result->>'outcome' IS DISTINCT FROM 'allow' THEN denied:=true; END IF;
   EXCEPTION WHEN OTHERS THEN denied:=true; END;
  END LOOP;
 END IF;
 IF e.kind='command' THEN
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('validation_failed','Idempotency-Key required'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||principal::text||m.module_key||e.export_key||p_key,172));
  commitment:=sha256(convert_to(core.rfc8785_jsonb(jsonb_build_object('moduleKey',m.module_key,'exportKey',e.export_key,'input',p->'input')),'UTF8'));
  IF kind='fenced_worker' THEN
   IF p->>'workerRequestId' IS NULL OR length(p->>'workerRequestId') NOT BETWEEN 1 AND 256 THEN PERFORM core.fail_closed('validation_failed','worker request identity'); END IF;
   PERFORM pg_advisory_xact_lock(hashtextextended(tenant::text||r.run_id::text||m.module_key||e.export_key||(p->>'workerRequestId'),172));
   SELECT * INTO worker_replay FROM core.module_worker_receipts WHERE tenant_id=tenant AND run_id=r.run_id AND module_key=m.module_key AND export_key=e.export_key AND worker_request_id=p->>'workerRequestId';
   IF worker_replay.worker_request_id IS NOT NULL THEN
    IF worker_replay.request_sha256 IS DISTINCT FROM commitment THEN PERFORM core.fail_closed('idempotency_conflict','worker module invocation'); END IF;
    DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid; RETURN worker_replay.result;
   END IF;
  END IF;
  SELECT * INTO replay FROM core.module_command_invocations WHERE tenant_id=tenant AND principal_id=principal AND module_key=m.module_key AND export_key=e.export_key AND idempotency_key=p_key;
  IF replay.invocation_id IS NOT NULL THEN
   IF replay.request_sha256 IS DISTINCT FROM commitment THEN PERFORM core.fail_closed('idempotency_conflict','module invocation'); END IF;
   DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid; RETURN replay.result;
  END IF;
  IF kind='tenant_client' THEN invocation:=gen_random_uuid(); END IF;
  coverage:=core.module_policy_coverage(c,p->'input',invocation);
  IF denied THEN coverage:=coverage||jsonb_build_array(jsonb_build_object('kind','evidence','outcome','deny','reason','required_evidence_invalid')); END IF;
  denied:=denied OR EXISTS(SELECT 1 FROM jsonb_array_elements(coverage) x WHERE x->>'outcome'='deny');
  IF denied THEN result:=jsonb_build_object('error','policy_denied','coverage',coverage);
  ELSE EXECUTE format('SELECT %I.%I($1,$2)',schema_name,e.registration->>'functionName') INTO result USING c,p->'input'; PERFORM core.assert_module_value(e.registration->'outputSchema',result); END IF;
  IF kind='tenant_client' THEN
   INSERT INTO core.module_command_invocations(tenant_id,invocation_id,principal_id,module_key,module_version,artifact_sha256,export_key,export_version,contract_id,idempotency_key,request_sha256,context,outcome,result)
    VALUES(tenant,invocation,principal,m.module_key,m.version,digest,e.export_key,e.export_version,e.contract_id,p_key,commitment,c,CASE WHEN denied THEN 'denied' ELSE 'allowed' END,result);
  ELSE INSERT INTO core.module_worker_receipts VALUES(tenant,r.run_id,m.module_key,e.export_key,p->>'workerRequestId',commitment,(p->>'executionId')::uuid,result);
  END IF;
  PERFORM core.append_event(tenant,gen_random_uuid(),CASE WHEN denied THEN 'module.command.denied' ELSE 'module.command.succeeded' END,jsonb_build_object('moduleKey',m.module_key,'moduleVersion',m.version,'exportKey',e.export_key,'invocationId',invocation,'coverage',coverage),NULL,NULL,core.tenant_audit_stream_id(tenant),p_key,NULL,NULL);
 ELSE
  IF denied THEN PERFORM core.fail_closed('policy_denied','query evidence denied'); END IF;
  IF m.contract_bundle#>>'{catalog,semanticContract,validationQuery,exportKey}'=e.export_key THEN
   result:=core.module_execute_read_only(schema_name,e.registration->>'functionName',c,p->'input');
  ELSE
   EXECUTE format('SELECT %I.%I($1,$2)',schema_name,e.registration->>'functionName') INTO result USING c,p->'input';
  END IF;
  PERFORM core.assert_module_value(e.registration->'outputSchema',result);
 END IF;
 DELETE FROM core.module_dispatch_contexts WHERE context_id=(c->>'contextId')::uuid;
 RETURN result;
END $$;
ALTER FUNCTION core.module_dispatch(jsonb,text,bytea,boolean) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.module_dispatch(jsonb,text,bytea,boolean)
 FROM PUBLIC,agentdb_coordinator,agentdb_queue_api;
GRANT EXECUTE ON FUNCTION core.module_dispatch(jsonb,text,bytea,boolean)
 TO agentdb_api;

CREATE OR REPLACE FUNCTION core.claim_release_compatibility() RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jsonb_build_object(
  'productVersion','0.1.0',
  'apiVersion','0.1.0',
  'schemaSurface',(SELECT version FROM core.component_versions WHERE component='schema'),
  'queueSurface','12.27.0/37',
  'sdkSurface','1/0.1.5',
  'claimPayloadVersion',2);
$$;
ALTER FUNCTION core.claim_release_compatibility() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.claim_release_compatibility() FROM PUBLIC;
UPDATE core.component_versions SET version='000186__retained_cohort_readiness',
 recorded_at=clock_timestamp() WHERE component='schema';
UPDATE core.component_versions SET version='1/0.1.5',
 recorded_at=clock_timestamp() WHERE component='sdk';
UPDATE core.component_versions
 SET version='53b93d8fbfbac9c03e2e0f504b34c6ee8dec8ed3d437868628b59f8dbe42c313',
     recorded_at=clock_timestamp() WHERE component='openapi';
