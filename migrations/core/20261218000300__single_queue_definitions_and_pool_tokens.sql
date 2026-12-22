-- Spec 3: publishers, agent definitions, versions and installations, deployment pools,
-- per-pool hashed worker tokens, deployments and installation succession.
--
-- One queue for the whole database (core.queue, 000400): an agent definition is a column of
-- the queue row, not a queue of its own, so definitions and deployments carry no queue name.
-- A worker serves the definitions of its pool's active deployments. A successor installation
-- takes over the unclaimed core.queue rows of its predecessor by an UPDATE of installation_id.
-- There is no cohort state: an installation is active, draining (claimed or parked work is
-- still pinned to it) or retired; a deployment is active or retired.
SET LOCAL check_function_bodies = off;

CREATE TABLE core.publishers (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  publisher_id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  display_name text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, publisher_id),
  UNIQUE (tenant_id, slug),
  CONSTRAINT publishers_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT publishers_lifecycle_check CHECK (lifecycle IN ('active', 'suspended', 'retired')),
  CONSTRAINT publishers_version_check CHECK (version >= 1)
);
ALTER TABLE core.publishers OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.publishers FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.publishers TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.publishers');
CREATE POLICY publishers_isolation ON core.publishers
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- stable_key keeps the external definition key, also for canonical UUIDs that start with a
-- digit (the slug then gets an 'id-' prefix).
CREATE TABLE core.agent_definitions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  definition_id uuid NOT NULL DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL,
  slug text NOT NULL,
  stable_key text,
  display_name text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, definition_id),
  UNIQUE (tenant_id, publisher_id, slug),
  FOREIGN KEY (tenant_id, publisher_id) REFERENCES core.publishers (tenant_id, publisher_id),
  CONSTRAINT agent_definitions_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9_-]{1,62}$'),
  CONSTRAINT agent_definitions_lifecycle_check
    CHECK (lifecycle IN ('active', 'deprecated', 'retired')),
  CONSTRAINT agent_definitions_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX agent_definitions_stable_key_uidx
  ON core.agent_definitions (tenant_id, publisher_id, stable_key);
ALTER TABLE core.agent_definitions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_definitions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_definitions TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_definitions');
CREATE POLICY agent_definitions_isolation ON core.agent_definitions
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.agent_versions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  version_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  semantic_version text NOT NULL,
  artifact_digest bytea,
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'published',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, version_id),
  UNIQUE (tenant_id, definition_id, semantic_version),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  CONSTRAINT agent_versions_semver_check
    CHECK (char_length(btrim(semantic_version)) BETWEEN 1 AND 64),
  CONSTRAINT agent_versions_digest_check
    CHECK (artifact_digest IS NULL OR octet_length(artifact_digest) = 32),
  CONSTRAINT agent_versions_fingerprint_check CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT agent_versions_status_check
    CHECK (status IN ('draft', 'published', 'deprecated', 'retired'))
);
ALTER TABLE core.agent_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_versions FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_versions TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_versions');
CREATE POLICY agent_versions_isolation ON core.agent_versions
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.agent_installations (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  installation_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  version_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  successor_of_installation_id uuid,
  config_fingerprint jsonb NOT NULL DEFAULT '{}'::jsonb,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, version_id) REFERENCES core.agent_versions (tenant_id, version_id),
  FOREIGN KEY (tenant_id, successor_of_installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id),
  CONSTRAINT agent_installations_fingerprint_check
    CHECK (jsonb_typeof(config_fingerprint) = 'object'),
  CONSTRAINT agent_installations_lifecycle_check
    CHECK (lifecycle IN ('active', 'draining', 'retired')),
  CONSTRAINT agent_installations_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX agent_installations_definition_uidx
  ON core.agent_installations (tenant_id, definition_id)
  WHERE lifecycle = 'active';
-- A predecessor has at most one successor.
CREATE UNIQUE INDEX agent_installations_successor_uidx
  ON core.agent_installations (tenant_id, successor_of_installation_id)
  WHERE successor_of_installation_id IS NOT NULL;
ALTER TABLE core.agent_installations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_installations FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_installations TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_installations');
CREATE POLICY agent_installations_isolation ON core.agent_installations
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- A pool created through the publication commands is bound to one definition and version.
CREATE TABLE core.deployment_pools (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  pool_id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  display_name text NOT NULL,
  definition_id uuid,
  version_id uuid,
  max_concurrency integer NOT NULL DEFAULT 16,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, pool_id),
  UNIQUE (tenant_id, slug),
  FOREIGN KEY (tenant_id, definition_id) REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, version_id) REFERENCES core.agent_versions (tenant_id, version_id),
  CONSTRAINT deployment_pools_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9_-]{1,62}$'),
  CONSTRAINT deployment_pools_concurrency_check CHECK (max_concurrency BETWEEN 1 AND 4096),
  CONSTRAINT deployment_pools_lifecycle_check CHECK (lifecycle IN ('active', 'draining', 'retired')),
  CONSTRAINT deployment_pools_version_check CHECK (version >= 1)
);
ALTER TABLE core.deployment_pools OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.deployment_pools FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.deployment_pools TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.deployment_pools');
CREATE POLICY deployment_pools_isolation ON core.deployment_pools
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Resident workers authenticate with scoped per-pool SHA-256 tokens (zero DDL authority).
CREATE TABLE core.pool_workers (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  worker_id uuid NOT NULL DEFAULT gen_random_uuid(),
  pool_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  worker_name text NOT NULL,
  token_sha256 bytea NOT NULL,
  status text NOT NULL DEFAULT 'active',
  last_seen_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, worker_id),
  UNIQUE (tenant_id, pool_id, worker_name),
  FOREIGN KEY (tenant_id, pool_id) REFERENCES core.deployment_pools (tenant_id, pool_id),
  CONSTRAINT pool_workers_name_check
    CHECK (worker_name = btrim(worker_name) AND char_length(worker_name) BETWEEN 1 AND 128),
  CONSTRAINT pool_workers_token_sha256_check CHECK (octet_length(token_sha256) = 32),
  CONSTRAINT pool_workers_status_check CHECK (status IN ('active', 'draining', 'revoked'))
);
CREATE UNIQUE INDEX pool_workers_active_token_uidx
  ON core.pool_workers (token_sha256)
  WHERE revoked_at IS NULL AND status <> 'revoked';
CREATE INDEX pool_workers_pool_status_idx
  ON core.pool_workers (tenant_id, pool_id, status);
ALTER TABLE core.pool_workers OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.pool_workers FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.pool_workers TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.pool_workers');
CREATE POLICY pool_workers_isolation ON core.pool_workers
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- A deployment puts one installation of a definition on one pool. The partial unique index
-- keeps exactly one active deployment per (tenant_id, definition_id); the workers of that
-- pool may claim core.queue rows of the definition.
CREATE TABLE core.agent_deployments (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  deployment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  pool_id uuid NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, deployment_id),
  FOREIGN KEY (tenant_id, definition_id)
    REFERENCES core.agent_definitions (tenant_id, definition_id),
  FOREIGN KEY (tenant_id, installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, pool_id)
    REFERENCES core.deployment_pools (tenant_id, pool_id),
  CONSTRAINT agent_deployments_lifecycle_check CHECK (lifecycle IN ('active', 'retired')),
  CONSTRAINT agent_deployments_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX agent_deployments_active_uidx
  ON core.agent_deployments (tenant_id, definition_id)
  WHERE lifecycle = 'active';
CREATE INDEX agent_deployments_pool_idx
  ON core.agent_deployments (tenant_id, pool_id, definition_id)
  WHERE lifecycle = 'active';
ALTER TABLE core.agent_deployments OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_deployments FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_deployments TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_deployments');
CREATE POLICY agent_deployments_isolation ON core.agent_deployments
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Publication commands (platform scope, idempotent, audited) ---------------------------------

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
  -- The publisher request has no tenant field. Never pick an arbitrary tenant.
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
  INSERT INTO core.agent_definitions(tenant_id,definition_id,publisher_id,slug,stable_key,display_name)
    VALUES(t,p_id,p_pub,CASE WHEN p_stable ~ '^[0-9]' THEN 'id-'||p_stable ELSE p_stable END,
           p_stable,p_name);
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
  INSERT INTO core.agent_deployments(tenant_id,deployment_id,definition_id,installation_id,pool_id)
    SELECT t,p_id,i.definition_id,p_inst,p_pool
    FROM core.agent_installations i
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

-- A deployment serves workers while it and its installation are active (no cohort state).
CREATE FUNCTION core.deployment_accepts_work(p_tenant uuid, p_deployment uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog AS $$
  SELECT EXISTS (
    SELECT FROM core.agent_deployments d
      JOIN core.agent_installations i ON i.tenant_id = d.tenant_id
       AND i.installation_id = d.installation_id AND i.definition_id = d.definition_id
     WHERE d.tenant_id = p_tenant AND d.deployment_id = p_deployment
       AND d.lifecycle = 'active' AND i.lifecycle = 'active');
$$;
ALTER FUNCTION core.deployment_accepts_work(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.deployment_accepts_work(uuid, uuid) FROM PUBLIC;

-- Pool worker credentials ----------------------------------------------------------------------

-- Resolves a bearer digest to its worker. The worker must be active, in an active pool of an
-- active tenant, and the pool must hold a deployment that accepts work.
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
                  AND d.pool_id=w.pool_id AND d.lifecycle='active'
                  AND core.deployment_accepts_work(d.tenant_id, d.deployment_id)));
  PERFORM set_config('agentdb.scope',coalesce(prior_scope,''),true);
  RETURN result;
END;
$$;
ALTER FUNCTION core.resolve_worker_credential(bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.resolve_worker_credential(bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.resolve_worker_credential(bytea) TO agentdb_api;

-- Installation succession --------------------------------------------------------------------

-- Internal step of core.cmd_succeed_installation: copies the unrevoked grants of the
-- succession's predecessor principal to the successor principal. It runs only in the
-- transaction that created the successor installation (xmin check), takes the predecessor
-- only from that successor's successor_of_installation_id, and skips every
-- (capability, scope) the successor principal already holds, revoked or not, so a repeated
-- call adds nothing and a revoked grant stays revoked. No runtime role may execute it.
-- CREATE OR REPLACE and the explicit REVOKE also replace an earlier, unrestricted definition.
CREATE OR REPLACE FUNCTION core.carry_installation_capability_grants(p_tenant uuid, p_successor uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE v_new uuid; v_old uuid; v_count integer;
BEGIN
  SELECT s.principal_id, o.principal_id INTO v_new, v_old
    FROM core.agent_installations s
    JOIN core.agent_installations o ON o.tenant_id = s.tenant_id
     AND o.installation_id = s.successor_of_installation_id
   WHERE s.tenant_id = p_tenant AND s.installation_id = p_successor AND s.lifecycle = 'active'
     AND s.xmin = pg_current_xact_id()::xid;
  IF v_new IS NULL THEN
    PERFORM core.fail_closed('not_found', 'successor installation');
  END IF;
  IF v_new = v_old THEN
    RETURN 0;
  END IF;
  INSERT INTO core.capability_grants (tenant_id, principal_id, capability, scope)
  SELECT g.tenant_id, v_new, g.capability, g.scope
    FROM core.capability_grants g
   WHERE g.tenant_id = p_tenant AND g.principal_id = v_old AND g.revoked_at IS NULL
     AND NOT EXISTS (
       SELECT FROM core.capability_grants h
        WHERE h.tenant_id = p_tenant AND h.principal_id = v_new
          AND h.capability = g.capability AND h.scope = g.scope);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END $$;
ALTER FUNCTION core.carry_installation_capability_grants(uuid, uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.carry_installation_capability_grants(uuid, uuid)
  FROM PUBLIC, agentdb_api, agentdb_coordinator, agentdb_queue_api;

-- Atomically succeeds the active installation of a definition (platform administrators):
-- a new agent version and installation, the deployment swap on the same pool, rotation of
-- every pool worker token with an agentdb_revocation notification per worker, the module
-- bindings, the predecessor's grants (when the agent principal changes) and agent budget
-- counters, and the handoff of the predecessor's unclaimed core.queue rows by an UPDATE of
-- installation_id. The predecessor stays 'draining' while claimed or parked rows are still
-- pinned to it, else it is 'retired'.
--
-- p_request: {semanticVersion, artifactDigest?, manifestSha256?, policySetDigest,
-- hookSpecDigest, modelId, promptDigest, workerTokens: [{workerName, tokenSha256}],
-- principalId?} as parsed by the installation-control contract.
--
-- No EXCEPTION block on purpose: a block would run the body in a subtransaction, and the
-- grant carry accepts only a successor row created by the top-level transaction.
CREATE FUNCTION core.cmd_succeed_installation(p_tenant uuid, p_inst uuid, p_request jsonb, p_key text, p_hash bytea)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  actor uuid := core.current_principal_id();
  operation_name text := 'succeed_installation';
  result jsonb;
  old core.agent_installations;
  dep core.agent_deployments;
  wanted jsonb := coalesce(p_request->'workerTokens', 'null'::jsonb);
  w record;
  rotated text[] := ARRAY[]::text[];
  v_principal uuid;
  v_version uuid := gen_random_uuid();
  v_inst uuid := gen_random_uuid();
  v_dep uuid := gen_random_uuid();
  v_manifest text;
  v_fingerprint jsonb;
  v_pred_lifecycle text;
  v_grants integer;
  v_budgets integer;
  v_handed integer;
BEGIN
  PERFORM core.require_scope('platform');
  PERFORM core.require_active_tenant(p_tenant);
  PERFORM pg_advisory_xact_lock(hashtextextended(actor::text || operation_name || p_key, 0));
  result := core.claim_idempotency(p_tenant, actor, operation_name, p_key, p_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;

  SELECT * INTO old FROM core.agent_installations
   WHERE tenant_id = p_tenant AND installation_id = p_inst FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'installation'); END IF;
  IF old.lifecycle <> 'active' THEN
    PERFORM core.fail_closed('invalid_transition', 'only the active installation can be succeeded');
  END IF;
  SELECT * INTO dep FROM core.agent_deployments
   WHERE tenant_id = p_tenant AND installation_id = p_inst AND lifecycle = 'active' FOR UPDATE;
  IF NOT FOUND THEN PERFORM core.fail_closed('not_found', 'active deployment'); END IF;

  -- Every non-revoked worker of the pool is rotated, exactly once.
  IF jsonb_typeof(wanted) <> 'array'
     OR (SELECT count(DISTINCT e->>'workerName') FROM jsonb_array_elements(wanted) e)
        <> jsonb_array_length(wanted)
     OR EXISTS (SELECT FROM jsonb_array_elements(wanted) e
                 WHERE coalesce(e->>'tokenSha256', '') !~ '^[0-9a-f]{64}$')
     OR (SELECT count(*) FROM core.pool_workers
          WHERE tenant_id = p_tenant AND pool_id = dep.pool_id
            AND status <> 'revoked' AND revoked_at IS NULL) <> jsonb_array_length(wanted)
     OR EXISTS (SELECT FROM core.pool_workers pw
                 WHERE pw.tenant_id = p_tenant AND pw.pool_id = dep.pool_id
                   AND pw.status <> 'revoked' AND pw.revoked_at IS NULL
                   AND NOT EXISTS (SELECT FROM jsonb_array_elements(wanted) e
                                    WHERE e->>'workerName' = pw.worker_name)) THEN
    PERFORM core.fail_closed('validation_failed', 'workerTokens must cover every active pool worker');
  END IF;
  FOR w IN
    SELECT pw.worker_id, pw.worker_name, pw.principal_id, e->>'tokenSha256' AS token_hex
      FROM core.pool_workers pw
      JOIN jsonb_array_elements(wanted) e ON e->>'workerName' = pw.worker_name
     WHERE pw.tenant_id = p_tenant AND pw.pool_id = dep.pool_id
       AND pw.status <> 'revoked' AND pw.revoked_at IS NULL
     ORDER BY pw.worker_name
       FOR UPDATE OF pw
  LOOP
    UPDATE core.pool_workers
       SET token_sha256 = decode(w.token_hex, 'hex'), status = 'active', updated_at = clock_timestamp()
     WHERE tenant_id = p_tenant AND worker_id = w.worker_id;
    PERFORM pg_notify('agentdb_revocation', jsonb_build_object('table', 'pool_workers',
      'op', 'UPDATE', 'principalId', w.principal_id, 'tenantId', p_tenant)::text);
    rotated := rotated || w.worker_name;
  END LOOP;

  v_principal := coalesce(nullif(p_request->>'principalId', '')::uuid, old.principal_id);
  IF v_principal <> old.principal_id AND NOT EXISTS (
       SELECT FROM core.principals WHERE principal_id = v_principal AND kind = 'agent' AND status = 'active') THEN
    PERFORM core.fail_closed('not_found', 'agent principal');
  END IF;

  v_fingerprint := jsonb_build_object(
    'policy_set_digest', p_request->>'policySetDigest',
    'hook_spec_digest', p_request->>'hookSpecDigest',
    'agent_version_id', v_version,
    'model_id', p_request->>'modelId',
    'prompt_digest', p_request->>'promptDigest',
    'released_at', to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  IF EXISTS (SELECT FROM jsonb_each_text(v_fingerprint) WHERE value IS NULL OR value = '') THEN
    PERFORM core.fail_closed('validation_failed', 'config fingerprint');
  END IF;
  -- The new version keeps the predecessor version's manifest digest unless the request names one.
  v_manifest := coalesce(p_request->>'manifestSha256',
    (SELECT config_fingerprint->>'manifestSha256' FROM core.agent_versions
      WHERE tenant_id = p_tenant AND version_id = old.version_id));
  IF v_manifest IS NOT NULL THEN PERFORM core.require_sha256(v_manifest); END IF;
  IF EXISTS (SELECT FROM core.agent_versions WHERE tenant_id = p_tenant
              AND definition_id = old.definition_id
              AND semantic_version = p_request->>'semanticVersion') THEN
    PERFORM core.fail_closed('conflict', 'semantic version');
  END IF;
  INSERT INTO core.agent_versions
    (tenant_id, version_id, definition_id, semantic_version, artifact_digest, config_fingerprint)
  VALUES (p_tenant, v_version, old.definition_id, p_request->>'semanticVersion',
    CASE WHEN p_request->>'artifactDigest' IS NULL THEN NULL
         ELSE core.require_sha256(p_request->>'artifactDigest') END,
    v_fingerprint || CASE WHEN v_manifest IS NULL THEN '{}'::jsonb
                          ELSE jsonb_build_object('manifestSha256', v_manifest) END);

  v_pred_lifecycle := CASE WHEN EXISTS (
      SELECT FROM core.queue q WHERE q.tenant_id = p_tenant AND q.installation_id = p_inst
         AND q.state IN ('claimed', 'parked'))
    THEN 'draining' ELSE 'retired' END;

  -- Free the single active slots (partial unique indexes) before inserting the successor.
  UPDATE core.agent_deployments
     SET lifecycle = 'retired', version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant AND deployment_id = dep.deployment_id;
  UPDATE core.agent_installations
     SET lifecycle = v_pred_lifecycle, version = version + 1, updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant AND installation_id = p_inst;
  INSERT INTO core.agent_installations
    (tenant_id, installation_id, definition_id, version_id, principal_id,
     successor_of_installation_id, config_fingerprint)
  VALUES (p_tenant, v_inst, old.definition_id, v_version, v_principal, p_inst, v_fingerprint);
  INSERT INTO core.agent_deployments (tenant_id, deployment_id, definition_id, installation_id, pool_id)
  VALUES (p_tenant, v_dep, old.definition_id, v_inst, dep.pool_id);

  INSERT INTO core.agent_installation_modules (tenant_id, installation_id, module_key)
  SELECT tenant_id, v_inst, module_key FROM core.agent_installation_modules
   WHERE tenant_id = p_tenant AND installation_id = p_inst;

  IF v_principal <> old.principal_id THEN
    v_grants := core.carry_installation_capability_grants(p_tenant, v_inst);
  ELSE
    SELECT count(*) INTO v_grants FROM core.capability_grants
     WHERE tenant_id = p_tenant AND principal_id = v_principal AND revoked_at IS NULL;
  END IF;

  -- Agent-scoped budget counters follow the installation (usage and limits preserved).
  UPDATE core.usage_budget_counters
     SET scope_id = v_inst, updated_at = clock_timestamp()
   WHERE scope_type = 'agent' AND tenant_id = p_tenant AND scope_id = p_inst
     AND window_end > clock_timestamp();
  GET DIAGNOSTICS v_budgets = ROW_COUNT;

  -- Unclaimed rows of the single queue move to the successor. Claimed and parked rows stay
  -- with the draining predecessor that runs them.
  UPDATE core.queue
     SET installation_id = v_inst, updated_at = clock_timestamp()
   WHERE tenant_id = p_tenant AND installation_id = p_inst AND state IN ('ready', 'held');
  GET DIAGNOSTICS v_handed = ROW_COUNT;

  result := jsonb_build_object(
    'predecessorInstallationId', p_inst,
    'installationId', v_inst,
    'definitionId', old.definition_id,
    'versionId', v_version,
    'deploymentId', v_dep,
    'configFingerprint', v_fingerprint,
    'rotatedWorkers', to_jsonb(rotated),
    'handedOffQueueItems', v_handed,
    'carriedGrants', v_grants,
    'carriedBudgetCounters', v_budgets,
    'predecessorLifecycle', v_pred_lifecycle);
  PERFORM core.record_tenant_event(p_tenant, operation_name, result);
  PERFORM core.finish_idempotency(p_tenant, actor, operation_name, p_key, 201, result,
    'installation', v_inst);
  RETURN result;
END;
$$;
ALTER FUNCTION core.cmd_succeed_installation(uuid, uuid, jsonb, text, bytea) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.cmd_succeed_installation(uuid, uuid, jsonb, text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.cmd_succeed_installation(uuid, uuid, jsonb, text, bytea) TO agentdb_api;
