-- B-DB-023: governed publication identities.  This leaf is applied after the
-- organization and tenant identity migrations by its Stage 2 parent.

CREATE TABLE core.publishers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_key text NOT NULL,
  owner_kind text NOT NULL,
  organization_id uuid REFERENCES core.organizations(id),
  tenant_id uuid REFERENCES core.tenants(id),
  status text NOT NULL DEFAULT 'pending',
  signing_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  accepted_signing_key_id text NOT NULL,
  accepted_signing_key_version text NOT NULL,
  provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT publishers_publisher_key_unique UNIQUE (publisher_key),
  CONSTRAINT publishers_key_nonempty CHECK (publisher_key <> ''),
  CONSTRAINT publishers_status_check CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
  CONSTRAINT publishers_owner_check CHECK (
    (owner_kind = 'platform' AND organization_id IS NULL AND tenant_id IS NULL) OR
    (owner_kind = 'organization' AND organization_id IS NOT NULL AND tenant_id IS NULL) OR
    (owner_kind = 'tenant' AND organization_id IS NULL AND tenant_id IS NOT NULL)
  )
);

CREATE TABLE core.agent_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL REFERENCES core.publishers(id),
  stable_key text NOT NULL,
  display_name text NOT NULL,
  description text,
  source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  runtime_metadata jsonb NOT NULL,
  manifest_metadata jsonb NOT NULL,
  status text NOT NULL DEFAULT 'active',
  provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_definitions_identity_unique UNIQUE (publisher_id, stable_key),
  CONSTRAINT agent_definitions_stable_key_nonempty CHECK (stable_key <> ''),
  CONSTRAINT agent_definitions_status_check CHECK (status IN ('active', 'deprecated', 'retired'))
);

CREATE TABLE core.agent_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_definition_id uuid NOT NULL REFERENCES core.agent_definitions(id),
  semantic_version text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  code_digest text,
  package_digest text,
  image_digest text,
  manifest_digest text,
  dependency_digest text,
  runtime_compatibility jsonb,
  sdk_compatibility jsonb,
  model_commitments jsonb,
  tool_commitments jsonb,
  capability_commitments jsonb,
  configuration_schema jsonb,
  signer_key_id text,
  signer_key_version text,
  signature text,
  checksum text,
  publication_event_id uuid,
  provenance jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz,
  CONSTRAINT agent_versions_identity_unique UNIQUE (agent_definition_id, semantic_version),
  CONSTRAINT agent_versions_semver_nonempty CHECK (semantic_version <> ''),
  CONSTRAINT agent_versions_status_check CHECK (status IN ('draft', 'published', 'deprecated', 'retired')),
  CONSTRAINT agent_versions_publication_complete CHECK (status = 'draft' OR (
    code_digest IS NOT NULL AND package_digest IS NOT NULL AND image_digest IS NOT NULL AND
    manifest_digest IS NOT NULL AND dependency_digest IS NOT NULL AND
    runtime_compatibility IS NOT NULL AND sdk_compatibility IS NOT NULL AND
    model_commitments IS NOT NULL AND tool_commitments IS NOT NULL AND
    capability_commitments IS NOT NULL AND configuration_schema IS NOT NULL AND
    signer_key_id IS NOT NULL AND signer_key_version IS NOT NULL AND signature IS NOT NULL AND
    checksum IS NOT NULL AND publication_event_id IS NOT NULL AND published_at IS NOT NULL
  ))
);

CREATE INDEX publishers_organization_id_idx ON core.publishers (organization_id) WHERE organization_id IS NOT NULL;
CREATE INDEX publishers_tenant_id_idx ON core.publishers (tenant_id) WHERE tenant_id IS NOT NULL;
CREATE INDEX agent_definitions_publisher_id_idx ON core.agent_definitions (publisher_id);
CREATE INDEX agent_versions_definition_status_idx ON core.agent_versions (agent_definition_id, status);

CREATE FUNCTION core.guard_publisher_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.publisher_key IS DISTINCT FROM OLD.publisher_key THEN
    RAISE EXCEPTION 'publisher_key is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION core.guard_agent_definition_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.publisher_id IS DISTINCT FROM OLD.publisher_id OR NEW.stable_key IS DISTINCT FROM OLD.stable_key THEN
    RAISE EXCEPTION 'agent definition identity is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION core.guard_published_agent_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'draft' THEN RAISE EXCEPTION 'published agent version cannot be deleted' USING ERRCODE = '23000'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status <> 'draft' THEN
    IF ROW(NEW.agent_definition_id, NEW.semantic_version, NEW.code_digest, NEW.package_digest,
      NEW.image_digest, NEW.manifest_digest, NEW.dependency_digest, NEW.runtime_compatibility,
      NEW.sdk_compatibility, NEW.model_commitments, NEW.tool_commitments,
      NEW.capability_commitments, NEW.configuration_schema, NEW.signer_key_id,
      NEW.signer_key_version, NEW.signature, NEW.checksum, NEW.publication_event_id, NEW.published_at)
      IS DISTINCT FROM
      ROW(OLD.agent_definition_id, OLD.semantic_version, OLD.code_digest, OLD.package_digest,
      OLD.image_digest, OLD.manifest_digest, OLD.dependency_digest, OLD.runtime_compatibility,
      OLD.sdk_compatibility, OLD.model_commitments, OLD.tool_commitments,
      OLD.capability_commitments, OLD.configuration_schema, OLD.signer_key_id,
      OLD.signer_key_version, OLD.signature, OLD.checksum, OLD.publication_event_id, OLD.published_at) THEN
      RAISE EXCEPTION 'published commitments are immutable' USING ERRCODE = '23000';
    END IF;
    IF NOT ((OLD.status = 'published' AND NEW.status = 'deprecated') OR
            (OLD.status = 'deprecated' AND NEW.status = 'retired') OR NEW.status = OLD.status) THEN
      RAISE EXCEPTION 'invalid published lifecycle transition' USING ERRCODE = '23000';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER publishers_identity_immutable BEFORE UPDATE ON core.publishers
  FOR EACH ROW EXECUTE FUNCTION core.guard_publisher_identity();
CREATE TRIGGER agent_definitions_identity_immutable BEFORE UPDATE ON core.agent_definitions
  FOR EACH ROW EXECUTE FUNCTION core.guard_agent_definition_identity();
CREATE TRIGGER agent_versions_published_immutable BEFORE UPDATE OR DELETE ON core.agent_versions
  FOR EACH ROW EXECUTE FUNCTION core.guard_published_agent_version();

ALTER TABLE core.publishers OWNER TO agentdb_owner;
ALTER TABLE core.agent_definitions OWNER TO agentdb_owner;
ALTER TABLE core.agent_versions OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_publisher_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_agent_definition_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_published_agent_version() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.guard_publisher_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION core.guard_agent_definition_identity() FROM PUBLIC;
REVOKE ALL ON FUNCTION core.guard_published_agent_version() FROM PUBLIC;

ALTER TABLE core.publishers ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY publishers_direct_policy ON core.publishers USING (true) WITH CHECK (true);
CREATE POLICY agent_definitions_direct_policy ON core.agent_definitions USING (true) WITH CHECK (true);
CREATE POLICY agent_versions_direct_policy ON core.agent_versions USING (true) WITH CHECK (true);

REVOKE ALL ON core.publishers, core.agent_definitions, core.agent_versions FROM PUBLIC, agentdb_api;
GRANT SELECT ON core.publishers, core.agent_definitions, core.agent_versions TO agentdb_api;
