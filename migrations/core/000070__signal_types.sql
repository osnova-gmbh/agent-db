-- Platform signal-type registry and immutable signal-type versions.

CREATE TABLE core.signal_types (
  type_key text PRIMARY KEY,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT signal_types_key_check CHECK (type_key ~ '^[a-z][a-z0-9._]{1,127}$'),
  CONSTRAINT signal_types_display_name_check
    CHECK (char_length(display_name) BETWEEN 1 AND 128 AND display_name = btrim(display_name))
);
ALTER TABLE core.signal_types OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.signal_types FROM PUBLIC;
GRANT SELECT ON TABLE core.signal_types TO agentdb_api, agentdb_coordinator;

CREATE TABLE core.signal_type_versions (
  type_key text NOT NULL REFERENCES core.signal_types (type_key),
  type_version integer NOT NULL,
  contract jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (type_key, type_version),
  CONSTRAINT signal_type_versions_version_check
    CHECK (type_version >= 1 AND type_version <= 2147483647),
  CONSTRAINT signal_type_versions_contract_check CHECK (jsonb_typeof(contract) = 'object')
);
ALTER TABLE core.signal_type_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.signal_type_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.signal_type_versions TO agentdb_api, agentdb_coordinator;

CREATE TRIGGER signal_type_versions_immutable
  BEFORE UPDATE OR DELETE ON core.signal_type_versions
  FOR EACH ROW EXECUTE FUNCTION core.reject_immutable_mutation();

UPDATE core.component_versions
   SET version = '000070__signal_types',
       recorded_at = now()
 WHERE component = 'schema';
