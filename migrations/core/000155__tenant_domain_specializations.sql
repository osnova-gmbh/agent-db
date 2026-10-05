-- Tenant domains are installed release contracts, never caller-provided DDL.
CREATE TABLE core.tenant_domain_schemas (
  tenant_id uuid PRIMARY KEY REFERENCES core.tenants(tenant_id),
  schema_name name NOT NULL UNIQUE CHECK (schema_name::text ~ '^tenant_t_[0-9a-f]{32}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE core.domain_module_versions (
  module_key text PRIMARY KEY CHECK (module_key ~ '^[a-z][a-z0-9._-]{1,63}$'),
  module_version integer NOT NULL CHECK (module_version > 0),
  contract jsonb NOT NULL CHECK (jsonb_typeof(contract)='object' AND octet_length(contract::text)<=32768),
  content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256)=32),
  publication_authority text NOT NULL CHECK (publication_authority='platform_migration'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE core.agent_specialization_versions (
  tenant_id uuid NOT NULL, installation_id uuid NOT NULL,
  specialization_version_id uuid NOT NULL DEFAULT gen_random_uuid(),
  specialization_key text NOT NULL CHECK (specialization_key ~ '^[a-z][a-z0-9._-]{1,95}$'),
  module_key text NOT NULL REFERENCES core.domain_module_versions(module_key),
  version integer NOT NULL CHECK (version>0),
  contract jsonb NOT NULL CHECK (jsonb_typeof(contract)='object' AND octet_length(contract::text)<=32768),
  content_sha256 bytea NOT NULL CHECK (octet_length(content_sha256)=32),
  actor_principal_id uuid NOT NULL REFERENCES core.principals(principal_id),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(tenant_id,specialization_version_id),
  UNIQUE(tenant_id,installation_id,version),
  UNIQUE(tenant_id,installation_id,specialization_version_id),
  FOREIGN KEY(tenant_id,installation_id) REFERENCES core.agent_installations(tenant_id,installation_id)
);
CREATE TABLE core.agent_specializations (
  tenant_id uuid NOT NULL, installation_id uuid NOT NULL,
  specialization_version_id uuid NOT NULL, version integer NOT NULL CHECK(version>0),
  PRIMARY KEY(tenant_id,installation_id),
  FOREIGN KEY(tenant_id,installation_id,specialization_version_id)
    REFERENCES core.agent_specialization_versions(tenant_id,installation_id,specialization_version_id)
);
CREATE TABLE core.domain_schema_catalog (
  tenant_id uuid NOT NULL, module_key text NOT NULL REFERENCES core.domain_module_versions(module_key),
  schema_name name NOT NULL, table_name name NOT NULL,
  purpose text NOT NULL CHECK(length(purpose) BETWEEN 1 AND 1024),
  mutability text NOT NULL CHECK(mutability='module_managed'),
  columns jsonb NOT NULL CHECK(jsonb_typeof(columns)='object' AND octet_length(columns::text)<=32768),
  PRIMARY KEY(tenant_id,module_key,table_name),
  FOREIGN KEY(tenant_id) REFERENCES core.tenant_domain_schemas(tenant_id)
);
CREATE FUNCTION core.specialization_visible(p_tenant uuid,p_installation uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
 SELECT core.current_scope()='tenant' AND p_tenant=core.current_tenant_id() AND EXISTS(
   SELECT 1 FROM core.agent_installations i WHERE i.tenant_id=p_tenant AND i.installation_id=p_installation
     AND i.status='active' AND (i.agent_principal_id=core.current_principal_id() OR EXISTS(
       SELECT 1 FROM core.memberships m WHERE m.tenant_id=p_tenant AND m.principal_id=core.current_principal_id()
         AND m.role_name='tenant_admin' AND m.revoked_at IS NULL AND m.valid_from<=clock_timestamp()
         AND (m.valid_until IS NULL OR m.valid_until>clock_timestamp()))));
$$;
ALTER FUNCTION core.specialization_visible(uuid,uuid) OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.specialization_visible(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION core.specialization_visible(uuid,uuid) TO agentdb_api,agentdb_coordinator;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['tenant_domain_schemas','agent_specialization_versions','agent_specializations','domain_schema_catalog'] LOOP
   EXECUTE format('ALTER TABLE core.%I OWNER TO agentdb_owner',t);
   EXECUTE format('REVOKE ALL ON core.%I FROM PUBLIC,agentdb_api,agentdb_coordinator',t);
   PERFORM core.apply_forced_rls('core.'||t);
   EXECUTE format('CREATE POLICY %I ON core.%I USING(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id)) WITH CHECK(current_user=''agentdb_owner'' OR core.tenant_visible(tenant_id))',t||'_isolation',t);
 END LOOP;
END $$;
ALTER TABLE core.domain_module_versions OWNER TO agentdb_owner;
REVOKE ALL ON core.domain_module_versions FROM PUBLIC,agentdb_api,agentdb_coordinator;
CREATE TRIGGER domain_module_versions_immutable BEFORE UPDATE OR DELETE ON core.domain_module_versions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER tenant_domain_schemas_immutable BEFORE UPDATE OR DELETE ON core.tenant_domain_schemas FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER agent_specialization_versions_immutable BEFORE UPDATE OR DELETE ON core.agent_specialization_versions FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER domain_schema_catalog_immutable BEFORE UPDATE OR DELETE ON core.domain_schema_catalog FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
