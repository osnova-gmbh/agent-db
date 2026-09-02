-- A-DB-001: schema_migrations is immutable applied-migration history.

CREATE OR REPLACE FUNCTION core.reject_schema_migration_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $function$
BEGIN
  RAISE EXCEPTION 'core.schema_migrations rows are immutable'
    USING ERRCODE = '55000';
END;
$function$;

ALTER FUNCTION core.reject_schema_migration_mutation() OWNER TO agentdb_owner;
REVOKE ALL ON FUNCTION core.reject_schema_migration_mutation() FROM PUBLIC;

CREATE TRIGGER schema_migrations_immutable
BEFORE UPDATE OR DELETE ON core.schema_migrations
FOR EACH ROW EXECUTE FUNCTION core.reject_schema_migration_mutation();

ALTER TABLE core.schema_migrations OWNER TO agentdb_owner;
REVOKE ALL ON TABLE core.schema_migrations FROM PUBLIC;
