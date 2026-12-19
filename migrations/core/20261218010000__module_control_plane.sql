-- Module/schema control plane (slice 2A): module catalog, tenant installations,
-- agent-installation bindings and tenant provisioner grants. Tenant-scoped tables
-- carry tenant_id-first primary keys and forced GUC RLS via core.tenant_visible(tenant_id).

CREATE TABLE core.modules (
  module_key text PRIMARY KEY,
  publication_authority text NOT NULL DEFAULT 'approved_first_party',
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT modules_key_check
    CHECK (module_key = lower(btrim(module_key)) AND module_key ~ '^[a-z][a-z0-9._-]{1,95}$'),
  CONSTRAINT modules_authority_check
    CHECK (publication_authority IN ('approved_first_party', 'tenant_provisioner'))
);
ALTER TABLE core.modules OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.modules FROM PUBLIC;
GRANT SELECT ON TABLE core.modules TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.module_versions (
  module_key text NOT NULL REFERENCES core.modules (module_key),
  version text NOT NULL,
  artifact_sha256 text NOT NULL,
  manifest jsonb NOT NULL DEFAULT '{}'::jsonb,
  contract_bundle jsonb NOT NULL DEFAULT '{}'::jsonb,
  approved_by text,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (module_key, version),
  CONSTRAINT module_versions_version_check
    CHECK (char_length(version) BETWEEN 1 AND 64 AND version = btrim(version)),
  CONSTRAINT module_versions_sha_check CHECK (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT module_versions_manifest_check CHECK (jsonb_typeof(manifest) = 'object'),
  CONSTRAINT module_versions_bundle_check CHECK (jsonb_typeof(contract_bundle) = 'object')
);
ALTER TABLE core.module_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.module_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.module_versions TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.module_exports (
  module_key text NOT NULL,
  version text NOT NULL,
  export_key text NOT NULL,
  export_kind text NOT NULL,
  signature text,
  PRIMARY KEY (module_key, version, export_key),
  FOREIGN KEY (module_key, version) REFERENCES core.module_versions (module_key, version),
  CONSTRAINT module_exports_kind_check CHECK (export_kind IN ('function', 'view', 'table', 'type'))
);
ALTER TABLE core.module_exports OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.module_exports FROM PUBLIC;
GRANT SELECT ON TABLE core.module_exports TO agentdb_api, agentdb_coordinator;

-- Deterministic per-tenant schema name: tenant_t_<32 hex chars>.
CREATE FUNCTION core.tenant_schema_name(p_tenant_id uuid)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT 'tenant_t_' || replace(p_tenant_id::text, '-', '');
$$;
ALTER FUNCTION core.tenant_schema_name(uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.tenant_schema_name(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.tenant_schema_name(uuid) TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.tenant_module_installations (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  module_key text NOT NULL,
  module_version text NOT NULL,
  schema_name text NOT NULL,
  artifact_sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  max_schema text NOT NULL DEFAULT 'closed',
  revision bigint NOT NULL DEFAULT 1,
  applied_by uuid REFERENCES core.principals (principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, module_key),
  CONSTRAINT tenant_module_installations_key_check
    CHECK (module_key = lower(btrim(module_key)) AND module_key ~ '^[a-z][a-z0-9._-]{1,95}$'),
  CONSTRAINT tenant_module_installations_schema_check
    CHECK (schema_name = core.tenant_schema_name(tenant_id)),
  CONSTRAINT tenant_module_installations_sha_check CHECK (artifact_sha256 ~ '^[0-9a-f]{64}$'),
  CONSTRAINT tenant_module_installations_status_check
    CHECK (status IN ('active', 'suspended', 'retired')),
  CONSTRAINT tenant_module_installations_max_schema_check
    CHECK (max_schema IN ('closed', 'open')),
  CONSTRAINT tenant_module_installations_revision_check CHECK (revision >= 1)
);
ALTER TABLE core.tenant_module_installations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tenant_module_installations FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.tenant_module_installations
  TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.tenant_module_installations');
CREATE POLICY tenant_module_installations_isolation ON core.tenant_module_installations
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

CREATE TABLE core.agent_installation_modules (
  tenant_id uuid NOT NULL,
  installation_id uuid NOT NULL,
  module_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, installation_id, module_key),
  FOREIGN KEY (tenant_id, installation_id)
    REFERENCES core.agent_installations (tenant_id, installation_id),
  FOREIGN KEY (tenant_id, module_key)
    REFERENCES core.tenant_module_installations (tenant_id, module_key)
);
ALTER TABLE core.agent_installation_modules OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_installation_modules FROM PUBLIC;
GRANT SELECT, INSERT, DELETE ON TABLE core.agent_installation_modules
  TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.agent_installation_modules');
CREATE POLICY agent_installation_modules_isolation ON core.agent_installation_modules
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));

-- Tenant provisioner authority: which principal may apply which module keys, and
-- whether Day-2 CREATE OR REPLACE FUNCTION / open maxSchema updates are permitted.
CREATE TABLE core.tenant_provisioner_grants (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  grant_id uuid NOT NULL DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES core.principals (principal_id),
  module_key_pattern text NOT NULL,
  allow_replace_function boolean NOT NULL DEFAULT false,
  allow_open_schema boolean NOT NULL DEFAULT false,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, grant_id),
  CONSTRAINT tenant_provisioner_grants_pattern_check
    CHECK (module_key_pattern ~ '^([a-z][a-z0-9._-]{1,95}|\*)$')
);
CREATE INDEX tenant_provisioner_grants_principal_idx
  ON core.tenant_provisioner_grants (tenant_id, principal_id)
  WHERE revoked_at IS NULL;
ALTER TABLE core.tenant_provisioner_grants OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.tenant_provisioner_grants FROM PUBLIC;
GRANT SELECT, INSERT, UPDATE ON TABLE core.tenant_provisioner_grants
  TO agentdb_api, agentdb_coordinator;
SELECT core.apply_forced_rls('core.tenant_provisioner_grants');
CREATE POLICY tenant_provisioner_grants_isolation ON core.tenant_provisioner_grants
  USING (core.tenant_visible(tenant_id))
  WITH CHECK (core.tenant_visible(tenant_id));
