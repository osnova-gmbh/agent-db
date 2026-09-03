-- Global publisher catalog. Definitions and versions are not tenant rows.

CREATE TABLE core.publishers (
  publisher_id uuid PRIMARY KEY,
  slug text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT publishers_slug_check
    CHECK (slug = lower(btrim(slug)) AND slug ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT publishers_status_check CHECK (status IN ('active', 'retired')),
  CONSTRAINT publishers_version_check CHECK (version >= 1)
);
CREATE UNIQUE INDEX publishers_slug_uidx ON core.publishers (slug);
ALTER TABLE core.publishers OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.publishers FROM PUBLIC;
GRANT SELECT ON TABLE core.publishers TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.agent_definitions (
  definition_id uuid PRIMARY KEY,
  publisher_id uuid NOT NULL REFERENCES core.publishers (publisher_id),
  stable_key text NOT NULL,
  display_name text NOT NULL,
  status text NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT agent_definitions_key_check
    CHECK (stable_key = lower(btrim(stable_key)) AND stable_key ~ '^[a-z][a-z0-9-]{1,62}$'),
  CONSTRAINT agent_definitions_status_check CHECK (status IN ('active', 'retired')),
  CONSTRAINT agent_definitions_version_check CHECK (version >= 1),
  UNIQUE (publisher_id, stable_key)
);
ALTER TABLE core.agent_definitions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_definitions FROM PUBLIC;
GRANT SELECT ON TABLE core.agent_definitions TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.agent_versions (
  version_id uuid PRIMARY KEY,
  definition_id uuid NOT NULL REFERENCES core.agent_definitions (definition_id),
  version_label text NOT NULL,
  executable_sha256 bytea NOT NULL,
  manifest_sha256 bytea NOT NULL,
  executable_artifact_id uuid REFERENCES core.artifacts (artifact_id),
  manifest_artifact_id uuid REFERENCES core.artifacts (artifact_id),
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT agent_versions_label_check CHECK (char_length(version_label) BETWEEN 1 AND 64),
  CONSTRAINT agent_versions_exec_hash_check CHECK (octet_length(executable_sha256) = 32),
  CONSTRAINT agent_versions_manifest_hash_check CHECK (octet_length(manifest_sha256) = 32),
  CONSTRAINT agent_versions_status_check CHECK (status IN ('published', 'deprecated', 'retired')),
  UNIQUE (definition_id, version_label)
);
ALTER TABLE core.agent_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.agent_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.agent_versions TO agentdb_api, agentdb_coordinator;

CREATE TRIGGER agent_versions_immutable
  BEFORE UPDATE OR DELETE ON core.agent_versions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
