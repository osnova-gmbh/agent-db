-- Tenant installations, platform pools, and worker identities.

CREATE TABLE core.agent_installations (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  installation_id uuid NOT NULL,
  definition_id uuid NOT NULL REFERENCES core.agent_definitions (definition_id),
  version_id uuid NOT NULL REFERENCES core.agent_versions (version_id),
  agent_principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  status text NOT NULL,
  executable_sha256 bytea NOT NULL,
  manifest_sha256 bytea NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, installation_id),
  CONSTRAINT agent_installations_status_check CHECK (status IN ('active', 'disabled')),
  CONSTRAINT agent_installations_version_check CHECK (version >= 1),
  CONSTRAINT agent_installations_exec_hash_check CHECK (octet_length(executable_sha256) = 32),
  CONSTRAINT agent_installations_manifest_hash_check CHECK (octet_length(manifest_sha256) = 32)
);
CREATE INDEX agent_installations_tenant_id_idx ON core.agent_installations (tenant_id);
CREATE UNIQUE INDEX agent_installations_definition_uidx
  ON core.agent_installations (tenant_id, definition_id)
  WHERE status = 'active';
ALTER TABLE core.agent_installations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_installations FROM PUBLIC;
GRANT SELECT ON TABLE core.agent_installations TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.deployment_pools (
  pool_id uuid PRIMARY KEY,
  definition_id uuid NOT NULL REFERENCES core.agent_definitions (definition_id),
  version_id uuid NOT NULL REFERENCES core.agent_versions (version_id),
  name text NOT NULL,
  status text NOT NULL,
  executable_sha256 bytea NOT NULL,
  manifest_sha256 bytea NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT deployment_pools_name_check
    CHECK (name = lower(btrim(name)) AND name ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT deployment_pools_status_check CHECK (status IN ('active', 'disabled')),
  CONSTRAINT deployment_pools_version_check CHECK (version >= 1),
  CONSTRAINT deployment_pools_exec_hash_check CHECK (octet_length(executable_sha256) = 32),
  CONSTRAINT deployment_pools_manifest_hash_check CHECK (octet_length(manifest_sha256) = 32),
  UNIQUE (definition_id, version_id, name)
);
ALTER TABLE core.deployment_pools OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.deployment_pools FROM PUBLIC;
GRANT SELECT ON TABLE core.deployment_pools TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.agent_deployments (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  deployment_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  pool_id uuid NOT NULL REFERENCES core.deployment_pools (pool_id),
  definition_id uuid NOT NULL,
  version_id uuid NOT NULL,
  status text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, deployment_id),
  CONSTRAINT agent_deployments_status_check CHECK (status IN ('active', 'disabled')),
  CONSTRAINT agent_deployments_version_check CHECK (version >= 1),
  FOREIGN KEY (tenant_id, installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id)
);
CREATE INDEX agent_deployments_tenant_id_idx ON core.agent_deployments (tenant_id);
CREATE UNIQUE INDEX agent_deployments_active_uidx
  ON core.agent_deployments (tenant_id, installation_id)
  WHERE status = 'active';
ALTER TABLE core.agent_deployments OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_deployments FROM PUBLIC;
GRANT SELECT ON TABLE core.agent_deployments TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.pool_workers (
  pool_id uuid NOT NULL REFERENCES core.deployment_pools (pool_id),
  worker_id uuid NOT NULL,
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  status text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (pool_id, worker_id),
  CONSTRAINT pool_workers_status_check CHECK (status IN ('active', 'disabled')),
  CONSTRAINT pool_workers_version_check CHECK (version >= 1),
  UNIQUE (pool_id, principal_id)
);
ALTER TABLE core.pool_workers OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.pool_workers FROM PUBLIC;
GRANT SELECT ON TABLE core.pool_workers TO agentdb_api, agentdb_coordinator;
