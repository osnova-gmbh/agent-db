-- Baseline 3: Publishers, agent definitions/versions/installations,
-- deployment pools, per-pool hashed worker tokens, and single logical service
-- queue deployments per (tenant_id, definition_id).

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

-- Each (tenant_id, definition_id) owns exactly one stable logical service queue.
CREATE TABLE core.agent_definitions (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  definition_id uuid NOT NULL DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL,
  slug text NOT NULL,
  display_name text NOT NULL,
  queue_name text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, definition_id),
  UNIQUE (tenant_id, publisher_id, slug),
  UNIQUE (tenant_id, queue_name),
  UNIQUE (tenant_id, definition_id, queue_name),
  FOREIGN KEY (tenant_id, publisher_id) REFERENCES core.publishers (tenant_id, publisher_id),
  CONSTRAINT agent_definitions_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9_-]{1,62}$'),
  CONSTRAINT agent_definitions_queue_name_check
    CHECK (queue_name = lower(btrim(queue_name)) AND queue_name ~ '^[a-z][a-z0-9._:-]{1,127}$'),
  CONSTRAINT agent_definitions_lifecycle_check
    CHECK (lifecycle IN ('active', 'deprecated', 'retired')),
  CONSTRAINT agent_definitions_version_check CHECK (version >= 1)
);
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
    CHECK (lifecycle IN ('active', 'draining', 'retained', 'retired')),
  CONSTRAINT agent_installations_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX agent_installations_definition_uidx
  ON core.agent_installations (tenant_id, definition_id)
  WHERE lifecycle = 'active';
ALTER TABLE core.agent_installations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_installations FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_installations TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_installations');
CREATE POLICY agent_installations_isolation ON core.agent_installations
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.deployment_pools (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  pool_id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL,
  display_name text NOT NULL,
  max_concurrency integer NOT NULL DEFAULT 16,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, pool_id),
  UNIQUE (tenant_id, slug),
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

-- Single logical service queue per (tenant_id, definition_id):
-- The composite FK to core.agent_definitions(tenant_id, definition_id, queue_name)
-- and partial unique index guarantee one stable active service queue per definition.
CREATE TABLE core.agent_deployments (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  deployment_id uuid NOT NULL DEFAULT gen_random_uuid(),
  definition_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  pool_id uuid NOT NULL,
  queue_name text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'active',
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, deployment_id),
  FOREIGN KEY (tenant_id, definition_id, queue_name)
    REFERENCES core.agent_definitions (tenant_id, definition_id, queue_name),
  FOREIGN KEY (tenant_id, installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, pool_id)
    REFERENCES core.deployment_pools (tenant_id, pool_id),
  CONSTRAINT agent_deployments_lifecycle_check CHECK (lifecycle IN ('active', 'draining', 'retired')),
  CONSTRAINT agent_deployments_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX agent_deployments_active_uidx
  ON core.agent_deployments (tenant_id, definition_id)
  WHERE lifecycle = 'active';
CREATE INDEX agent_deployments_queue_idx
  ON core.agent_deployments (tenant_id, queue_name)
  WHERE lifecycle = 'active';
ALTER TABLE core.agent_deployments OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_deployments FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.agent_deployments TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_deployments');
CREATE POLICY agent_deployments_isolation ON core.agent_deployments
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
