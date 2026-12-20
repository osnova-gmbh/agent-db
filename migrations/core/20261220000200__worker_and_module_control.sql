CREATE FUNCTION core.resolve_worker_credential(p_digest bytea)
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
      AND EXISTS (SELECT FROM core.agent_deployments d WHERE d.tenant_id=w.tenant_id
                  AND d.pool_id=w.pool_id AND d.lifecycle='active'));
  PERFORM set_config('agentdb.scope',coalesce(prior_scope,''),true);
  RETURN result;
END;
$$;
ALTER FUNCTION core.resolve_worker_credential(bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.resolve_worker_credential(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.resolve_worker_credential(bytea) TO agentdb_api;

CREATE FUNCTION core.installation_packages(p_tenant uuid, p_inst uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('moduleKey',m.module_key,
      'version',m.module_version,'artifactSha256',m.artifact_sha256) ORDER BY m.module_key),'[]')
    FROM core.agent_installation_modules b JOIN core.tenant_module_installations m USING(tenant_id,module_key)
    WHERE b.tenant_id=p_tenant AND b.installation_id=p_inst AND m.status='active');
END;
$$;
ALTER FUNCTION core.installation_packages(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.installation_packages(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.installation_packages(uuid, uuid) TO agentdb_api;

CREATE FUNCTION core.get_module_readiness(p_inst uuid)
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
  RETURN jsonb_build_object('ready',failures='[]'::jsonb,'installationId',p_inst,
    'agentVersionId',deployment.version_id,'deploymentId',deployment.deployment_id,
    'poolId',deployment.pool_id,'cohortStatus',deployment.lifecycle,
    'runtimeContinuationFormats',jsonb_build_array('cogit.runtime.continuation.v1','cogit.runtime.continuation.v2'),
    'databasePackages',core.installation_packages(deployment.tenant_id,p_inst),'failures',failures);
END;
$$;
ALTER FUNCTION core.get_module_readiness(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_readiness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_readiness(uuid) TO agentdb_api;

CREATE FUNCTION core.get_module_dependencies(p_attempt uuid, p_token text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM core.bind_worker_attempt(p_attempt,p_token);
  SELECT jsonb_build_object('agentVersionId',r.version_id,'runId',r.run_id,'installationId',r.installation_id,
    'databasePackages',core.installation_packages(r.tenant_id,r.installation_id)) INTO result
    FROM core.work_attempts a JOIN core.runs r USING(tenant_id,run_id)
    WHERE a.tenant_id=core.current_tenant_id() AND a.attempt_id=p_attempt;
  RETURN result;
END;
$$;
ALTER FUNCTION core.get_module_dependencies(uuid, text) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_dependencies(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_dependencies(uuid, text) TO agentdb_api;

CREATE FUNCTION core.worker_queue_names(p_pool uuid)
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
      AND w.status='active' AND w.revoked_at IS NULL AND p.lifecycle='active' AND d.lifecycle='active';
  IF names IS NULL THEN PERFORM core.fail_closed('permission_denied','pool membership'); END IF;
  RETURN names;
END;
$$;
ALTER FUNCTION core.worker_queue_names(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_queue_names(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.worker_queue_names(uuid) TO agentdb_queue_api;

CREATE FUNCTION core.queue_replay_claim(p_key text, p_hash bytea)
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
  RETURN replay.response;
END;
$$;
ALTER FUNCTION core.queue_replay_claim(text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_claim(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_claim(text, bytea) TO agentdb_queue_api;
