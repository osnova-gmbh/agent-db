-- Install, pool, worker, and deployment commands. Digests are reverified.

CREATE FUNCTION core.cmd_create_installation(
  p_installation_id uuid,
  p_tenant_id uuid,
  p_definition_id uuid,
  p_version_id uuid,
  p_agent_principal_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_exec bytea;
  v_manifest bytea;
  v_def uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  PERFORM core.require_active_tenant(p_tenant_id);
  v_replay := core.claim_idempotency(
    p_tenant_id, v_actor, 'admin.installations.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT definition_id, executable_sha256, manifest_sha256
    INTO v_def, v_exec, v_manifest
    FROM core.agent_versions
   WHERE version_id = p_version_id AND status = 'published';
  IF v_def IS NULL OR v_def IS DISTINCT FROM p_definition_id THEN
    PERFORM core.fail_closed('validation_failed', 'version digest');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM core.principals WHERE principal_id = p_agent_principal_id AND status = 'active') THEN
    PERFORM core.fail_closed('not_found', 'principal');
  END IF;
  INSERT INTO core.objects (tenant_id, object_id, type_key, type_version)
  VALUES (p_tenant_id, p_installation_id, 'installation', 1);
  INSERT INTO core.agent_installations (
    tenant_id, installation_id, definition_id, version_id, agent_principal_id,
    status, executable_sha256, manifest_sha256
  ) VALUES (
    p_tenant_id, p_installation_id, p_definition_id, p_version_id, p_agent_principal_id,
    'active', v_exec, v_manifest
  );
  v_result := jsonb_build_object(
    'installationId', p_installation_id,
    'definitionId', p_definition_id,
    'versionId', p_version_id,
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    p_tenant_id, v_actor, 'admin.installations.create', p_idempotency_key, 201, v_result,
    'installation', p_installation_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_pool(
  p_pool_id uuid,
  p_definition_id uuid,
  p_version_id uuid,
  p_name text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_exec bytea;
  v_manifest bytea;
  v_def uuid;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(NULL, v_actor, 'admin.pools.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT definition_id, executable_sha256, manifest_sha256
    INTO v_def, v_exec, v_manifest
    FROM core.agent_versions
   WHERE version_id = p_version_id AND status = 'published';
  IF v_def IS NULL OR v_def IS DISTINCT FROM p_definition_id THEN
    PERFORM core.fail_closed('validation_failed', 'version digest');
  END IF;
  INSERT INTO core.deployment_pools (
    pool_id, definition_id, version_id, name, status, executable_sha256, manifest_sha256
  ) VALUES (
    p_pool_id, p_definition_id, p_version_id, lower(btrim(p_name)), 'active', v_exec, v_manifest
  );
  v_result := jsonb_build_object(
    'poolId', p_pool_id,
    'definitionId', p_definition_id,
    'versionId', p_version_id,
    'name', lower(btrim(p_name)),
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.pools.create', p_idempotency_key, 201, v_result, 'pool', p_pool_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_pool_worker(
  p_worker_id uuid,
  p_pool_id uuid,
  p_principal_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  v_replay := core.claim_idempotency(NULL, v_actor, 'admin.pool_workers.create', p_idempotency_key, p_request_hash);
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM core.deployment_pools WHERE pool_id = p_pool_id AND status = 'active') THEN
    PERFORM core.fail_closed('not_found', 'pool');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM core.principals WHERE principal_id = p_principal_id AND status = 'active') THEN
    PERFORM core.fail_closed('not_found', 'principal');
  END IF;
  INSERT INTO core.pool_workers (pool_id, worker_id, principal_id, status)
  VALUES (p_pool_id, p_worker_id, p_principal_id, 'active');
  v_result := jsonb_build_object(
    'workerId', p_worker_id,
    'poolId', p_pool_id,
    'principalId', p_principal_id,
    'status', 'active'
  );
  PERFORM core.finish_idempotency(
    NULL, v_actor, 'admin.pool_workers.create', p_idempotency_key, 201, v_result, 'pool_worker', p_worker_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.cmd_create_deployment(
  p_deployment_id uuid,
  p_tenant_id uuid,
  p_installation_id uuid,
  p_pool_id uuid,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_replay jsonb;
  v_actor uuid := core.current_principal_id();
  v_inst core.agent_installations%ROWTYPE;
  v_pool core.deployment_pools%ROWTYPE;
  v_result jsonb;
BEGIN
  PERFORM core.require_scope('platform');
  PERFORM core.require_active_tenant(p_tenant_id);
  v_replay := core.claim_idempotency(
    p_tenant_id, v_actor, 'admin.deployments.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT * INTO v_inst
    FROM core.agent_installations
   WHERE tenant_id = p_tenant_id AND installation_id = p_installation_id AND status = 'active';
  SELECT * INTO v_pool FROM core.deployment_pools WHERE pool_id = p_pool_id AND status = 'active';
  IF v_inst.installation_id IS NULL OR v_pool.pool_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'route');
  END IF;
  IF v_inst.definition_id IS DISTINCT FROM v_pool.definition_id
     OR v_inst.version_id IS DISTINCT FROM v_pool.version_id
     OR v_inst.executable_sha256 IS DISTINCT FROM v_pool.executable_sha256
     OR v_inst.manifest_sha256 IS DISTINCT FROM v_pool.manifest_sha256 THEN
    PERFORM core.fail_closed('validation_failed', 'incompatible route');
  END IF;
  INSERT INTO core.agent_deployments (
    tenant_id, deployment_id, installation_id, pool_id, definition_id, version_id, status
  ) VALUES (
    p_tenant_id, p_deployment_id, p_installation_id, p_pool_id,
    v_inst.definition_id, v_inst.version_id, 'active'
  );
  v_result := jsonb_build_object(
    'deploymentId', p_deployment_id,
    'installationId', p_installation_id,
    'poolId', p_pool_id,
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    p_tenant_id, v_actor, 'admin.deployments.create', p_idempotency_key, 201, v_result,
    'deployment', p_deployment_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea)
  TO agentdb_api, agentdb_coordinator;
