-- B-DB-023: governed publication identities and immutable agent versions.
-- Forward-only and independently executable after the core identity/event tables exist.

CREATE TABLE core.publishers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_key text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  owner_kind text NOT NULL,
  organization_id uuid,
  tenant_id uuid,
  signing_policy jsonb NOT NULL,
  accepted_signing_keys jsonb NOT NULL,
  publication_authority jsonb NOT NULL,
  external_source_revision bigint,
  tombstoned_at timestamptz,
  provenance_event_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT publishers_publisher_key_key UNIQUE (publisher_key),
  CONSTRAINT publishers_status_check CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
  CONSTRAINT publishers_owner_kind_check CHECK (owner_kind IN ('platform', 'organization', 'tenant')),
  CONSTRAINT publishers_owner_shape_check CHECK (
    (owner_kind = 'platform' AND organization_id IS NULL AND tenant_id IS NULL) OR
    (owner_kind = 'organization' AND organization_id IS NOT NULL AND tenant_id IS NULL) OR
    (owner_kind = 'tenant' AND organization_id IS NULL AND tenant_id IS NOT NULL)
  ),
  CONSTRAINT publishers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES core.organizations(id),
  CONSTRAINT publishers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES core.tenants(id),
  CONSTRAINT publishers_provenance_event_id_fkey FOREIGN KEY (provenance_event_id) REFERENCES core.events(id)
);

CREATE TABLE core.agent_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL,
  stable_key text NOT NULL,
  display_name text NOT NULL,
  description text,
  source_repository_url text,
  source_import_ref text,
  runtime_family text NOT NULL,
  manifest_contract jsonb NOT NULL,
  status text NOT NULL DEFAULT 'active',
  provenance_event_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_definitions_publisher_stable_key_key UNIQUE (publisher_id, stable_key),
  CONSTRAINT agent_definitions_status_check CHECK (status IN ('active', 'deprecated', 'retired')),
  CONSTRAINT agent_definitions_publisher_id_fkey FOREIGN KEY (publisher_id) REFERENCES core.publishers(id),
  CONSTRAINT agent_definitions_provenance_event_id_fkey FOREIGN KEY (provenance_event_id) REFERENCES core.events(id)
);

CREATE TABLE core.agent_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_definition_id uuid NOT NULL,
  semantic_version text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'draft',
  code_digest text,
  package_digest text,
  image_digest text,
  manifest_digest text,
  dependency_digest text,
  runtime_contract_version text,
  sdk_compatibility_versions jsonb,
  manifest jsonb,
  dependency_requirements jsonb,
  model_requirements jsonb,
  tool_requirements jsonb,
  capability_requirements jsonb,
  configuration_schema jsonb,
  signer_key_id text,
  signer_key_version text,
  signature bytea,
  checksum bytea,
  publication_event_id uuid,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_versions_definition_semantic_version_key UNIQUE (agent_definition_id, semantic_version),
  CONSTRAINT agent_versions_lifecycle_check CHECK (lifecycle IN ('draft', 'published', 'deprecated', 'retired')),
  CONSTRAINT agent_versions_published_commitments_check CHECK (
    lifecycle = 'draft' OR (
      code_digest IS NOT NULL AND package_digest IS NOT NULL AND image_digest IS NOT NULL AND
      manifest_digest IS NOT NULL AND dependency_digest IS NOT NULL AND
      runtime_contract_version IS NOT NULL AND sdk_compatibility_versions IS NOT NULL AND
      manifest IS NOT NULL AND dependency_requirements IS NOT NULL AND
      model_requirements IS NOT NULL AND tool_requirements IS NOT NULL AND
      capability_requirements IS NOT NULL AND configuration_schema IS NOT NULL AND
      signer_key_id IS NOT NULL AND signer_key_version IS NOT NULL AND signature IS NOT NULL AND
      checksum IS NOT NULL AND publication_event_id IS NOT NULL AND published_at IS NOT NULL
    )
  ),
  CONSTRAINT agent_versions_agent_definition_id_fkey FOREIGN KEY (agent_definition_id) REFERENCES core.agent_definitions(id),
  CONSTRAINT agent_versions_publication_event_id_fkey FOREIGN KEY (publication_event_id) REFERENCES core.events(id)
);

CREATE INDEX publishers_organization_id_idx ON core.publishers (organization_id) WHERE organization_id IS NOT NULL;
CREATE INDEX publishers_tenant_id_idx ON core.publishers (tenant_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX publishers_provenance_event_id_idx ON core.publishers (provenance_event_id) WHERE provenance_event_id IS NOT NULL;
CREATE INDEX agent_definitions_provenance_event_id_idx ON core.agent_definitions (provenance_event_id) WHERE provenance_event_id IS NOT NULL;
CREATE INDEX agent_versions_publication_event_id_idx ON core.agent_versions (publication_event_id) WHERE publication_event_id IS NOT NULL;

CREATE FUNCTION core.guard_publisher_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.publisher_key IS DISTINCT FROM OLD.publisher_key THEN
    RAISE EXCEPTION 'publisher_key is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION core.guard_agent_definition_identity() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.publisher_id IS DISTINCT FROM OLD.publisher_id OR NEW.stable_key IS DISTINCT FROM OLD.stable_key THEN
    RAISE EXCEPTION 'agent definition identity is immutable';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION core.guard_published_agent_version() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.lifecycle <> 'draft' THEN RAISE EXCEPTION 'published agent versions cannot be deleted'; END IF;
    RETURN OLD;
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id OR
     NEW.agent_definition_id IS DISTINCT FROM OLD.agent_definition_id OR
     NEW.semantic_version IS DISTINCT FROM OLD.semantic_version THEN
    RAISE EXCEPTION 'agent version identity is immutable';
  END IF;

  IF OLD.lifecycle <> 'draft' THEN
    IF (NEW.id, NEW.agent_definition_id, NEW.semantic_version, NEW.code_digest,
        NEW.package_digest, NEW.image_digest, NEW.manifest_digest, NEW.dependency_digest,
        NEW.runtime_contract_version, NEW.sdk_compatibility_versions, NEW.manifest,
        NEW.dependency_requirements, NEW.model_requirements, NEW.tool_requirements,
        NEW.capability_requirements, NEW.configuration_schema, NEW.signer_key_id,
        NEW.signer_key_version, NEW.signature, NEW.checksum, NEW.publication_event_id,
        NEW.published_at, NEW.created_at)
       IS DISTINCT FROM
       (OLD.id, OLD.agent_definition_id, OLD.semantic_version, OLD.code_digest,
        OLD.package_digest, OLD.image_digest, OLD.manifest_digest, OLD.dependency_digest,
        OLD.runtime_contract_version, OLD.sdk_compatibility_versions, OLD.manifest,
        OLD.dependency_requirements, OLD.model_requirements, OLD.tool_requirements,
        OLD.capability_requirements, OLD.configuration_schema, OLD.signer_key_id,
        OLD.signer_key_version, OLD.signature, OLD.checksum, OLD.publication_event_id,
        OLD.published_at, OLD.created_at) THEN
      RAISE EXCEPTION 'published agent version content is immutable';
    END IF;
    IF NOT ((OLD.lifecycle = 'published' AND NEW.lifecycle = 'deprecated') OR
            (OLD.lifecycle = 'deprecated' AND NEW.lifecycle = 'retired') OR
            OLD.lifecycle = NEW.lifecycle) THEN
      RAISE EXCEPTION 'invalid published agent version lifecycle transition';
    END IF;
  ELSIF NEW.lifecycle NOT IN ('draft', 'published') THEN
    RAISE EXCEPTION 'a draft agent version may only be published';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER publishers_immutable_identity BEFORE UPDATE ON core.publishers
  FOR EACH ROW EXECUTE FUNCTION core.guard_publisher_identity();
CREATE TRIGGER agent_definitions_immutable_identity BEFORE UPDATE ON core.agent_definitions
  FOR EACH ROW EXECUTE FUNCTION core.guard_agent_definition_identity();
CREATE TRIGGER agent_versions_published_immutable BEFORE UPDATE OR DELETE ON core.agent_versions
  FOR EACH ROW EXECUTE FUNCTION core.guard_published_agent_version();

ALTER TABLE core.publishers OWNER TO agentdb_owner;
ALTER TABLE core.agent_definitions OWNER TO agentdb_owner;
ALTER TABLE core.agent_versions OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_publisher_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_agent_definition_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_published_agent_version() OWNER TO agentdb_owner;

REVOKE ALL ON TABLE core.publishers, core.agent_definitions, core.agent_versions FROM PUBLIC;
REVOKE ALL ON FUNCTION core.guard_publisher_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION core.guard_agent_definition_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION core.guard_published_agent_version() FROM PUBLIC;
GRANT SELECT ON TABLE core.publishers, core.agent_definitions, core.agent_versions TO agentdb_api;
GRANT SELECT ON TABLE core.publishers, core.agent_definitions, core.agent_versions TO agentdb_coordinator;

ALTER TABLE core.publishers ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.publishers FORCE ROW LEVEL SECURITY;
ALTER TABLE core.agent_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_definitions FORCE ROW LEVEL SECURITY;
ALTER TABLE core.agent_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_versions FORCE ROW LEVEL SECURITY;
CREATE POLICY publishers_read ON core.publishers FOR SELECT TO agentdb_api, agentdb_coordinator USING (true);
CREATE POLICY agent_definitions_read ON core.agent_definitions FOR SELECT TO agentdb_api, agentdb_coordinator USING (true);
CREATE POLICY agent_versions_read ON core.agent_versions FOR SELECT TO agentdb_api, agentdb_coordinator USING (true);
