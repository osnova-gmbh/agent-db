-- A-DB-001: applied migration history is append-only. The migrator may insert
-- new identities, but no role may rewrite or delete recorded ledger facts.

CREATE FUNCTION core.reject_schema_migration_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'core.schema_migrations is immutable'
    USING ERRCODE = '55000';
END;
$$;
ALTER FUNCTION core.reject_schema_migration_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_schema_migration_mutation() FROM PUBLIC;

CREATE TRIGGER schema_migrations_immutable
BEFORE UPDATE OR DELETE ON core.schema_migrations
FOR EACH ROW EXECUTE FUNCTION core.reject_schema_migration_mutation();
