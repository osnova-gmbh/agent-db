-- B-DB-023: governed publication identities and immutable published versions.
-- Stage 1 provides core.tenants, core.organizations, and core.events.

CREATE TABLE core.publishers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_key text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  owner_kind text NOT NULL,
  organization_id uuid,
  tenant_id uuid,
  signing_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  accepted_signing_keys jsonb NOT NULL DEFAULT '[]'::jsonb,
  publication_authority jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_revision text NOT NULL,
  tombstoned_at timestamptz,
  provenance_event_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT publishers_publisher_key_key UNIQUE (publisher_key),
  CONSTRAINT publishers_status_check
    CHECK (status IN ('pending', 'active', 'suspended', 'revoked')),
  CONSTRAINT publishers_owner_kind_check
    CHECK (owner_kind IN ('platform', 'organization', 'tenant')),
  CONSTRAINT publishers_owner_shape_check CHECK (
    (owner_kind = 'platform' AND organization_id IS NULL AND tenant_id IS NULL)
    OR (owner_kind = 'organization' AND organization_id IS NOT NULL AND tenant_id IS NULL)
    OR (owner_kind = 'tenant' AND organization_id IS NULL AND tenant_id IS NOT NULL)
  ),
  CONSTRAINT publishers_organization_id_fkey FOREIGN KEY (organization_id)
    REFERENCES core.organizations (id),
  CONSTRAINT publishers_tenant_id_fkey FOREIGN KEY (tenant_id)
    REFERENCES core.tenants (id),
  CONSTRAINT publishers_provenance_event_id_fkey FOREIGN KEY (provenance_event_id)
    REFERENCES core.events (id)
);

CREATE TABLE core.agent_definitions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publisher_id uuid NOT NULL,
  stable_key text NOT NULL,
  display_name text NOT NULL,
  description text,
  source_repository_ref text,
  source_import_ref text,
  required_runtime_family text NOT NULL,
  manifest_contract_version text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  source_revision text NOT NULL,
  tombstoned_at timestamptz,
  provenance_event_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_definitions_publisher_stable_key_key UNIQUE (publisher_id, stable_key),
  CONSTRAINT agent_definitions_publisher_id_fkey FOREIGN KEY (publisher_id)
    REFERENCES core.publishers (id),
  CONSTRAINT agent_definitions_provenance_event_id_fkey FOREIGN KEY (provenance_event_id)
    REFERENCES core.events (id),
  CONSTRAINT agent_definitions_status_check
    CHECK (status IN ('active', 'suspended', 'retired'))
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
  sdk_compatibility_version text,
  model_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  tool_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  capability_requirements jsonb NOT NULL DEFAULT '{}'::jsonb,
  configuration_schema jsonb NOT NULL DEFAULT '{}'::jsonb,
  signer_key_id text,
  signer_key_version text,
  signature bytea,
  checksum text,
  publication_event_id uuid,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_versions_definition_semantic_version_key
    UNIQUE (agent_definition_id, semantic_version),
  CONSTRAINT agent_versions_agent_definition_id_fkey FOREIGN KEY (agent_definition_id)
    REFERENCES core.agent_definitions (id),
  CONSTRAINT agent_versions_publication_event_id_fkey FOREIGN KEY (publication_event_id)
    REFERENCES core.events (id),
  CONSTRAINT agent_versions_lifecycle_check
    CHECK (lifecycle IN ('draft', 'published', 'deprecated', 'retired')),
  CONSTRAINT agent_versions_published_shape_check CHECK (
    lifecycle = 'draft'
    OR (
      code_digest IS NOT NULL AND length(code_digest) > 0
      AND package_digest IS NOT NULL AND length(package_digest) > 0
      AND image_digest IS NOT NULL AND length(image_digest) > 0
      AND manifest_digest IS NOT NULL AND length(manifest_digest) > 0
      AND dependency_digest IS NOT NULL AND length(dependency_digest) > 0
      AND runtime_contract_version IS NOT NULL AND length(runtime_contract_version) > 0
      AND sdk_compatibility_version IS NOT NULL AND length(sdk_compatibility_version) > 0
      AND signer_key_id IS NOT NULL AND length(signer_key_id) > 0
      AND signer_key_version IS NOT NULL AND length(signer_key_version) > 0
      AND signature IS NOT NULL AND octet_length(signature) > 0
      AND checksum IS NOT NULL AND length(checksum) > 0
      AND publication_event_id IS NOT NULL
      AND published_at IS NOT NULL
    )
  )
);

CREATE INDEX publishers_organization_id_idx ON core.publishers (organization_id)
  WHERE organization_id IS NOT NULL;
CREATE INDEX publishers_tenant_id_idx ON core.publishers (tenant_id)
  WHERE tenant_id IS NOT NULL;
CREATE INDEX publishers_provenance_event_id_idx ON core.publishers (provenance_event_id);
CREATE INDEX agent_definitions_provenance_event_id_idx
  ON core.agent_definitions (provenance_event_id);
CREATE INDEX agent_versions_publication_event_id_idx
  ON core.agent_versions (publication_event_id) WHERE publication_event_id IS NOT NULL;
CREATE INDEX agent_versions_lifecycle_idx ON core.agent_versions (lifecycle);

CREATE FUNCTION core.guard_publisher_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, core AS $$
BEGIN
  IF NEW.publisher_key IS DISTINCT FROM OLD.publisher_key THEN
    RAISE EXCEPTION 'publisher_key is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION core.guard_agent_definition_identity() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, core AS $$
BEGIN
  IF NEW.publisher_id IS DISTINCT FROM OLD.publisher_id
     OR NEW.stable_key IS DISTINCT FROM OLD.stable_key THEN
    RAISE EXCEPTION 'agent definition identity is immutable' USING ERRCODE = '23000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION core.guard_published_agent_version() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, core AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.lifecycle <> 'draft' THEN
      RAISE EXCEPTION 'published agent versions cannot be deleted' USING ERRCODE = '23000';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD.lifecycle <> 'draft' THEN
    IF NOT (
      (OLD.lifecycle = 'published' AND NEW.lifecycle = 'deprecated')
      OR (OLD.lifecycle = 'deprecated' AND NEW.lifecycle = 'retired')
    ) THEN
      RAISE EXCEPTION 'illegal published agent version lifecycle transition'
        USING ERRCODE = '23000';
    END IF;
    IF (to_jsonb(NEW) - ARRAY['lifecycle', 'updated_at'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['lifecycle', 'updated_at']) THEN
      RAISE EXCEPTION 'published agent version content is immutable' USING ERRCODE = '23000';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER publishers_identity_immutable
BEFORE UPDATE ON core.publishers FOR EACH ROW EXECUTE FUNCTION core.guard_publisher_identity();
CREATE TRIGGER agent_definitions_identity_immutable
BEFORE UPDATE ON core.agent_definitions FOR EACH ROW
EXECUTE FUNCTION core.guard_agent_definition_identity();
CREATE TRIGGER agent_versions_published_immutable
BEFORE UPDATE OR DELETE ON core.agent_versions FOR EACH ROW
EXECUTE FUNCTION core.guard_published_agent_version();

ALTER TABLE core.publishers ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.publishers FORCE ROW LEVEL SECURITY;
ALTER TABLE core.agent_definitions ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_definitions FORCE ROW LEVEL SECURITY;
ALTER TABLE core.agent_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE core.agent_versions FORCE ROW LEVEL SECURITY;

CREATE POLICY publishers_explicit_grants ON core.publishers USING (true) WITH CHECK (true);
CREATE POLICY agent_definitions_explicit_grants ON core.agent_definitions USING (true) WITH CHECK (true);
CREATE POLICY agent_versions_explicit_grants ON core.agent_versions USING (true) WITH CHECK (true);

ALTER TABLE core.publishers OWNER TO agentdb_owner;
ALTER TABLE core.agent_definitions OWNER TO agentdb_owner;
ALTER TABLE core.agent_versions OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_publisher_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_agent_definition_identity() OWNER TO agentdb_owner;
ALTER FUNCTION core.guard_published_agent_version() OWNER TO agentdb_owner;

REVOKE ALL ON TABLE core.publishers, core.agent_definitions, core.agent_versions FROM PUBLIC;
REVOKE ALL ON TABLE core.publishers, core.agent_definitions, core.agent_versions FROM agentdb_api;
REVOKE ALL ON TABLE core.publishers, core.agent_definitions, core.agent_versions FROM agentdb_coordinator;
GRANT SELECT ON TABLE core.publishers, core.agent_definitions, core.agent_versions TO agentdb_api;
GRANT SELECT ON TABLE core.publishers, core.agent_definitions, core.agent_versions TO agentdb_coordinator;
