-- Platform publication commands mapped to the tenant-scoped PG17 catalog.
-- Preserve the external definition key even for canonical UUIDs starting with a digit.
ALTER TABLE core.agent_definitions ADD COLUMN stable_key text;
CREATE UNIQUE INDEX definition_keys ON core.agent_definitions(tenant_id,publisher_id,stable_key);
ALTER TABLE core.deployment_pools ADD COLUMN definition_id uuid, ADD COLUMN version_id uuid,
  ADD FOREIGN KEY (tenant_id,definition_id) REFERENCES core.agent_definitions,
  ADD FOREIGN KEY (tenant_id,version_id) REFERENCES core.agent_versions;

CREATE FUNCTION core.cmd_create_publisher(p_id uuid, p_slug text, p_name text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'create_publisher';
BEGIN
  PERFORM core.require_scope('platform');
  -- The legacy publisher request has no tenant field. Never pick an arbitrary tenant.
  t := core.current_tenant_id();
  IF t IS NULL THEN
    IF (SELECT count(*) FROM core.tenants WHERE lifecycle='active') <> 1 THEN
      PERFORM core.fail_closed('validation_failed','publisher requires an unambiguous active tenant');
    END IF;
    SELECT tenant_id INTO t FROM core.tenants WHERE lifecycle='active';
  END IF;
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.publishers(tenant_id,publisher_id,slug,display_name)
    VALUES(t,p_id,p_slug,p_name);
  result := jsonb_build_object('publisherId',p_id,'slug',p_slug,'displayName',p_name, 'status','active','version',1);
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 201, result, operation_name, p_id);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_create_agent_definition(p_id uuid, p_pub uuid, p_stable text, p_name text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'create_agent_definition';
BEGIN
  PERFORM core.require_scope('platform');
  SELECT tenant_id INTO t FROM core.publishers WHERE publisher_id=p_pub AND lifecycle='active';
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.agent_definitions(tenant_id,definition_id,publisher_id,slug,stable_key,display_name,queue_name)
    VALUES(t,p_id,p_pub,CASE WHEN p_stable ~ '^[0-9]' THEN 'id-'||p_stable ELSE p_stable END,
           p_stable,p_name,'agentdb.work.'||p_id);
  result := jsonb_build_object('definitionId',p_id,'publisherId',p_pub,'stableKey',p_stable,'displayName',p_name, 'status','active','version',1);
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 201, result, operation_name, p_id);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_create_agent_version(p_id uuid, p_def uuid, p_label text, p_exe text, p_manifest text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'create_agent_version';
BEGIN
  PERFORM core.require_scope('platform');
  SELECT tenant_id INTO t FROM core.agent_definitions WHERE definition_id=p_def AND lifecycle='active';
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM core.require_sha256(p_manifest);
  INSERT INTO core.agent_versions(tenant_id,version_id,definition_id,semantic_version,artifact_digest,config_fingerprint)
    VALUES(t,p_id,p_def,p_label,core.require_sha256(p_exe),jsonb_build_object('manifestSha256',p_manifest));
  result := jsonb_build_object('versionId',p_id,'definitionId',p_def,'versionLabel',p_label,'executableSha256',p_exe,'manifestSha256',p_manifest,'status','published');
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 201, result, operation_name, p_id);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_create_installation(p_id uuid, p_tenant uuid, p_def uuid, p_version uuid, p_agent uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'create_installation';
BEGIN
  PERFORM core.require_scope('platform');
  t := p_tenant;
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.agent_installations(tenant_id,installation_id,definition_id,version_id,principal_id)
    SELECT t,p_id,p_def,p_version,p_agent FROM core.agent_versions
    WHERE tenant_id=t AND definition_id=p_def AND version_id=p_version AND status='published'
      AND EXISTS (SELECT FROM core.principals WHERE principal_id=p_agent AND kind='agent' AND status='active');
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','version or agent'); END IF;
  result := jsonb_build_object('installationId',p_id,'definitionId',p_def,'versionId',p_version, 'status','active','version',1);
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 201, result, operation_name, p_id);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_create_pool(p_id uuid, p_def uuid, p_version uuid, p_name text, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'create_pool';
BEGIN
  PERFORM core.require_scope('platform');
  SELECT tenant_id INTO t FROM core.agent_versions WHERE definition_id=p_def AND version_id=p_version AND status='published';
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.deployment_pools(tenant_id,pool_id,definition_id,version_id,slug,display_name)
    VALUES(t,p_id,p_def,p_version,p_name,p_name);
  result := jsonb_build_object('poolId',p_id,'definitionId',p_def,'versionId',p_version,'name',p_name, 'status','active','version',1);
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 201, result, operation_name, p_id);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_create_pool_worker(p_id uuid, p_pool uuid, p_principal uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'create_pool_worker';
BEGIN
  PERFORM core.require_scope('platform');
  SELECT tenant_id INTO t FROM core.deployment_pools WHERE pool_id=p_pool AND lifecycle='active';
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  -- No usable bearer is returned or stored. The first successor installs its digest.
  INSERT INTO core.pool_workers(tenant_id,worker_id,pool_id,principal_id,worker_name,token_sha256)
    SELECT t,p_id,p_pool,p_principal,
      CASE WHEN EXISTS (SELECT FROM core.pool_workers WHERE tenant_id=t AND pool_id=p_pool)
           THEN p_id::text ELSE 'cogit-worker' END,
      sha256(uuid_send(gen_random_uuid()))
    FROM core.principals WHERE principal_id=p_principal AND status='active' AND kind='service';
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','worker principal'); END IF;
  result := jsonb_build_object('workerId',p_id,'poolId',p_pool,'principalId',p_principal,'status','active');
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 201, result, operation_name, p_id);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_create_deployment(p_id uuid, p_tenant uuid, p_inst uuid, p_pool uuid, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  t uuid;
  actor uuid := core.current_principal_id();
  result jsonb;
  operation_name text := 'create_deployment';
BEGIN
  PERFORM core.require_scope('platform');
  t := p_tenant;
  PERFORM core.require_active_tenant(t);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(t, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  INSERT INTO core.agent_deployments(tenant_id,deployment_id,definition_id,installation_id,pool_id,queue_name)
    SELECT t,p_id,i.definition_id,p_inst,p_pool,d.queue_name
    FROM core.agent_installations i JOIN core.agent_definitions d USING(tenant_id,definition_id)
    JOIN core.deployment_pools p ON p.tenant_id=t AND p.pool_id=p_pool AND p.lifecycle='active'
      AND p.definition_id=i.definition_id AND p.version_id=i.version_id
    WHERE i.tenant_id=t AND i.installation_id=p_inst AND i.lifecycle='active';
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','installation or pool'); END IF;
  result := jsonb_build_object('deploymentId',p_id,'installationId',p_inst,'poolId',p_pool, 'status','active','version',1);
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 201, result, operation_name, p_id);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea) TO agentdb_api;

CREATE FUNCTION core.cmd_transition_agent_cohort(p_tenant uuid, p_inst uuid, p_dep uuid, p_transition text, p_key text, p_hash bytea)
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
  IF p_transition NOT IN ('retain','retire') THEN PERFORM core.fail_closed('validation_failed','transition'); END IF;
  UPDATE core.agent_installations SET lifecycle=CASE p_transition WHEN 'retain' THEN 'retained' ELSE 'retired' END,
    version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND installation_id=p_inst AND lifecycle <> 'retired';
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','installation'); END IF;
  UPDATE core.agent_deployments SET lifecycle=CASE p_transition WHEN 'retain' THEN 'draining' ELSE 'retired' END,
    version=version+1,updated_at=clock_timestamp()
    WHERE tenant_id=t AND installation_id=p_inst AND deployment_id=p_dep AND lifecycle <> 'retired';
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found','deployment'); END IF;
  result := jsonb_build_object('installationId',p_inst,'deploymentId',p_dep,'status',CASE p_transition WHEN 'retain' THEN 'retained' ELSE 'disabled' END);
  PERFORM core.record_tenant_event(t, operation_name, result);
  PERFORM core.finish_idempotency(t, actor, operation_name, p_key, 200, result, operation_name, p_dep);
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  PERFORM core.fail_closed('conflict', operation_name);
END;
$$;
ALTER FUNCTION core.cmd_transition_agent_cohort(uuid, uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_agent_cohort(uuid, uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_agent_cohort(uuid, uuid, uuid, text, text, bytea) TO agentdb_api;
