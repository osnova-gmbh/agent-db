-- First-class objects and typed relationships. Typed rows own current state.

CREATE TABLE core.object_types (
  type_key text PRIMARY KEY,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT object_types_key_check CHECK (type_key ~ '^[a-z][a-z0-9_]{1,63}$')
);
ALTER TABLE core.object_types OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.object_types FROM PUBLIC;
GRANT SELECT ON TABLE core.object_types TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.object_type_versions (
  type_key text NOT NULL REFERENCES core.object_types (type_key),
  type_version integer NOT NULL,
  contract jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (type_key, type_version),
  CONSTRAINT object_type_versions_version_check CHECK (type_version >= 1)
);
ALTER TABLE core.object_type_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.object_type_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.object_type_versions TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.objects (
  tenant_id uuid NOT NULL REFERENCES core.tenants (tenant_id),
  object_id uuid NOT NULL,
  type_key text NOT NULL,
  type_version integer NOT NULL,
  workspace_id uuid,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, object_id),
  CONSTRAINT objects_version_check CHECK (version >= 1),
  FOREIGN KEY (type_key, type_version)
    REFERENCES core.object_type_versions (type_key, type_version),
  FOREIGN KEY (tenant_id, workspace_id)
    REFERENCES core.workspaces (tenant_id, workspace_id)
);
CREATE INDEX objects_tenant_id_idx ON core.objects (tenant_id);
CREATE INDEX objects_type_idx ON core.objects (tenant_id, type_key);
ALTER TABLE core.objects OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.objects FROM PUBLIC;
GRANT SELECT ON TABLE core.objects TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.object_relationships (
  tenant_id uuid NOT NULL,
  relationship_id uuid NOT NULL,
  from_object_id uuid NOT NULL,
  to_object_id uuid NOT NULL,
  relationship_type text NOT NULL,
  valid_from timestamptz NOT NULL DEFAULT clock_timestamp(),
  valid_until timestamptz,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (tenant_id, relationship_id),
  CONSTRAINT object_relationships_type_check
    CHECK (relationship_type ~ '^[a-z][a-z0-9_]{1,63}$'),
  CONSTRAINT object_relationships_version_check CHECK (version >= 1),
  CONSTRAINT object_relationships_validity_check
    CHECK (valid_until IS NULL OR valid_until > valid_from),
  CONSTRAINT object_relationships_distinct_check CHECK (from_object_id <> to_object_id),
  FOREIGN KEY (tenant_id, from_object_id) REFERENCES core.objects (tenant_id, object_id),
  FOREIGN KEY (tenant_id, to_object_id) REFERENCES core.objects (tenant_id, object_id)
);
CREATE INDEX object_relationships_tenant_id_idx ON core.object_relationships (tenant_id);
ALTER TABLE core.object_relationships OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.object_relationships FROM PUBLIC;
GRANT SELECT ON TABLE core.object_relationships TO agentdb_api, agentdb_coordinator;

INSERT INTO core.object_types (type_key, display_name) VALUES
  ('tenant', 'Tenant'),
  ('workspace', 'Workspace'),
  ('agent_definition', 'Agent definition'),
  ('installation', 'Installation'),
  ('case', 'Case'),
  ('run', 'Run'),
  ('task', 'Task'),
  ('artifact', 'Artifact'),
  ('action', 'Action');

INSERT INTO core.object_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.object_types;
