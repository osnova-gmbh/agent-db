-- Publication, cohort and worker-readiness command layer for the PostgreSQL 17 baseline.
--
-- The baseline rewrite (20261218*) dropped the publication commands the API still calls
-- (`POST /v1/admin/publishers` failed with 500: function core.cmd_create_publisher does not
-- exist) and the worker readiness/claim helpers (`GET /v1/worker/module-readiness` failed
-- with 500: core.get_module_readiness(uuid) does not exist). This migration restores them on
-- the baseline model:
--   * publishers, definitions, versions, pools and pool workers are tenant-scoped rows. A
--     platform admin request names no tenant for a publisher, so the publisher tenant is the
--     request tenant, an explicit p_tenant_id, or the only active tenant; children inherit
--     the tenant of their parent row (definition -> publisher, version/pool -> definition,
--     pool worker -> pool);
--   * a definition owns one stable service queue whose name pg-boss accepts
--     ('agentdb.work.<definition hex>': letters, digits and dots only);
--   * a pool records the definition/version it serves (additive nullable columns);
--   * a pool worker starts with an unusable random token hash; the per-installation worker
--     token is set by the installation successor (core.pool_workers.token_sha256) and is
--     checked by core.verify_pool_worker_token;
--   * every command is a SECURITY DEFINER entry point owned by agentdb_owner, so the API
--     role keeps its existing table rights and gains no new ones.

ALTER TABLE core.deployment_pools
  ADD COLUMN definition_id uuid,
  ADD COLUMN version_id uuid,
  ADD CONSTRAINT deployment_pools_definition_fk
    FOREIGN KEY (tenant_id, definition_id)
    REFERENCES core.agent_definitions (tenant_id, definition_id),
  ADD CONSTRAINT deployment_pools_version_fk
    FOREIGN KEY (tenant_id, version_id) REFERENCES core.agent_versions (tenant_id, version_id);

-- Resolves the tenant of a platform publication command that names no tenant.
CREATE FUNCTION core.publication_tenant(p_tenant_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_scope text := core.current_scope();
  v_tenant uuid;
  v_count integer;
BEGIN
  IF v_scope = 'tenant' THEN
    IF p_tenant_id IS NOT NULL AND p_tenant_id IS DISTINCT FROM core.current_tenant_id() THEN
      PERFORM core.fail_closed('tenant_scope_violation', 'publication tenant');
    END IF;
    v_tenant := core.current_tenant_id();
  ELSIF v_scope = 'platform' THEN
    v_tenant := COALESCE(p_tenant_id, core.current_tenant_id());
    IF v_tenant IS NULL THEN
      SELECT count(*), min(tenant_id::text)::uuid INTO v_count, v_tenant
        FROM core.tenants WHERE lifecycle = 'active';
      IF v_count <> 1 THEN
        PERFORM core.fail_closed('validation_failed', 'tenantId required');
      END IF;
    END IF;
  ELSE
    PERFORM core.fail_closed('authentication_required', 'missing request context');
  END IF;
  PERFORM core.require_active_tenant(v_tenant);
  RETURN v_tenant;
END;
$$;
ALTER FUNCTION core.publication_tenant(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.publication_tenant(uuid) FROM PUBLIC;

-- Fails unless the request may act on p_tenant_id (platform, or that tenant).
CREATE FUNCTION core.require_publication_access(p_tenant_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.current_scope() = 'platform' THEN
    RETURN;
  END IF;
  IF core.current_scope() = 'tenant' AND p_tenant_id = core.current_tenant_id() THEN
    RETURN;
  END IF;
  PERFORM core.fail_closed('not_found', 'publication resource');
END;
$$;
ALTER FUNCTION core.require_publication_access(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.require_publication_access(uuid) FROM PUBLIC;

CREATE FUNCTION core.cmd_create_publisher(
  p_publisher_id uuid,
  p_slug text,
  p_display_name text,
  p_idempotency_key text,
  p_request_hash bytea,
  p_tenant_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid := core.publication_tenant(p_tenant_id);
  v_actor uuid := core.current_principal_id();
  v_slug text := lower(btrim(p_slug));
  v_replay jsonb;
  v_result jsonb;
BEGIN
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'admin.publishers.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF EXISTS (SELECT 1 FROM core.publishers WHERE tenant_id = v_tenant AND slug = v_slug) THEN
    PERFORM core.fail_closed('conflict', 'publisher slug already exists');
  END IF;
  INSERT INTO core.publishers (tenant_id, publisher_id, slug, display_name)
  VALUES (v_tenant, p_publisher_id, v_slug, btrim(p_display_name));
  PERFORM core.record_tenant_event(
    v_tenant, 'publisher.created', jsonb_build_object('publisherId', p_publisher_id)
  );
  v_result := jsonb_build_object(
    'publisherId', p_publisher_id,
    'slug', v_slug,
    'displayName', btrim(p_display_name),
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'admin.publishers.create', p_idempotency_key, 201, v_result,
    'publisher', p_publisher_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea, uuid)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_publisher(uuid, text, text, text, bytea, uuid)
  TO agentdb_api;

CREATE FUNCTION core.cmd_create_agent_definition(
  p_definition_id uuid,
  p_publisher_id uuid,
  p_stable_key text,
  p_display_name text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
  v_actor uuid := core.current_principal_id();
  v_key text := lower(btrim(p_stable_key));
  v_replay jsonb;
  v_result jsonb;
BEGIN
  SELECT tenant_id INTO v_tenant
    FROM core.publishers
   WHERE publisher_id = p_publisher_id AND lifecycle = 'active';
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('not_found', 'publisher');
  END IF;
  PERFORM core.require_publication_access(v_tenant);
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'admin.definitions.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.agent_definitions
     WHERE tenant_id = v_tenant AND publisher_id = p_publisher_id AND slug = v_key
  ) THEN
    PERFORM core.fail_closed('conflict', 'definition key already exists');
  END IF;
  INSERT INTO core.agent_definitions (
    tenant_id, definition_id, publisher_id, slug, display_name, queue_name
  ) VALUES (
    v_tenant, p_definition_id, p_publisher_id, v_key, btrim(p_display_name),
    'agentdb.work.' || replace(p_definition_id::text, '-', '')
  );
  PERFORM core.record_tenant_event(
    v_tenant, 'agent_definition.created',
    jsonb_build_object('definitionId', p_definition_id, 'publisherId', p_publisher_id)
  );
  v_result := jsonb_build_object(
    'definitionId', p_definition_id,
    'publisherId', p_publisher_id,
    'stableKey', v_key,
    'displayName', btrim(p_display_name),
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'admin.definitions.create', p_idempotency_key, 201, v_result,
    'agent_definition', p_definition_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_agent_definition(uuid, uuid, text, text, text, bytea)
  TO agentdb_api;

CREATE FUNCTION core.cmd_create_agent_version(
  p_version_id uuid,
  p_definition_id uuid,
  p_version_label text,
  p_executable_sha256 text,
  p_manifest_sha256 text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_tenant uuid;
  v_actor uuid := core.current_principal_id();
  v_label text := btrim(p_version_label);
  v_replay jsonb;
  v_result jsonb;
BEGIN
  SELECT tenant_id INTO v_tenant
    FROM core.agent_definitions
   WHERE definition_id = p_definition_id AND lifecycle = 'active';
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('not_found', 'definition');
  END IF;
  PERFORM core.require_publication_access(v_tenant);
  PERFORM core.require_active_tenant(v_tenant);
  PERFORM core.require_sha256(p_executable_sha256);
  PERFORM core.require_sha256(p_manifest_sha256);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'admin.versions.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.agent_versions
     WHERE tenant_id = v_tenant AND definition_id = p_definition_id
       AND semantic_version = v_label
  ) THEN
    PERFORM core.fail_closed('conflict', 'version label already exists');
  END IF;
  INSERT INTO core.agent_versions (
    tenant_id, version_id, definition_id, semantic_version, artifact_digest, config_fingerprint
  ) VALUES (
    v_tenant, p_version_id, p_definition_id, v_label, decode(lower(p_executable_sha256), 'hex'),
    jsonb_build_object(
      'executable_sha256', lower(p_executable_sha256),
      'manifest_sha256', lower(p_manifest_sha256)
    )
  );
  PERFORM core.record_tenant_event(
    v_tenant, 'agent_version.created',
    jsonb_build_object('versionId', p_version_id, 'definitionId', p_definition_id)
  );
  v_result := jsonb_build_object(
    'versionId', p_version_id,
    'definitionId', p_definition_id,
    'versionLabel', v_label,
    'executableSha256', lower(p_executable_sha256),
    'manifestSha256', lower(p_manifest_sha256),
    'status', 'published'
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'admin.versions.create', p_idempotency_key, 201, v_result,
    'agent_version', p_version_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_agent_version(uuid, uuid, text, text, text, text, bytea)
  TO agentdb_api;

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
  v_actor uuid := core.current_principal_id();
  v_replay jsonb;
  v_result jsonb;
  v_version core.agent_versions%ROWTYPE;
BEGIN
  PERFORM core.require_publication_access(p_tenant_id);
  PERFORM core.require_active_tenant(p_tenant_id);
  v_replay := core.claim_idempotency(
    p_tenant_id, v_actor, 'admin.installations.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT * INTO v_version
    FROM core.agent_versions
   WHERE tenant_id = p_tenant_id AND version_id = p_version_id
     AND definition_id = p_definition_id AND status = 'published';
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'published version of definition');
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.principals
     WHERE principal_id = p_agent_principal_id AND status = 'active'
  ) THEN
    PERFORM core.fail_closed('not_found', 'agent principal');
  END IF;
  INSERT INTO core.agent_installations (
    tenant_id, installation_id, definition_id, version_id, principal_id, config_fingerprint
  ) VALUES (
    p_tenant_id, p_installation_id, p_definition_id, p_version_id, p_agent_principal_id,
    v_version.config_fingerprint || jsonb_build_object('agent_version_id', p_version_id)
  );
  PERFORM core.record_tenant_event(
    p_tenant_id, 'agent_installation.created',
    jsonb_build_object('installationId', p_installation_id, 'versionId', p_version_id)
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
    'agent_installation', p_installation_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_installation(uuid, uuid, uuid, uuid, uuid, text, bytea)
  TO agentdb_api;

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
  v_tenant uuid;
  v_actor uuid := core.current_principal_id();
  v_name text := lower(btrim(p_name));
  v_replay jsonb;
  v_result jsonb;
BEGIN
  SELECT tenant_id INTO v_tenant
    FROM core.agent_versions
   WHERE version_id = p_version_id AND definition_id = p_definition_id
     AND status = 'published';
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('not_found', 'published version of definition');
  END IF;
  PERFORM core.require_publication_access(v_tenant);
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'admin.pools.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF EXISTS (SELECT 1 FROM core.deployment_pools WHERE tenant_id = v_tenant AND slug = v_name) THEN
    PERFORM core.fail_closed('conflict', 'pool name already exists');
  END IF;
  INSERT INTO core.deployment_pools (
    tenant_id, pool_id, slug, display_name, definition_id, version_id
  ) VALUES (v_tenant, p_pool_id, v_name, v_name, p_definition_id, p_version_id);
  PERFORM core.record_tenant_event(
    v_tenant, 'deployment_pool.created',
    jsonb_build_object('poolId', p_pool_id, 'definitionId', p_definition_id)
  );
  v_result := jsonb_build_object(
    'poolId', p_pool_id,
    'definitionId', p_definition_id,
    'versionId', p_version_id,
    'name', v_name,
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'admin.pools.create', p_idempotency_key, 201, v_result,
    'deployment_pool', p_pool_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_pool(uuid, uuid, uuid, text, text, bytea)
  TO agentdb_api;

-- A new pool worker is named after its principal and holds an unusable random token hash
-- until the installation successor rotates in the per-installation worker token.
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
  v_tenant uuid;
  v_actor uuid := core.current_principal_id();
  v_replay jsonb;
  v_result jsonb;
BEGIN
  SELECT tenant_id INTO v_tenant
    FROM core.deployment_pools WHERE pool_id = p_pool_id AND lifecycle = 'active';
  IF v_tenant IS NULL THEN
    PERFORM core.fail_closed('not_found', 'pool');
  END IF;
  PERFORM core.require_publication_access(v_tenant);
  PERFORM core.require_active_tenant(v_tenant);
  v_replay := core.claim_idempotency(
    v_tenant, v_actor, 'admin.pool_workers.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM core.principals WHERE principal_id = p_principal_id AND status = 'active'
  ) THEN
    PERFORM core.fail_closed('not_found', 'worker principal');
  END IF;
  IF EXISTS (
    SELECT 1 FROM core.pool_workers
     WHERE tenant_id = v_tenant AND pool_id = p_pool_id AND worker_name = p_principal_id::text
  ) THEN
    PERFORM core.fail_closed('conflict', 'worker already in pool');
  END IF;
  INSERT INTO core.pool_workers (
    tenant_id, worker_id, pool_id, principal_id, worker_name, token_sha256
  ) VALUES (
    v_tenant, p_worker_id, p_pool_id, p_principal_id, p_principal_id::text,
    sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'))
  );
  PERFORM core.record_tenant_event(
    v_tenant, 'pool_worker.created',
    jsonb_build_object('workerId', p_worker_id, 'poolId', p_pool_id)
  );
  v_result := jsonb_build_object(
    'workerId', p_worker_id,
    'poolId', p_pool_id,
    'principalId', p_principal_id,
    'workerName', p_principal_id::text,
    'status', 'active'
  );
  PERFORM core.finish_idempotency(
    v_tenant, v_actor, 'admin.pool_workers.create', p_idempotency_key, 201, v_result,
    'pool_worker', p_worker_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_pool_worker(uuid, uuid, uuid, text, bytea)
  TO agentdb_api;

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
  v_actor uuid := core.current_principal_id();
  v_replay jsonb;
  v_result jsonb;
  v_installation core.agent_installations%ROWTYPE;
  v_pool core.deployment_pools%ROWTYPE;
  v_queue text;
BEGIN
  PERFORM core.require_publication_access(p_tenant_id);
  PERFORM core.require_active_tenant(p_tenant_id);
  v_replay := core.claim_idempotency(
    p_tenant_id, v_actor, 'admin.deployments.create', p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT * INTO v_installation
    FROM core.agent_installations
   WHERE tenant_id = p_tenant_id AND installation_id = p_installation_id
     AND lifecycle = 'active'
   FOR SHARE;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'active installation');
  END IF;
  SELECT * INTO v_pool
    FROM core.deployment_pools
   WHERE tenant_id = p_tenant_id AND pool_id = p_pool_id AND lifecycle = 'active'
   FOR SHARE;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'pool');
  END IF;
  IF v_pool.definition_id IS NOT NULL
     AND v_pool.definition_id IS DISTINCT FROM v_installation.definition_id THEN
    PERFORM core.fail_closed('validation_failed', 'pool serves another definition');
  END IF;
  SELECT queue_name INTO v_queue
    FROM core.agent_definitions
   WHERE tenant_id = p_tenant_id AND definition_id = v_installation.definition_id;
  INSERT INTO core.agent_deployments (
    tenant_id, deployment_id, definition_id, installation_id, pool_id, queue_name
  ) VALUES (
    p_tenant_id, p_deployment_id, v_installation.definition_id, p_installation_id, p_pool_id,
    v_queue
  );
  PERFORM core.record_tenant_event(
    p_tenant_id, 'agent_deployment.created',
    jsonb_build_object(
      'deploymentId', p_deployment_id, 'installationId', p_installation_id, 'poolId', p_pool_id
    )
  );
  v_result := jsonb_build_object(
    'deploymentId', p_deployment_id,
    'installationId', p_installation_id,
    'poolId', p_pool_id,
    'queueName', v_queue,
    'status', 'active',
    'version', 1
  );
  PERFORM core.finish_idempotency(
    p_tenant_id, v_actor, 'admin.deployments.create', p_idempotency_key, 201, v_result,
    'agent_deployment', p_deployment_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_create_deployment(uuid, uuid, uuid, uuid, text, bytea)
  TO agentdb_api;

-- Retain keeps a cohort able to finish pinned work while freeing the single active slot;
-- retire disables it. Unfinished processing blocks retirement.
CREATE FUNCTION core.cmd_transition_agent_cohort(
  p_tenant_id uuid,
  p_installation_id uuid,
  p_deployment_id uuid,
  p_transition text,
  p_idempotency_key text,
  p_request_hash bytea
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_actor uuid := core.current_principal_id();
  v_command text;
  v_replay jsonb;
  v_result jsonb;
  v_installation core.agent_installations%ROWTYPE;
  v_deployment core.agent_deployments%ROWTYPE;
BEGIN
  PERFORM core.require_scope('platform');
  PERFORM core.require_active_tenant(p_tenant_id);
  IF p_transition IS NULL OR p_transition NOT IN ('retain', 'retire') THEN
    PERFORM core.fail_closed('validation_failed', 'cohort transition');
  END IF;
  v_command := 'admin.cohorts.' || p_transition;
  v_replay := core.claim_idempotency(
    p_tenant_id, v_actor, v_command, p_idempotency_key, p_request_hash
  );
  IF v_replay IS NOT NULL THEN
    RETURN v_replay;
  END IF;
  SELECT * INTO v_installation
    FROM core.agent_installations
   WHERE tenant_id = p_tenant_id AND installation_id = p_installation_id
   FOR UPDATE;
  SELECT * INTO v_deployment
    FROM core.agent_deployments
   WHERE tenant_id = p_tenant_id AND deployment_id = p_deployment_id
     AND installation_id = p_installation_id
   FOR UPDATE;
  IF v_installation.installation_id IS NULL OR v_deployment.deployment_id IS NULL THEN
    PERFORM core.fail_closed('not_found', 'cohort');
  END IF;
  IF p_transition = 'retain' THEN
    IF v_installation.lifecycle NOT IN ('active', 'retained') THEN
      PERFORM core.fail_closed('invalid_transition', 'only an active cohort can be retained');
    END IF;
    UPDATE core.agent_installations
       SET lifecycle = 'retained', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant_id AND installation_id = p_installation_id
       AND lifecycle <> 'retained';
    UPDATE core.agent_deployments
       SET lifecycle = 'draining', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant_id AND deployment_id = p_deployment_id
       AND lifecycle <> 'draining';
    v_result := jsonb_build_object(
      'installationId', p_installation_id, 'deploymentId', p_deployment_id, 'status', 'retained'
    );
  ELSE
    IF EXISTS (
      SELECT 1 FROM core.processing_items
       WHERE tenant_id = p_tenant_id AND installation_id = p_installation_id
         AND state = 'processing'
    ) THEN
      PERFORM core.fail_closed('invalid_transition', 'cohort has unfinished processing');
    END IF;
    UPDATE core.agent_installations
       SET lifecycle = 'retired', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant_id AND installation_id = p_installation_id
       AND lifecycle <> 'retired';
    UPDATE core.agent_deployments
       SET lifecycle = 'retired', version = version + 1, updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant_id AND deployment_id = p_deployment_id
       AND lifecycle <> 'retired';
    v_result := jsonb_build_object(
      'installationId', p_installation_id, 'deploymentId', p_deployment_id, 'status', 'disabled'
    );
  END IF;
  PERFORM core.record_tenant_event(p_tenant_id, 'agent_cohort.' || p_transition, v_result);
  PERFORM core.finish_idempotency(
    p_tenant_id, v_actor, v_command, p_idempotency_key, 200, v_result,
    'agent_installation', p_installation_id
  );
  RETURN v_result;
END;
$$;
ALTER FUNCTION core.cmd_transition_agent_cohort(uuid, uuid, uuid, text, text, bytea)
  OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_transition_agent_cohort(uuid, uuid, uuid, text, text, bytea)
  FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_transition_agent_cohort(uuid, uuid, uuid, text, text, bytea)
  TO agentdb_api;

-- Worker-facing lookups run before the request is bound to a tenant, and forced RLS hides
-- every tenant row from an unbound worker scope, the function owner included. A GUC cannot
-- be pinned in the function declaration (the migrator may not set agentdb.scope there), so
-- these entry points switch the transaction-local scope to 'platform' for their own reads and
-- restore the caller's scope and tenant before returning or re-raising, as the attempt
-- verifier does for its tenant binding.
CREATE FUNCTION core.enter_platform_read()
RETURNS text[]
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
DECLARE
  v_saved text[] := ARRAY[
    COALESCE(current_setting('agentdb.scope', true), ''),
    COALESCE(current_setting('agentdb.tenant_id', true), '')
  ];
BEGIN
  PERFORM set_config('agentdb.scope', 'platform', true);
  RETURN v_saved;
END;
$$;
ALTER FUNCTION core.enter_platform_read() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.enter_platform_read() FROM PUBLIC;

CREATE FUNCTION core.leave_platform_read(p_saved text[])
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM set_config('agentdb.scope', p_saved[1], true);
  PERFORM set_config('agentdb.tenant_id', p_saved[2], true);
END;
$$;
ALTER FUNCTION core.leave_platform_read(text[]) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.leave_platform_read(text[]) FROM PUBLIC;

-- Per-installation worker credential: the API hashes the presented bearer token and asks
-- for the one active pool worker holding that hash. No row means the token is not valid.
CREATE FUNCTION core.verify_pool_worker_token(p_token_sha256 bytea)
RETURNS TABLE (
  worker_id uuid,
  tenant_id uuid,
  pool_id uuid,
  principal_id uuid,
  worker_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_saved text[] := core.enter_platform_read();
  v_row record;
BEGIN
  SELECT w.worker_id, w.tenant_id, w.pool_id, w.principal_id, w.worker_name INTO v_row
    FROM core.pool_workers w
    JOIN core.tenants t ON t.tenant_id = w.tenant_id AND t.lifecycle = 'active'
    JOIN core.principals p ON p.principal_id = w.principal_id AND p.status = 'active'
   WHERE octet_length(p_token_sha256) = 32
     AND w.token_sha256 = p_token_sha256
     AND w.status = 'active'
     AND w.revoked_at IS NULL;
  PERFORM core.leave_platform_read(v_saved);
  IF v_row.worker_id IS NULL THEN
    RETURN;
  END IF;
  worker_id := v_row.worker_id;
  tenant_id := v_row.tenant_id;
  pool_id := v_row.pool_id;
  principal_id := v_row.principal_id;
  worker_name := v_row.worker_name;
  RETURN NEXT;
EXCEPTION WHEN OTHERS THEN
  PERFORM core.leave_platform_read(v_saved);
  RAISE;
END;
$$;
ALTER FUNCTION core.verify_pool_worker_token(bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.verify_pool_worker_token(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.verify_pool_worker_token(bytea) TO agentdb_api;

-- True when the calling worker principal is an active worker of the pool.
CREATE FUNCTION core.worker_in_pool(p_pool_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1 FROM core.pool_workers w
     WHERE w.pool_id = p_pool_id
       AND w.principal_id = core.current_principal_id()
       AND w.status = 'active'
       AND w.revoked_at IS NULL
  );
$$;
ALTER FUNCTION core.worker_in_pool(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_in_pool(uuid) FROM PUBLIC;

-- Worker readiness for one installation: the cohort route and the tenant database
-- packages attached to it. Only a worker of the routed pool (or the platform) may read it.
CREATE FUNCTION core.get_module_readiness(p_installation_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_installation core.agent_installations%ROWTYPE;
  v_deployment core.agent_deployments%ROWTYPE;
  v_packages jsonb;
  v_failures jsonb;
  v_scope text := core.current_scope();
  v_saved text[];
  v_result jsonb;
BEGIN
  IF v_scope IS NULL OR v_scope NOT IN ('worker', 'platform') THEN
    PERFORM core.fail_closed('permission_denied', 'worker readiness');
  END IF;
  v_saved := core.enter_platform_read();
  SELECT * INTO v_installation
    FROM core.agent_installations
   WHERE installation_id = p_installation_id AND lifecycle IN ('active', 'retained');
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'installation');
  END IF;
  SELECT * INTO v_deployment
    FROM core.agent_deployments
   WHERE tenant_id = v_installation.tenant_id AND installation_id = p_installation_id
     AND lifecycle = CASE WHEN v_installation.lifecycle = 'active' THEN 'active' ELSE 'draining' END
   ORDER BY created_at DESC
   LIMIT 1;
  IF NOT FOUND THEN
    PERFORM core.fail_closed('not_found', 'deployment');
  END IF;
  IF v_scope = 'worker' AND NOT core.worker_in_pool(v_deployment.pool_id) THEN
    PERFORM core.fail_closed('not_found', 'installation');
  END IF;
  SELECT
    COALESCE(jsonb_agg(jsonb_build_object(
      'moduleKey', m.module_key,
      'version', m.module_version,
      'schemaName', m.schema_name,
      'artifactSha256', m.artifact_sha256,
      'status', m.status
    ) ORDER BY m.module_key), '[]'::jsonb),
    COALESCE(jsonb_agg(jsonb_build_object(
      'moduleKey', m.module_key,
      'code', 'module_not_active',
      'message', 'module status is ' || m.status
    ) ORDER BY m.module_key) FILTER (WHERE m.status <> 'active'), '[]'::jsonb)
    INTO v_packages, v_failures
    FROM core.agent_installation_modules a
    JOIN core.tenant_module_installations m
      ON m.tenant_id = a.tenant_id AND m.module_key = a.module_key
   WHERE a.tenant_id = v_installation.tenant_id AND a.installation_id = p_installation_id;
  v_result := jsonb_build_object(
    'ready', jsonb_array_length(v_failures) = 0,
    'installationId', p_installation_id,
    'agentVersionId', v_installation.version_id,
    'deploymentId', v_deployment.deployment_id,
    'poolId', v_deployment.pool_id,
    'cohortStatus', v_installation.lifecycle,
    'runtimeContinuationFormats',
      jsonb_build_array('cogit.runtime.continuation.v1', 'cogit.runtime.continuation.v2'),
    'databasePackages', v_packages,
    'failures', v_failures
  );
  PERFORM core.leave_platform_read(v_saved);
  RETURN v_result;
EXCEPTION WHEN OTHERS THEN
  IF v_saved IS NOT NULL THEN
    PERFORM core.leave_platform_read(v_saved);
  END IF;
  RAISE;
END;
$$;
ALTER FUNCTION core.get_module_readiness(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.get_module_readiness(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.get_module_readiness(uuid) TO agentdb_api;

-- Recovery mode for command paths: 'active', 'draining' or 'freeze'.
CREATE FUNCTION core.recovery_mode()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT COALESCE(
    (SELECT mode FROM core.recovery_state WHERE state_key = 'singleton'), 'active'
  );
$$;
ALTER FUNCTION core.recovery_mode() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.recovery_mode() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.recovery_mode()
  TO agentdb_api, agentdb_coordinator, agentdb_queue_api;

-- Queue paths refuse new delivery work while recovery holds the freeze.
CREATE FUNCTION core.queue_require_recovery_active()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF core.recovery_mode() = 'freeze' THEN
    PERFORM core.fail_closed('permission_denied', 'recovery freeze');
  END IF;
END;
$$;
ALTER FUNCTION core.queue_require_recovery_active() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_require_recovery_active() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_require_recovery_active()
  TO agentdb_api, agentdb_coordinator, agentdb_queue_api;

-- Service queues a worker of the pool may fetch from. Membership is checked first; the
-- names are the definitions' stable queues, which use only characters pg-boss accepts.
CREATE FUNCTION core.worker_queue_names(p_pool_id uuid)
RETURNS text[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_names text[];
  v_saved text[];
BEGIN
  IF core.current_scope() IS DISTINCT FROM 'worker' THEN
    PERFORM core.fail_closed('permission_denied', 'worker pool membership');
  END IF;
  v_saved := core.enter_platform_read();
  IF NOT core.worker_in_pool(p_pool_id) THEN
    PERFORM core.fail_closed('permission_denied', 'worker pool membership');
  END IF;
  SELECT COALESCE(array_agg(DISTINCT d.queue_name ORDER BY d.queue_name), ARRAY[]::text[])
    INTO v_names
    FROM core.agent_deployments d
   WHERE d.pool_id = p_pool_id AND d.lifecycle IN ('active', 'draining');
  IF EXISTS (SELECT 1 FROM unnest(v_names) n WHERE n !~ '^[A-Za-z0-9_.\-/]+$') THEN
    PERFORM core.fail_closed('internal_error', 'queue name not accepted by the queue engine');
  END IF;
  PERFORM core.leave_platform_read(v_saved);
  RETURN v_names;
EXCEPTION WHEN OTHERS THEN
  IF v_saved IS NOT NULL THEN
    PERFORM core.leave_platform_read(v_saved);
  END IF;
  RAISE;
END;
$$;
ALTER FUNCTION core.worker_queue_names(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.worker_queue_names(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.worker_queue_names(uuid) TO agentdb_api, agentdb_queue_api;

-- Replays a completed claim of this worker principal for the same claim key, NULL when
-- the claim must run. A key reused for another pool fails closed.
CREATE FUNCTION core.queue_replay_claim(p_claim_key text, p_request_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_row core.idempotency_records%ROWTYPE;
  v_saved text[];
BEGIN
  IF core.current_scope() IS DISTINCT FROM 'worker' THEN
    PERFORM core.fail_closed('permission_denied', 'worker claim');
  END IF;
  v_saved := core.enter_platform_read();
  SELECT * INTO v_row
    FROM core.idempotency_records
   WHERE principal_id = core.current_principal_id()
     AND operation = 'worker.claims'
     AND idempotency_key = p_claim_key
   ORDER BY created_at DESC
   LIMIT 1;
  PERFORM core.leave_platform_read(v_saved);
  IF v_row.idempotency_key IS NULL THEN
    RETURN NULL;
  END IF;
  IF v_row.request_sha256 <> p_request_hash THEN
    PERFORM core.fail_closed('idempotency_conflict', 'key reused with different input');
  END IF;
  RETURN CASE WHEN v_row.status = 'completed' THEN v_row.response END;
END;
$$;
ALTER FUNCTION core.queue_replay_claim(text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.queue_replay_claim(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.queue_replay_claim(text, bytea) TO agentdb_api, agentdb_queue_api;
