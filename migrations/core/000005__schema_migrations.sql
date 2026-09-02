-- Canonical immutable applied-migration ledger. The runner bootstraps this
-- table before applying the corpus; this migration converges its full contract.

CREATE TABLE IF NOT EXISTS core.schema_migrations (
  identity text PRIMARY KEY,
  sequence integer NOT NULL UNIQUE,
  digest text NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE core.schema_migrations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.schema_migrations FROM PUBLIC;
GRANT SELECT ON TABLE core.schema_migrations TO agentdb_api;
GRANT SELECT ON TABLE core.schema_migrations TO agentdb_coordinator;

CREATE OR REPLACE FUNCTION core.reject_schema_migration_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'core.schema_migrations is append-only';
END;
$function$;
ALTER FUNCTION core.reject_schema_migration_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_schema_migration_mutation() FROM PUBLIC;

DROP TRIGGER IF EXISTS schema_migrations_append_only ON core.schema_migrations;
CREATE TRIGGER schema_migrations_append_only
  BEFORE UPDATE OR DELETE ON core.schema_migrations
  FOR EACH ROW EXECUTE FUNCTION core.reject_schema_migration_mutation();
