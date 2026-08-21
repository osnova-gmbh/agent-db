-- 03-schema.md §3 Slice A platform metadata. Ledger core.schema_migrations is
-- created by the runner; this file adds the remaining bootstrap tables only.

CREATE TABLE core.component_versions (
  component text PRIMARY KEY,
  version text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE core.component_versions OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.component_versions FROM PUBLIC;
GRANT SELECT ON TABLE core.component_versions TO agentdb_api;
GRANT SELECT ON TABLE core.component_versions TO agentdb_coordinator;

CREATE TABLE core.idempotency_records (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL,
  principal_id uuid NOT NULL,
  operation text NOT NULL,
  idempotency_key text NOT NULL,
  request_hash bytea NOT NULL,
  response_status smallint,
  response_body jsonb,
  resource_type text,
  resource_id uuid,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, principal_id, operation, idempotency_key)
);
ALTER TABLE core.idempotency_records OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.idempotency_records FROM PUBLIC;
