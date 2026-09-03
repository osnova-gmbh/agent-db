-- Immutable events, attribution, streams, and agentdb-event-v1 hashes.

CREATE TABLE core.event_types (
  type_key text PRIMARY KEY,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT event_types_key_check CHECK (type_key ~ '^[a-z][a-z0-9._]{1,127}$')
);
ALTER TABLE core.event_types OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.event_types FROM PUBLIC;
GRANT SELECT ON TABLE core.event_types TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.event_type_versions (
  type_key text NOT NULL REFERENCES core.event_types (type_key),
  type_version integer NOT NULL,
  contract jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (type_key, type_version),
  CONSTRAINT event_type_versions_version_check CHECK (type_version >= 1)
);
ALTER TABLE core.event_type_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.event_type_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.event_type_versions TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.events (
  tenant_id uuid,
  event_id uuid PRIMARY KEY,
  type_key text NOT NULL,
  type_version integer NOT NULL,
  actor_principal_id uuid NOT NULL,
  effective_principal_id uuid NOT NULL,
  occurred_at timestamptz NOT NULL,
  accepted_at timestamptz NOT NULL,
  correlation_id uuid NOT NULL,
  causation_id uuid,
  payload jsonb NOT NULL,
  record_hash bytea NOT NULL,
  canonicalization_version text NOT NULL DEFAULT 'agentdb-event-v1',
  idempotency_key text,
  source_identity text,
  CONSTRAINT events_hash_check CHECK (octet_length(record_hash) = 32),
  CONSTRAINT events_canon_check CHECK (canonicalization_version = 'agentdb-event-v1'),
  FOREIGN KEY (type_key, type_version)
    REFERENCES core.event_type_versions (type_key, type_version)
);
CREATE INDEX events_tenant_id_idx ON core.events (tenant_id);
CREATE UNIQUE INDEX events_idempotency_uidx
  ON core.events (COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'), idempotency_key)
  WHERE idempotency_key IS NOT NULL;
ALTER TABLE core.events OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.events FROM PUBLIC;
GRANT SELECT ON TABLE core.events TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.event_objects (
  tenant_id uuid,
  event_id uuid NOT NULL REFERENCES core.events (event_id),
  object_id uuid NOT NULL,
  role_name text NOT NULL,
  PRIMARY KEY (event_id, object_id, role_name),
  CONSTRAINT event_objects_role_check CHECK (role_name ~ '^[a-z][a-z0-9_]{1,63}$')
);
CREATE INDEX event_objects_tenant_id_idx ON core.event_objects (tenant_id);
ALTER TABLE core.event_objects OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.event_objects FROM PUBLIC;
GRANT SELECT ON TABLE core.event_objects TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.event_streams (
  tenant_id uuid,
  stream_id uuid NOT NULL,
  stream_key text NOT NULL,
  current_position bigint NOT NULL DEFAULT 0,
  current_hash bytea NOT NULL,
  version bigint NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (stream_id),
  CONSTRAINT event_streams_position_check CHECK (current_position >= 0),
  CONSTRAINT event_streams_hash_check CHECK (octet_length(current_hash) = 32),
  UNIQUE (tenant_id, stream_key)
);
CREATE INDEX event_streams_tenant_id_idx ON core.event_streams (tenant_id);
ALTER TABLE core.event_streams OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.event_streams FROM PUBLIC;
GRANT SELECT ON TABLE core.event_streams TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.event_stream_entries (
  tenant_id uuid,
  stream_id uuid NOT NULL REFERENCES core.event_streams (stream_id),
  event_id uuid NOT NULL REFERENCES core.events (event_id),
  position bigint NOT NULL,
  stream_hash bytea NOT NULL,
  PRIMARY KEY (stream_id, position),
  CONSTRAINT event_stream_entries_position_check CHECK (position >= 1),
  CONSTRAINT event_stream_entries_hash_check CHECK (octet_length(stream_hash) = 32),
  UNIQUE (stream_id, event_id)
);
CREATE INDEX event_stream_entries_tenant_id_idx ON core.event_stream_entries (tenant_id);
ALTER TABLE core.event_stream_entries OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.event_stream_entries FROM PUBLIC;
GRANT SELECT ON TABLE core.event_stream_entries TO agentdb_api, agentdb_coordinator;

CREATE FUNCTION core.reject_immutable_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  RAISE EXCEPTION 'invalid_transition'
    USING ERRCODE = '55000',
          DETAIL = 'immutable history cannot be rewritten';
END;
$$;
ALTER FUNCTION core.reject_immutable_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_immutable_mutation() FROM PUBLIC;

CREATE TRIGGER events_immutable
  BEFORE UPDATE OR DELETE ON core.events
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER event_objects_immutable
  BEFORE UPDATE OR DELETE ON core.event_objects
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();
CREATE TRIGGER event_stream_entries_immutable
  BEFORE UPDATE OR DELETE ON core.event_stream_entries
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

INSERT INTO core.event_types (type_key, display_name) VALUES
  ('tenant.created', 'Tenant created'),
  ('tenant.activated', 'Tenant activated'),
  ('tenant.suspended', 'Tenant suspended'),
  ('principal.resolved', 'Principal resolved'),
  ('membership.created', 'Membership created'),
  ('object.created', 'Object created'),
  ('object.related', 'Object related'),
  ('attribution.corrected', 'Attribution corrected');

INSERT INTO core.event_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.event_types;
