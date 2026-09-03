-- Classification registry v1, context object types, and the test provider catalog.

CREATE TABLE core.classification_registry (
  registry_version integer PRIMARY KEY,
  levels text[] NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT classification_registry_version_check CHECK (registry_version >= 1),
  CONSTRAINT classification_registry_levels_check
    CHECK (levels = ARRAY['public', 'internal', 'confidential', 'restricted']::text[])
);
ALTER TABLE core.classification_registry OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.classification_registry FROM PUBLIC;
GRANT SELECT ON TABLE core.classification_registry TO agentdb_api, agentdb_coordinator;

INSERT INTO core.classification_registry (registry_version, levels)
VALUES (1, ARRAY['public', 'internal', 'confidential', 'restricted']::text[]);

CREATE TABLE core.provider_operations (
  provider text NOT NULL,
  operation text NOT NULL,
  idempotent boolean NOT NULL,
  has_status_lookup boolean NOT NULL,
  requires_approval boolean NOT NULL DEFAULT false,
  risk_class text NOT NULL DEFAULT 'low',
  PRIMARY KEY (provider, operation),
  CONSTRAINT provider_operations_provider_check CHECK (char_length(provider) BETWEEN 1 AND 64),
  CONSTRAINT provider_operations_operation_check CHECK (char_length(operation) BETWEEN 1 AND 64),
  CONSTRAINT provider_operations_risk_check CHECK (risk_class IN ('low', 'medium', 'high')),
  CONSTRAINT provider_operations_status_check
    CHECK (idempotent OR has_status_lookup)
);
ALTER TABLE core.provider_operations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.provider_operations FROM PUBLIC;
GRANT SELECT ON TABLE core.provider_operations TO agentdb_api, agentdb_coordinator;

INSERT INTO core.provider_operations (
  provider, operation, idempotent, has_status_lookup, requires_approval, risk_class
) VALUES
  ('test', 'succeed', true, true, false, 'low'),
  ('test', 'timeout', true, true, false, 'low'),
  ('test', 'charge', false, true, false, 'medium'),
  ('test', 'approve_me', true, true, true, 'high'),
  ('test', 'compensate', true, true, false, 'medium');

CREATE TABLE core.recovery_state (
  state_key text PRIMARY KEY,
  mode text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT recovery_state_key_check CHECK (state_key = 'singleton'),
  CONSTRAINT recovery_state_mode_check CHECK (mode IN ('active', 'freeze'))
);
ALTER TABLE core.recovery_state OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.recovery_state FROM PUBLIC;
GRANT SELECT ON TABLE core.recovery_state TO agentdb_api, agentdb_coordinator;

INSERT INTO core.recovery_state (state_key, mode) VALUES ('singleton', 'active');

INSERT INTO core.object_types (type_key, display_name) VALUES
  ('context_item', 'Context item'),
  ('context_manifest', 'Context manifest')
ON CONFLICT (type_key) DO NOTHING;

INSERT INTO core.object_type_versions (type_key, type_version, contract)
SELECT type_key, 1, jsonb_build_object('version', 1, 'typeKey', type_key)
  FROM core.object_types
 WHERE type_key NOT IN (SELECT type_key FROM core.object_type_versions);

ALTER TABLE core.artifacts
  ADD COLUMN IF NOT EXISTS classification_registry_version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES core.principals (principal_id);
ALTER TABLE core.artifacts
  ADD CONSTRAINT artifacts_registry_check CHECK (classification_registry_version >= 1);
