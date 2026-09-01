-- B-DB-023: governed publishers, stable definitions, and immutable versions.
-- This leaf is deliberately self-contained; owner UUIDs are commitments to
-- organization/tenant rows introduced by their owning schema leaves.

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
  source_revision text NOT NULL,
  tombstoned_at timestamptz,
  provenance_event_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT publishers_publisher_key_unique UNIQUE (publisher_key),
  CONSTRAINT publishers_publisher_key_nonempty CHECK (btrim(publisher_key) <> ''),
  CONSTRAINT publishers_status_check CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
  CONSTRAINT publishers_owner_kind_check CHECK (owner_kind IN ('platform', 'organization', 'tenant')),
  CONSTRAINT publishers_owner_exclusive_check CHECK (
    (owner_kind = 'platform' AND organization_id IS NULL AND tenant_id IS NULL) OR
    (owner_kind = 'organization' AND organization_id IS NOT NULL AND tenant_id IS NULL) OR
    (owner_kind = 'tenant' AND organization_id IS NULL AND tenant_id IS NOT NULL)
  ),
  CONSTRAINT publishers_signing_policy_object_check CHECK (jsonb_typeof(signing_policy) = 'object'),
  CONSTRAINT publishers_accepted_keys_object_check CHECK (jsonb_typeof(accepted_signing_keys) = 'object'),
  CONSTRAINT publishers_publication_authority_object_check CHECK (jsonb_typeof(publication_authority) = 'object')
);

CREATE TABLE core.agent_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL,
  CONSTRAINT agent_definitions_publisher_id_fkey FOREIGN KEY (publisher_id) REFERENCES core.publishers(id),
  stable_key text NOT NULL,
  display_name text NOT NULL,
  description text,
  source_repository text,
  source_import_ref text,
  runtime_family text NOT NULL,
  manifest_contract text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  source_revision text NOT NULL,
  tombstoned_at timestamptz,
  provenance_event_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_definitions_identity_unique UNIQUE (publisher_id, stable_key),
  CONSTRAINT agent_definitions_stable_key_nonempty CHECK (btrim(stable_key) <> ''),
  CONSTRAINT agent_definitions_status_check CHECK (status IN ('active', 'suspended', 'revoked'))
);

CREATE TABLE core.agent_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_definition_id uuid NOT NULL,
  CONSTRAINT agent_versions_agent_definition_id_fkey FOREIGN KEY (agent_definition_id) REFERENCES core.agent_definitions(id),
  semantic_version text NOT NULL,
  lifecycle text NOT NULL DEFAULT 'draft',
  code_digest text,
  package_digest text,
  image_digest text,
  manifest_digest text,
  dependency_digest text,
  manifest jsonb,
  runtime_contract text,
  sdk_compatibility text,
  model_requirements jsonb,
  tool_requirements jsonb,
  capability_requirements jsonb,
  configuration_schema jsonb,
  signing_key_id text,
  signing_key_version text,
  signature text,
  checksum text,
  publication_event_id uuid,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_versions_identity_unique UNIQUE (agent_definition_id, semantic_version),
  CONSTRAINT agent_versions_semantic_version_nonempty CHECK (btrim(semantic_version) <> ''),
  CONSTRAINT agent_versions_lifecycle_check CHECK (lifecycle IN ('draft', 'published', 'deprecated', 'retired')),
  CONSTRAINT agent_versions_published_shape_check CHECK (
    lifecycle = 'draft' OR (
      code_digest IS NOT NULL AND package_digest IS NOT NULL AND image_digest IS NOT NULL AND
      manifest_digest IS NOT NULL AND dependency_digest IS NOT NULL AND manifest IS NOT NULL AND
      runtime_contract IS NOT NULL AND sdk_compatibility IS NOT NULL AND
      model_requirements IS NOT NULL AND tool_requirements IS NOT NULL AND
      capability_requirements IS NOT NULL AND configuration_schema IS NOT NULL AND
      signing_key_id IS NOT NULL AND signing_key_version IS NOT NULL AND signature IS NOT NULL AND
      checksum IS NOT NULL AND publication_event_id IS NOT NULL AND published_at IS NOT NULL
    )
  )
);

CREATE FUNCTION core.guard_publisher_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.publisher_key IS DISTINCT FROM OLD.publisher_key THEN
    RAISE EXCEPTION 'publisher_key is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION core.guard_definition_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.publisher_id IS DISTINCT FROM OLD.publisher_id OR NEW.stable_key IS DISTINCT FROM OLD.stable_key THEN
    RAISE EXCEPTION 'agent definition identity is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION core.guard_published_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.lifecycle <> 'draft' THEN
      RAISE EXCEPTION 'published agent version cannot be deleted' USING ERRCODE = '23000';
    END IF;
    RETURN OLD;
  END IF;

  IF NOT (
    CASE OLD.lifecycle
      WHEN 'draft' THEN NEW.lifecycle IN ('draft', 'published')
      WHEN 'published' THEN NEW.lifecycle IN ('published', 'deprecated', 'retired')
      WHEN 'deprecated' THEN NEW.lifecycle IN ('deprecated', 'retired')
      WHEN 'retired' THEN NEW.lifecycle = 'retired'
      ELSE false
    END
  ) THEN
    RAISE EXCEPTION 'illegal agent version lifecycle transition' USING ERRCODE = '23000';
  END IF;

  IF OLD.lifecycle <> 'draft' AND ROW(
    NEW.agent_definition_id, NEW.semantic_version, NEW.code_digest, NEW.package_digest,
    NEW.image_digest, NEW.manifest_digest, NEW.dependency_digest, NEW.manifest,
    NEW.runtime_contract, NEW.sdk_compatibility, NEW.model_requirements,
    NEW.tool_requirements, NEW.capability_requirements, NEW.configuration_schema,
    NEW.signing_key_id, NEW.signing_key_version, NEW.signature, NEW.checksum,
    NEW.publication_event_id, NEW.published_at
  ) IS DISTINCT FROM ROW(
    OLD.agent_definition_id, OLD.semantic_version, OLD.code_digest, OLD.package_digest,
    OLD.image_digest, OLD.manifest_digest, OLD.dependency_digest, OLD.manifest,
    OLD.runtime_contract, OLD.sdk_compatibility, OLD.model_requirements,
    OLD.tool_requirements, OLD.capability_requirements, OLD.configuration_schema,
    OLD.signing_key_id, OLD.signing_key_version, OLD.signature, OLD.checksum,
    OLD.publication_event_id, OLD.published_at
  ) THEN
    RAISE EXCEPTION 'published agent version content is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER publishers_identity_immutable
BEFORE UPDATE ON core.publishers FOR EACH ROW EXECUTE FUNCTION core.guard_publisher_identity();
CREATE TRIGGER agent_definitions_identity_immutable
BEFORE UPDATE ON core.agent_definitions FOR EACH ROW EXECUTE FUNCTION core.guard_definition_identity();
CREATE TRIGGER agent_versions_published_immutable
BEFORE UPDATE OR DELETE ON core.agent_versions FOR EACH ROW EXECUTE FUNCTION core.guard_published_version();

CREATE INDEX publishers_owner_organization_idx ON core.publishers (organization_id) WHERE organization_id IS NOT NULL;
CREATE INDEX publishers_owner_tenant_idx ON core.publishers (tenant_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX agent_definitions_publisher_idx ON core.agent_definitions (publisher_id);
CREATE INDEX agent_versions_definition_lifecycle_idx ON core.agent_versions (agent_definition_id, lifecycle);
CREATE INDEX agent_versions_publication_event_idx ON core.agent_versions (publication_event_id) WHERE publication_event_id IS NOT NULL;

ALTER TABLE core.publishers OWNER TO agentdb_owner;
ALTER TABLE core.agent_definitions OWNER TO agentdb_owner;
ALTER TABLE core.agent_versions OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_publisher_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_definition_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_published_version() OWNER TO agentdb_owner;

REVOKE ALL ON TABLE core.publishers, core.agent_definitions, core.agent_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.publishers, core.agent_definitions, core.agent_versions TO agentdb_api;
GRANT SELECT ON TABLE core.publishers, core.agent_definitions, core.agent_versions TO agentdb_coordinator;

ALTER TABLE core.publishers ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.publishers FORCE ROW LEVEL SECURITY;
ALTER TABLE core.agent_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_definitions FORCE ROW LEVEL SECURITY;
ALTER TABLE core.agent_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_versions FORCE ROW LEVEL SECURITY;

CREATE POLICY publishers_governed_access ON core.publishers USING (true) WITH CHECK (true);
CREATE POLICY agent_definitions_governed_access ON core.agent_definitions USING (true) WITH CHECK (true);
CREATE POLICY agent_versions_governed_access ON core.agent_versions USING (true) WITH CHECK (true);
